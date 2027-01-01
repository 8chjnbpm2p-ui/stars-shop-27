"""Owner-only Mirohodec Shop and channel management."""
import asyncio
import logging
import inspect
import json
import os
import aiohttp
import random
import re
import time
from datetime import datetime, timedelta, timezone
from contextlib import closing

from menu_messages import show_private_menu
from cart_routes import admin_keyboard, admin_text, pending_orders
from deposit_routes import deposit_keyboard, deposit_text
from money_db import money_db
from telegram import InlineKeyboardButton as B, InlineKeyboardMarkup as K, ForceReply
from telegram.ext import CommandHandler, CallbackQueryHandler, MessageHandler, ApplicationHandlerStop, filters

log = logging.getLogger(__name__)
UZ = timezone(timedelta(hours=5))
DEFAULT_CHANNEL = "@mirohodec_blog"
BLOG_STYLE = (
    "Личный русскоязычный блог Мироходца. Темы: характер, самостоятельность, "
    "личные границы, внутренний мир, грусть и тишина, принятие чувств, надежда, "
    "цели, взросление, простые радости, музыка и отношения с близкими. "
    "Тон спокойный, искренний, задумчивый, без пафоса и рекламных призывов. "
    "Пиши 3–5 небольших абзацев простым естественным языком: наблюдение, "
    "его осмысление, затем спокойный вывод, иногда открытый. Не обязательно "
    "задавать вопрос читателю. Используй первое лицо только на основе мысли, "
    "которую автор сам предоставил; не придумывай его биографию или чувства. "
    "Не романтизируй самоповреждение, отчаяние, опасное поведение или изоляцию. "
    "Не превращай пост в лекцию или диагноз. Без эмодзи, хештегов и заголовка "
    "в самом тексте. Последняя строка всегда: — Мироходец."
)
BLOG_SIGNATURE = "— Мироходец"

def signed_post(body):
    body = (body or "").rstrip()
    # Normalize existing author signatures, including old capitalization.
    body = re.sub(r"(?:\s*[-–—]\s*мироходец\s*)+$", "", body, flags=re.IGNORECASE).rstrip()
    return (body + "\n\n" if body else "") + BLOG_SIGNATURE

def telegram_length(text):
    return len(text.encode("utf-16-le")) // 2

def checked_post(body, photo=None):
    text = signed_post(body)
    if telegram_length(text) > (1024 if photo else 4096):
        raise ValueError("Текст с подписью слишком длинный для Telegram. Сократи его.")
    return text

def install_channel_admin(app, db, admin_id, *, wallet=None):
    def owner(update):
        return bool(update.effective_user and update.effective_chat
                    and update.effective_chat.type == "private"
                    and update.effective_user.id == admin_id())

    with closing(db()) as c, c:
        c.execute("CREATE TABLE IF NOT EXISTS channel_admin_config (id INTEGER PRIMARY KEY CHECK(id=1), chat_id INTEGER NOT NULL, title TEXT NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS channel_admin_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, due INTEGER NOT NULL, body TEXT NOT NULL, photo TEXT, status TEXT NOT NULL DEFAULT 'pending', message_id INTEGER)")
        c.execute("CREATE TABLE IF NOT EXISTS channel_lab (chat_id INTEGER PRIMARY KEY, daily INTEGER NOT NULL DEFAULT 0, last_report TEXT, last_count INTEGER, xp_group INTEGER)")
        c.execute("CREATE TABLE IF NOT EXISTS channel_xp (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, name TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0, last_award INTEGER NOT NULL DEFAULT 0, award_day TEXT, daily_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(group_id,user_id))")
        # An interrupted send is deliberately not retried automatically to avoid duplicate posts.
        c.execute("UPDATE channel_admin_jobs SET status='uncertain' WHERE status='sending'")

    verified_channel_id = None
    bind_lock = asyncio.Lock()

    def channel():
        if verified_channel_id is None:
            return None
        with closing(db()) as c:
            return c.execute("SELECT chat_id,title FROM channel_admin_config WHERE id=1 AND chat_id=?", (verified_channel_id,)).fetchone()

    async def ensure_channel(bot, refresh=False):
        nonlocal verified_channel_id
        async with bind_lock:
            if channel() and not refresh:
                return channel()
            chat, _ = await checked(bot, DEFAULT_CHANNEL)
            with closing(db()) as c, c:
                c.execute("INSERT OR REPLACE INTO channel_admin_config(id,chat_id,title) VALUES (1,?,?)", (chat.id, chat.title or DEFAULT_CHANNEL))
            verified_channel_id = chat.id
            return channel()

    async def checked(bot, chat_id):
        chat = await bot.get_chat(chat_id)
        if chat.type != "channel" or (chat.username or "").lower() != DEFAULT_CHANNEL.lstrip("@").lower():
            raise ValueError("Разрешён только канал " + DEFAULT_CHANNEL + ".")
        who = await bot.get_chat_member(chat.id, admin_id())
        me = await bot.get_chat_member(chat.id, bot.id)
        if who.status not in ("creator", "administrator") or me.status != "administrator":
            raise ValueError("Владелец и бот должны быть администраторами канала.")
        return chat, me

    def keyboard():
        return K([[B("📝 Создать пост", callback_data="ca:post"), B("⏰ Расписание", callback_data="ca:schedule")],
                  [B("📊 Статистика", callback_data="ca:stats"), B("📢 Канал", callback_data="ca:channel")],
                  [B("📌 Закрепить", callback_data="ca:pin"), B("🗑 Удалить", callback_data="ca:delete")],
                  [B("🎮 Лаборатория канала", callback_data="ca:lab")],
                  [B("📋 Запланированные", callback_data="ca:jobs")]])

    def owner_keyboard():
        return K([
            [B("📦 Заказы", callback_data="ca:owner_orders"), B("💳 Пополнения", callback_data="ca:owner_payments")],
            *([[B("Кошелёк UZS · заказы и баланс", callback_data="mw:requests:0")]] if wallet else []),
            [B("📊 Статистика магазина", callback_data="ca:owner_stats")],
            [B("📣 Управление каналом", callback_data="ca:owner_channel")],
            [B("🛍 Открыть магазин", url="https://8chjnbpm2p-ui.github.io/stars-shop-27/")]
        ])

    def owner_back():
        return K([[B("← В панель владельца", callback_data="ca:owner_home")]])

    async def menu(m, context, *, edit=False):
        await show_private_menu(m, context, db, "👑 Mirohodec Shop\nПанель владельца\n\nЗаказы, кошелёк, статистика и управление каналом.\n" + ("Кошелёк веб-магазина подключён." if wallet else "Заявки на пополнение и заказы приходят сюда."), reply_markup=owner_keyboard(), edit=edit)

    async def channel_menu(m, context, *, edit=False):
        ch = await ensure_channel(app.bot)
        title = re.sub(r"^канал\s+", "", ch["title"], flags=re.IGNORECASE).strip() or "Мироходец"
        title = title[:1].upper() + title[1:]
        rows = list(keyboard().inline_keyboard)
        rows.append([B("← В панель владельца", callback_data="ca:owner_home")])
        await show_private_menu(m, context, db, "📣 " + title + " · " + DEFAULT_CHANNEL + "\nВыбери действие:", reply_markup=K(rows), edit=edit)

    def legacy_summary():
        with closing(db()) as c:
            rows = c.execute("SELECT status, COUNT(*) AS n FROM orders GROUP BY status ORDER BY status").fetchall()
        return {str(row[0]): int(row[1]) for row in rows}

    async def shop_orders(m, context, *, stats=False, edit=False):
        counts = legacy_summary()
        # New checkout records are kept in the money database, not legacy orders.
        cart_counts, cart_recent, cart_available = {}, [], True
        try:
            with closing(money_db(db)()) as c:
                rows = c.execute(
                    "SELECT status, COUNT(*) AS n FROM cart_orders GROUP BY status ORDER BY status"
                ).fetchall()
                cart_counts = {str(dict(row)["status"]): int(dict(row)["n"]) for row in rows}
                if not stats:
                    cart_recent = [dict(row) for row in c.execute("""
                        SELECT id, items, total, status
                        FROM cart_orders
                        ORDER BY created_at DESC, id DESC
                        LIMIT 5
                    """).fetchall()]
        except Exception:
            cart_available = False
            log.warning("Could not read cart order statistics", exc_info=True)
        statuses = {"WAITING_PAYMENT":"Ожидают оплаты", "PAYMENT_REPORTED":"На проверке",
                    "MANUAL_PROCESSING":"Ручная обработка", "SUBMITTING":"Обрабатываются",
                    "SUCCEEDED":"Выполнены", "FAILED":"Ошибки", "NEEDS_REVIEW":"Требуется проверка",
                    "CANCELLED":"Отменены", "CANCELED":"Отменены"}
        cart_statuses = {"NEW": "В обработке", "DONE": "Завершены", "REJECTED": "Возвращены"}
        legacy_total, cart_total = sum(counts.values()), sum(cart_counts.values())
        lines = ["📊 Статистика магазина" if stats else "📦 Заказы магазина", ""]
        if cart_available:
            lines.append(f"Всего: {legacy_total + cart_total}")
            if not legacy_total and not cart_total:
                lines.append("Заказов пока нет.")
            lines.extend(["", f"Заказы через корзину: {cart_total}"])
            lines.extend(f"{cart_statuses.get(key, 'Другой статус')}: {count}" for key, count in cart_counts.items())
        else:
            lines.append("Заказы через корзину: данные временно недоступны.")
        lines.extend(["", f"Прежние заказы: {legacy_total}"])
        lines.extend(f"{statuses.get(key, 'Другой статус')}: {count}" for key, count in counts.items())
        if not stats:
            if cart_recent:
                lines.extend(["", "Последние заказы через корзину:"])
            for order in cart_recent:
                try:
                    items = json.loads(order["items"])
                    title = ", ".join(
                        f"{' '.join(str(item.get('name', 'Товар')).split())[:40]} × {item.get('qty', 1)}"
                        for item in items[:3]
                    )
                    if len(items) > 3:
                        title += " и др."
                except (TypeError, ValueError, AttributeError):
                    title = "Товары корзины"
                lines.extend(["", f"№ {str(order['id'])[:48]} · {title[:110] or 'Товары корзины'}",
                              f"Сумма заказа: {int(order['total']):,} сум".replace(",", " "),
                              cart_statuses.get(str(order["status"]), "Другой статус")])
            with closing(db()) as c:
                recent = c.execute("""
                    SELECT id, product, quantity, months, price, username, buyer_id, status
                    FROM orders
                    ORDER BY CASE WHEN status IN ('PAYMENT_REPORTED', 'NEEDS_REVIEW', 'MANUAL_PROCESSING') THEN 0 ELSE 1 END,
                             created_at DESC, id DESC
                    LIMIT 8
                """).fetchall()
            if recent:
                lines.extend(["", "Прежние заказы (сначала требующие внимания):"])
            for oid, product, quantity, months, price, recipient, buyer, status in recent:
                title = (f"Premium · {months} мес." if str(product).upper() == "PREMIUM"
                         else f"{quantity} Stars" if str(product).upper() == "STARS"
                         else str(product)[:40])
                clean_recipient = " ".join(str(recipient).split())[:64]
                lines.extend(["", f"№ {str(oid)[:48]} · {title}",
                    f"Сумма: {int(price):,} сум".replace(",", " "),
                    f"Получатель: {clean_recipient} · ID покупателя: {buyer}",
                    statuses.get(status, str(status)[:40])])
        buttons = [[B("🔄 Обновить", callback_data="ca:owner_stats" if stats else "ca:owner_orders")],
                   [B("← В панель владельца", callback_data="ca:owner_home")]]
        await show_private_menu(m, context, db, "\n".join(lines), reply_markup=K(buttons), edit=edit)
        if not stats:
            with closing(money_db(db)()) as c:
                waiting = pending_orders(c)
            for order in waiting:
                await m.reply_text(admin_text(order), reply_markup=admin_keyboard(order["id"]), parse_mode="HTML")

    async def shop_payments(m, context, *, edit=False):
        with closing(money_db(db)()) as c:
            rows = [dict(r) for r in c.execute("SELECT * FROM deposits WHERE status='review' ORDER BY created_at LIMIT 10").fetchall()]
        head = "💳 Пополнения\n" + (f"Ожидают проверки (показано: {len(rows)}). Заявки ниже." if rows else "Ожидающих заявок нет.")
        refresh = K([[B("🔄 Обновить", callback_data="ca:owner_payments")], [B("← В панель владельца", callback_data="ca:owner_home")]])
        await show_private_menu(m, context, db, head, reply_markup=refresh, edit=edit)
        for row in rows:
            await m.reply_text(deposit_text(row), reply_markup=deposit_keyboard(row["id"]), parse_mode="HTML")

    async def ask(m, context, action, text):
        prompt = await m.reply_text(text, reply_markup=ForceReply(selective=True, input_field_placeholder="Ответь на это сообщение"))
        context.user_data["ca_prompt"] = (prompt.message_id, action)

    async def publish(bot, chat_id, draft):
        _, rights = await checked(bot, chat_id)
        if not rights.can_post_messages:
            raise ValueError("У бота нет права публиковать сообщения.")
        body = checked_post(draft["body"], draft.get("photo"))
        if draft.get("photo"):
            return await bot.send_photo(chat_id, draft["photo"], caption=body)
        return await bot.send_message(chat_id, body)

    ideas = [
        ("Личные границы", "Не обязательно рассказывать о себе всё, чтобы быть искренним.\n\nЕсть вещи, которыми хочется поделиться, а есть те, которые лучше оставить при себе. И в этом нет ничего странного.\n\nИногда уважение к себе начинается именно с понимания того, что не каждую свою мысль нужно объяснять другим."),
        ("Тишина", "Иногда хочется просто отложить телефон, включить музыку и немного побыть наедине с собой.\n\nНе для того, чтобы исчезнуть из чужой жизни. Скорее для того, чтобы снова услышать собственные мысли.\n\nНаверное, важно уметь не только находить тишину, но и возвращаться из неё."),
        ("Взросление", "Странно, как со временем меняется представление о том, что действительно важно.\n\nТо, что раньше казалось огромной проблемой, однажды становится всего лишь частью прошлого. А обычные моменты начинают цениться гораздо сильнее.\n\nВозможно, взросление — это не момент, когда находишь ответы на всё. Это момент, когда перестаёшь требовать их от себя сразу."),
        ("Эмоции", "Иногда человек может выглядеть совершенно спокойным, хотя внутри у него происходит многое.\n\nНе каждое чувство легко объяснить словами. И не всегда получается подобрать для него правильное название.\n\nНо чувства не становятся менее настоящими только потому, что их никто не видит."),
        ("Свой путь", "У каждого свой темп жизни. Кто-то уже определился с будущим, кто-то только пытается понять, чего хочет.\n\nНаверное, не стоит измерять собственный путь чужими достижениями. Ведь никто не проходит одну и ту же дорогу.\n\nГлавное — не переставать двигаться к тому, что действительно имеет значение."),
        ("Простые моменты", "Иногда самые обычные вещи оказываются теми, которых потом не хватает больше всего.\n\nРазговор по дороге домой, любимая песня, спокойный вечер или возможность просто никуда не спешить.\n\nНе обязательно ждать особенного дня, чтобы заметить что-то хорошее в сегодняшнем."),
        ("Отношение к себе", "Бывает, человек гораздо терпеливее к другим, чем к самому себе.\n\nЧужую ошибку он способен понять, а свою продолжает вспоминать ещё долго. Хотя и ему самому иногда нужно немного времени, чтобы разобраться.\n\nВозможно, стоит учиться относиться к себе с той же внимательностью, с которой относишься к близким."),
        ("Будущее", "Будущее сложно представить целиком. Иногда даже ближайший месяц кажется чем-то неизвестным.\n\nНо, возможно, не обязательно заранее знать каждую деталь. Достаточно понимать, какой следующий шаг хочется сделать.\n\nПостепенно из таких небольших решений и складывается жизнь.")
    ]
    quizzes = [
        ("Как называется способность понимать чувства другого человека?", ["Эмпатия", "Память", "Внимание"], 0),
        ("Что означает слово «ностальгия»?", ["Предвкушение будущего", "Тоска по прошлому", "Удивление"], 1),
        ("Как называется повторяющаяся часть песни с одинаковыми словами?", ["Припев", "Обложка", "Название"], 0),
        ("Что можно увидеть с закрытыми глазами?", ["Сон", "Зеркало", "Горизонт"], 0),
        ("Как называется короткое высказывание с законченной мыслью?", ["Афоризм", "Роман", "Словарь"], 0),
        ("Когда в фотографии обычно бывает золотой час?", ["Около восхода или заката", "В полночь", "В полдень"], 0),
        ("Что означает выражение «читать между строк»?", ["Читать вслух", "Понимать скрытый смысл", "Пропускать слова"], 1),
        ("Что увеличивается, когда из него убирают землю?", ["Камень", "Яма", "Дерево"], 1)
    ]
    mood_polls = [
        ("Как прошёл твой день?", ["Спокойно", "Насыщенно", "Устал", "По-разному"]),
        ("Что сейчас ближе?", ["Музыка", "Прогулка", "Тишина", "Разговор"]),
        ("Какой контент хочется видеть здесь чаще?", ["Мысли", "Фото", "Музыка", "Вопросы"]),
        ("Какое время суток тебе нравится?", ["Утро", "День", "Вечер", "Ночь"])
    ]

    async def generate_blog_draft(topic):
        key = os.getenv("OPENAI_API_KEY", "").strip()
        if not key:
            return None
        # Only the owner's explicitly submitted topic is transmitted. No chat history.
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=25)) as session:
            async with session.post("https://api.openai.com/v1/chat/completions",
                headers={"Authorization":"Bearer "+key},
                json={"model":os.getenv("BLOG_AI_MODEL","gpt-4.1-mini"),
                      "messages":[{"role":"system","content":BLOG_STYLE+" Напиши один короткий черновик до 1000 символов. Не добавляй утверждения о личной жизни автора без основания."},
                                  {"role":"user","content":topic[:1500]}]}) as response:
                if response.status != 200:
                    raise ValueError("ИИ временно недоступен. Проверь API-ключ, модель и баланс.")
                data = await response.json()
                body = (data["choices"][0]["message"]["content"] or "").strip()
                if not body:
                    raise ValueError("ИИ не вернул черновик.")
                return checked_post(body[:2000])

    def lab_state(chat_id):
        with closing(db()) as c, c:
            c.execute("INSERT OR IGNORE INTO channel_lab(chat_id) VALUES (?)", (chat_id,))
            return c.execute("SELECT * FROM channel_lab WHERE chat_id=?", (chat_id,)).fetchone()

    async def lab_menu(m, context, *, edit=False):
        ch = await ensure_channel(app.bot)
        if not ch:
            await show_private_menu(m, context, db, "Сначала привяжи канал: /channel", edit=edit)
            return
        state = lab_state(ch["chat_id"])
        await show_private_menu(m, context, db, "🌙 Лаборатория @mirohodec_blog\nЛичные размышления, характер, чувства, цели и жизненные наблюдения.\n\nПубликации только после подтверждения.", reply_markup=K([
            [B("🧩 Случайная викторина", callback_data="ca:quickquiz"), B("✏️ Своя викторина", callback_data="ca:quiz")],
            [B("📊 Опрос настроения", callback_data="ca:mood"), B("✏️ Свой опрос", callback_data="ca:poll")],
            [B("💡 Идея поста", callback_data="ca:idea"), B("✨ ИИ-редактор", callback_data="ca:ai")],
            [B("📈 Отчёт: " + ("ВКЛ" if state["daily"] else "ВЫКЛ"), callback_data="ca:daily")],
            [B("🏆 Опыт в обсуждениях: " + ("ВКЛ" if state["xp_group"] else "ВЫКЛ"), callback_data="ca:xp")],
            [B("← Панель владельца", callback_data="ca:home")]
        ]), edit=edit)

    async def poll_preview(m, context, ch, question, options, correct=None):
        question = signed_post(question)
        if telegram_length(question) > 300:
            raise ValueError("Вопрос вместе с подписью должен быть не длиннее 300 символов.")
        d = {"chat_id":ch["chat_id"],"question":question,"options":options,"correct":correct,"action":"publishpoll"}
        body = question + "\n\n" + "\n".join(f"{i+1}. {v}" for i,v in enumerate(options))
        if correct is not None:
            body += "\n\nПравильный ответ: " + options[correct]
        await confirm(m, context, d, "Предпросмотр:\n"+body+"\n\nОпубликовать в канале?", "✅ Опубликовать")

    async def action(m, context, key, *, edit=False):
        if key == "home":
            await menu(m, context, edit=edit)
            return
        if key == "lab":
            await lab_menu(m, context, edit=edit)
            return
        if key == "channel":
            ch = await ensure_channel(context.bot, refresh=True)
            await m.reply_text("✅ Канал закреплён в коде: "+DEFAULT_CHANNEL+"\n"+ch["title"]+"\nПовторная ручная привязка не нужна.")
            return
        ch = await ensure_channel(context.bot)
        if not ch:
            await m.reply_text("Сначала привяжи канал: /channel")
            return
        if key == "ai":
            if not os.getenv("OPENAI_API_KEY", "").strip():
                await m.reply_text("ИИ-редактор подготовлен, но API-ключ пока не подключён. /idea — бесплатные тематические шаблоны, /lab — опросы и викторины.")
                return
            await ask(m, context, "ai", "Напиши тему или короткий черновик поста. Только этот текст будет передан в API для создания нового черновика. Не отправляй личные данные.")
        elif key == "mood":
            question, options = random.choice(mood_polls)
            await poll_preview(m, context, ch, question, options)
        elif key == "idea":
            title, body = random.choice(ideas)
            body = checked_post(body)
            d = {"chat_id":ch["chat_id"],"body":body,"photo":None,"action":"publish"}
            await confirm(m, context, d, "💡 "+title+"\n\n"+body+"\n\nЭто готовый черновик, не опубликованный пост.", "✅ Опубликовать")
        elif key == "quickquiz":
            question, options, correct = random.choice(quizzes)
            await poll_preview(m, context, ch, question, options, correct)
        elif key in ("poll","quiz"):
            await ask(m, context, key, "Напиши вопрос на первой строке, затем от 2 до 10 вариантов, каждый с новой строки." + ("\nПоследней строкой укажи номер правильного ответа (например, 2)." if key=="quiz" else ""))
        elif key == "daily":
            chat, _ = await checked(context.bot, ch["chat_id"])
            state = lab_state(chat.id)
            enable = not state["daily"]
            n = await context.bot.get_chat_member_count(chat.id) if enable else None
            with closing(db()) as c, c:
                c.execute("UPDATE channel_lab SET daily=?,last_count=?,last_report=? WHERE chat_id=?", (int(enable),n,datetime.now(UZ).date().isoformat(),chat.id))
            await m.reply_text("✅ Отчёт включён: ежедневно после 20:00 по Узбекистану, в личный чат владельца." if enable else "Ежедневный отчёт отключён.")
            await lab_menu(m, context, edit=edit)
        elif key == "xp":
            chat, _ = await checked(context.bot, ch["chat_id"])
            state = lab_state(chat.id)
            if state["xp_group"]:
                with closing(db()) as c, c:
                    c.execute("UPDATE channel_lab SET xp_group=NULL WHERE chat_id=?", (chat.id,))
                await m.reply_text("Система опыта отключена.")
            else:
                gid = chat.linked_chat_id
                if not gid:
                    raise ValueError("Сначала привяжи группу обсуждений к каналу в Telegram.")
                member = await context.bot.get_chat_member(gid, context.bot.id)
                if member.status != "administrator":
                    raise ValueError("Добавь бота администратором в группу обсуждений.")
                with closing(db()) as c, c:
                    c.execute("UPDATE channel_lab SET xp_group=? WHERE chat_id=?", (gid,chat.id))
                await m.reply_text("🏆 Опыт включён. Участники добровольно подключаются через /rank в группе. /top — рейтинг, /leavexp — удалить свои очки. За сообщения начисляется 5 XP, не чаще раза в минуту, максимум 50 XP в день.")
            await lab_menu(m, context, edit=edit)
        elif key == "stats":
            chat, rights = await checked(context.bot, ch["chat_id"])
            n = await context.bot.get_chat_member_count(chat.id)
            await show_private_menu(m, context, db, f"📊 {chat.title}\nУчастников: {n}\nПубликация: {'✅' if rights.can_post_messages else '❌'}\nРедактирование: {'✅' if rights.can_edit_messages else '❌'}\nУдаление: {'✅' if rights.can_delete_messages else '❌'}\nПросмотры отдельных постов Bot API не предоставляет.", reply_markup=owner_back(), edit=edit)
        elif key in ("post", "schedule"):
            await ask(m, context, key, "Отправь текст будущего поста или одну фотографию с подписью ответом на это сообщение.")
        elif key in ("pin", "delete"):
            await ask(m, context, key, "Перешли нужную публикацию из привязанного канала или отправь её числовой ID ответом на это сообщение.")
        elif key == "jobs":
            with closing(db()) as c:
                rows = c.execute("SELECT id,due,status FROM channel_admin_jobs WHERE chat_id=? AND status IN ('pending','sending','failed','uncertain') ORDER BY due LIMIT 15", (ch["chat_id"],)).fetchall()
            if not rows:
                await show_private_menu(m, context, db, "Нет запланированных публикаций.", reply_markup=owner_back(), edit=edit)
                return
            lines = ["📋 Запланированные публикации"]
            buttons = []
            for row in rows:
                lines.append(f"#{row['id']} · {datetime.fromtimestamp(row['due'],UZ):%d.%m %H:%M} · {row['status']}")
                if row["status"] == "pending":
                    buttons.append([B(f"Отменить #{row['id']}", callback_data=f"ca:canceljob:{row['id']}")])
            await show_private_menu(m, context, db, "\n".join(lines), reply_markup=K(buttons + [[B("← В панель владельца", callback_data="ca:owner_home")]]), edit=edit)

    async def command(update, context):
        if not owner(update):
            return
        m = update.effective_message
        key = m.text.split()[0].split("@")[0].lower().lstrip("/")
        context.user_data.pop("ca_prompt", None)
        context.user_data.pop("ca_draft", None)
        try:
            if key == "admin":
                await menu(m, context)
            else:
                await action(m, context, key)
        except Exception as e:
            await m.reply_text("⚠️ " + str(e)[:350])
        raise ApplicationHandlerStop

    async def callback(update, context):
        q = update.callback_query
        if not owner(update):
            await q.answer("Только для владельца.", show_alert=True)
            raise ApplicationHandlerStop
        await q.answer()
        m = q.message
        key = q.data[3:]
        try:
            if key in ("owner_home", "owner_channel", "owner_orders", "owner_stats", "owner_payments"):
                context.user_data.pop("ca_draft", None)
                context.user_data.pop("ca_prompt", None)
                if key == "owner_home":
                    await menu(m, context, edit=True)
                elif key == "owner_channel":
                    await channel_menu(m, context, edit=True)
                elif key == "owner_orders":
                    await shop_orders(m, context, edit=True)
                elif key == "owner_stats":
                    await shop_orders(m, context, stats=True, edit=True)
                else:
                    await shop_payments(m, context, edit=True)
            elif key == "cancel":
                context.user_data.pop("ca_draft", None)
                context.user_data.pop("ca_prompt", None)
                await m.edit_reply_markup(None)
                await m.reply_text("Отменено.")
            elif key.startswith("canceljob:"):
                ch = channel()
                with closing(db()) as c, c:
                    count = c.execute("UPDATE channel_admin_jobs SET status='cancelled' WHERE id=? AND chat_id=? AND status='pending'", (int(key.split(":")[1]), ch["chat_id"] if ch else 0)).rowcount
                await m.reply_text("Публикация отменена." if count else "Задание уже недоступно.")
            elif key in ("publish", "queue", "confirmdelete", "confirmpin", "publishpoll"):
                d = context.user_data.get("ca_draft")
                if not d or d.get("confirm") != m.message_id or d.get("action") != key:
                    await m.reply_text("Это подтверждение устарело. Открой /admin.")
                    raise ApplicationHandlerStop
                ch = channel()
                if not ch or ch["chat_id"] != d["chat_id"]:
                    raise ValueError("Канал изменился. Создай действие заново.")
                context.user_data.pop("ca_draft", None)
                await m.edit_reply_markup(None)
                if key == "publish":
                    sent = await publish(context.bot, ch["chat_id"], d)
                    await m.reply_text(f"✅ Пост опубликован. ID: {sent.message_id}")
                elif key == "publishpoll":
                    _, rights = await checked(context.bot, ch["chat_id"])
                    if not rights.can_post_messages:
                        raise ValueError("У бота нет права публиковать.")
                    args = {"chat_id":ch["chat_id"],"question":d["question"],"options":d["options"],"is_anonymous":True}
                    if d["correct"] is not None:
                        args["type"] = "quiz"
                        if "correct_option_ids" in inspect.signature(context.bot.send_poll).parameters:
                            args["correct_option_ids"] = [d["correct"]]
                        else:
                            args["correct_option_id"] = d["correct"]
                    sent = await context.bot.send_poll(**args)
                    await m.reply_text(f"✅ Опубликовано. ID: {sent.message_id}")
                elif key == "queue":
                    if d["due"] <= time.time():
                        raise ValueError("Время уже прошло.")
                    with closing(db()) as c, c:
                        c.execute("INSERT INTO channel_admin_jobs(chat_id,due,body,photo) VALUES (?,?,?,?)", (ch["chat_id"], d["due"], d["body"], d.get("photo")))
                    await m.reply_text("✅ Публикация добавлена в расписание.")
                else:
                    _, rights = await checked(context.bot, ch["chat_id"])
                    if key == "confirmdelete":
                        if not rights.can_delete_messages:
                            raise ValueError("Нет права удалять публикации.")
                        await context.bot.delete_message(ch["chat_id"], d["message_id"])
                        await m.reply_text("✅ Публикация удалена.")
                    else:
                        if not rights.can_edit_messages:
                            raise ValueError("Нет права редактировать публикации.")
                        await context.bot.pin_chat_message(ch["chat_id"], d["message_id"], disable_notification=True)
                        await m.reply_text("✅ Публикация закреплена.")
            else:
                context.user_data.pop("ca_draft", None)
                context.user_data.pop("ca_prompt", None)
                await action(m, context, key, edit=True)
        except ApplicationHandlerStop:
            raise
        except Exception as e:
            await m.reply_text("⚠️ " + str(e)[:350])
        raise ApplicationHandlerStop

    async def confirm(m, context, d, text, label):
        sent = await m.reply_text(text, reply_markup=K([[B(label, callback_data="ca:"+d["action"]), B("Отмена", callback_data="ca:cancel")]]))
        d["confirm"] = sent.message_id
        context.user_data["ca_draft"] = d

    async def reply(update, context):
        if not owner(update):
            return
        m = update.effective_message
        prompt = context.user_data.get("ca_prompt")
        if not prompt:
            return
        forwarded_channel = getattr(getattr(m, "forward_origin", None), "chat", None)
        matching_reply = m.reply_to_message and m.reply_to_message.message_id == prompt[0]
        if not matching_reply and not (prompt[1] in ("channel", "pin", "delete") and forwarded_channel and forwarded_channel.type == "channel"):
            return
        key = prompt[1]
        try:
            origin = getattr(m, "forward_origin", None)
            source = getattr(origin, "chat", None)
            if key == "channel":
                raw = (m.text or "").strip()
                target = source.id if source and source.type == "channel" else (int(raw) if re.fullmatch(r"-100\d+",raw) else raw)
                if not target:
                    raise ValueError("Перешли пост или укажи адрес канала.")
                chat, _ = await checked(context.bot, target)
                with closing(db()) as c, c:
                    c.execute("INSERT OR REPLACE INTO channel_admin_config(id,chat_id,title) VALUES (1,?,?)", (chat.id, chat.title or str(chat.id)))
                context.user_data.pop("ca_prompt", None)
                await m.reply_text("✅ Канал привязан: " + (chat.title or str(chat.id)), reply_markup=keyboard())
            elif key == "ai":
                ch = await ensure_channel(context.bot)
                topic = (m.text or "").strip()
                if not topic:
                    raise ValueError("Напиши тему текстом.")
                body = await generate_blog_draft(topic)
                if not body:
                    raise ValueError("API-ключ ИИ пока не настроен.")
                context.user_data.pop("ca_prompt", None)
                d = {"chat_id":ch["chat_id"],"body":body,"photo":None,"action":"publish"}
                await confirm(m, context, d, "✨ Черновик ИИ:\n\n"+body+"\n\nПроверь перед публикацией.", "✅ Опубликовать")
            elif key in ("poll","quiz"):
                ch = channel()
                if not ch:
                    raise ValueError("Привяжи канал.")
                lines = [line.strip() for line in (m.text or "").splitlines() if line.strip()]
                correct = None
                if key == "quiz":
                    if len(lines) < 4 or not lines[-1].isdigit():
                        raise ValueError("Последняя строка — номер правильного ответа.")
                    correct = int(lines.pop()) - 1
                if len(lines) < 3 or len(lines) > 11 or len(lines[0]) > 300 or any(len(v)>100 for v in lines[1:]) or len(set(lines[1:])) != len(lines[1:]):
                    raise ValueError("Вопрос до 300 символов и 2–10 разных вариантов до 100 символов.")
                if correct is not None and not 0 <= correct < len(lines)-1:
                    raise ValueError("Неверный номер ответа.")
                context.user_data.pop("ca_prompt", None)
                await poll_preview(m, context, ch, lines[0], lines[1:], correct)
            elif key in ("post", "schedule"):
                ch = channel()
                body = m.caption or m.text or ""
                photo = m.photo[-1].file_id if m.photo else None
                if not body and not photo:
                    raise ValueError("Нужен текст или фото.")
                body = checked_post(body, photo)
                d = {"chat_id":ch["chat_id"],"body":body,"photo":photo}
                context.user_data.pop("ca_prompt", None)
                if key == "schedule":
                    context.user_data["ca_draft"] = d
                    await ask(m, context, "time", "Когда опубликовать? Ответь в формате ДД.ММ.ГГГГ ЧЧ:ММ (время Узбекистана, UTC+5).")
                else:
                    d["action"] = "publish"
                    await confirm(m, context, d, "Опубликовать этот пост в «"+ch["title"]+"»?", "✅ Опубликовать")
            elif key == "time":
                d = context.user_data.get("ca_draft")
                if not d:
                    raise ValueError("Черновик отсутствует. Начни заново.")
                when = datetime.strptime((m.text or "").strip(), "%d.%m.%Y %H:%M").replace(tzinfo=UZ)
                if when.timestamp() <= time.time():
                    raise ValueError("Укажи будущее время.")
                d.update(due=int(when.timestamp()), action="queue")
                context.user_data.pop("ca_prompt", None)
                await confirm(m, context, d, f"Запланировать на {when:%d.%m.%Y %H:%M} (UTC+5)?", "✅ Запланировать")
            elif key in ("pin","delete"):
                ch = channel()
                if source:
                    if source.id != ch["chat_id"]:
                        raise ValueError("Пост не из привязанного канала.")
                    mid = getattr(origin, "message_id", None)
                else:
                    mid = int((m.text or "").strip())
                if not mid or mid < 1:
                    raise ValueError("Укажи ID публикации.")
                context.user_data.pop("ca_prompt", None)
                d = {"chat_id":ch["chat_id"],"message_id":mid,"action":"confirm"+key}
                await confirm(m, context, d, f"{'Удалить без восстановления' if key=='delete' else 'Закрепить'} пост #{mid} в «{ch['title']}»?", "Подтвердить")
        except Exception as e:
            await m.reply_text("⚠️ " + str(e)[:350] + "\nПовтори ответ на исходный запрос или открой /admin.")
        raise ApplicationHandlerStop

    app.add_handler(CommandHandler(["admin","channel","post","schedule","stats","pin","delete","jobs","lab","quiz","poll","idea","ai","mood"], command), group=-10)
    app.add_handler(CallbackQueryHandler(callback, pattern=r"^ca:"), group=-10)
    app.add_handler(MessageHandler(filters.ChatType.PRIVATE & (filters.REPLY | filters.FORWARDED) & ~filters.COMMAND, reply), group=-10)

    def xp_group_enabled(gid):
        ch = channel()
        return bool(ch and lab_state(ch["chat_id"])["xp_group"] == gid)

    async def group_rank(update, context):
        m = update.effective_message
        u = update.effective_user
        if not m or not u or u.is_bot or not xp_group_enabled(m.chat_id):
            return
        key = m.text.split()[0].split("@")[0].lower()
        with closing(db()) as c, c:
            if key == "/leavexp":
                c.execute("DELETE FROM channel_xp WHERE group_id=? AND user_id=?", (m.chat_id,u.id))
                text = "Твои очки удалены. Участие в рейтинге отключено."
            elif key == "/top":
                rows = c.execute("SELECT name,xp FROM channel_xp WHERE group_id=? ORDER BY xp DESC,user_id LIMIT 10", (m.chat_id,)).fetchall()
                text = "🏆 Топ игроков\n" + ("\n".join(f"{i+1}. {r['name']} — {r['xp']} XP" for i,r in enumerate(rows)) if rows else "Пока никто не подключился. /rank — начать.")
            else:
                name = (u.first_name or "Игрок")[:50]
                c.execute("INSERT OR IGNORE INTO channel_xp(group_id,user_id,name) VALUES (?,?,?)", (m.chat_id,u.id,name))
                c.execute("UPDATE channel_xp SET name=? WHERE group_id=? AND user_id=?", (name,m.chat_id,u.id))
                row = c.execute("SELECT xp FROM channel_xp WHERE group_id=? AND user_id=?", (m.chat_id,u.id)).fetchone()
                xp = row["xp"]
                text = f"🎮 Уровень {1+xp//100} · {xp} XP\nТеперь ты участвуешь в рейтинге. 100 XP = следующий уровень.\n/top — рейтинг, /leavexp — отключить участие и удалить очки."
        await m.reply_text(text)
        raise ApplicationHandlerStop

    async def award_xp(update, context):
        m = update.effective_message
        u = update.effective_user
        if not m or not u or u.is_bot or m.sender_chat or len((m.text or "").strip())<5 or not xp_group_enabled(m.chat_id):
            return
        now = int(time.time())
        day = datetime.now(UZ).date().isoformat()
        with closing(db()) as c, c:
            c.execute("""UPDATE channel_xp SET xp=xp+5,last_award=?,award_day=?,daily_count=CASE WHEN award_day=? THEN daily_count+1 ELSE 1 END
                         WHERE group_id=? AND user_id=? AND last_award<=? AND (award_day IS NULL OR award_day!=? OR daily_count<10)""",
                      (now,day,day,m.chat_id,u.id,now-60,day))

    app.add_handler(CommandHandler(["rank","top","leavexp"], group_rank, filters=filters.ChatType.GROUPS), group=-11)
    app.add_handler(MessageHandler(filters.ChatType.GROUPS & filters.TEXT & ~filters.COMMAND, award_xp), group=-12)

    async def daily_report():
        ch = channel()
        if not ch:
            return
        state = lab_state(ch["chat_id"])
        now = datetime.now(UZ)
        day = now.date().isoformat()
        if not state["daily"] or state["last_report"] == day or now.hour < 20:
            return
        chat, _ = await checked(app.bot, ch["chat_id"])
        count = await app.bot.get_chat_member_count(chat.id)
        before = state["last_count"]
        change = "Первый замер" if before is None else f"Изменение с прошлого отчёта: {count-before:+d}"
        # Claim this date before sending; avoid duplicate daily messages on interrupted sends.
        with closing(db()) as c, c:
            updated = c.execute("UPDATE channel_lab SET last_report=?,last_count=? WHERE chat_id=? AND daily=1 AND (last_report IS NULL OR last_report!=?)", (day,count,chat.id,day)).rowcount
        if updated:
            await app.bot.send_message(admin_id(), f"📈 Отчёт канала · {now:%d.%m.%Y}\n{chat.title}\nУчастников: {count}\n{change}")

    async def worker():
        next_report_check = 0
        while True:
            try:
                if time.monotonic() >= next_report_check:
                    next_report_check = time.monotonic()+60
                    try:
                        await ensure_channel(app.bot)
                        await daily_report()
                    except Exception as e:
                        log.warning("Channel daily report unavailable: %s", type(e).__name__)
                with closing(db()) as c, c:
                    row = c.execute("SELECT * FROM channel_admin_jobs WHERE chat_id=? AND status='pending' AND due<=? ORDER BY due LIMIT 1", (verified_channel_id,int(time.time()))).fetchone()
                    if row:
                        c.execute("UPDATE channel_admin_jobs SET status='sending' WHERE id=?", (row["id"],))
                if row:
                    try:
                        sent = await publish(app.bot, row["chat_id"], dict(row))
                        with closing(db()) as c, c:
                            c.execute("UPDATE channel_admin_jobs SET status='sent',message_id=? WHERE id=?", (sent.message_id,row["id"]))
                    except Exception as e:
                        with closing(db()) as c, c:
                            c.execute("UPDATE channel_admin_jobs SET status='failed' WHERE id=?", (row["id"],))
                        log.warning("Channel scheduled post failed: %s", type(e).__name__)
                        try:
                            await app.bot.send_message(admin_id(), f"⚠️ Не удалось отправить запланированный пост #{row['id']}. Проверь /jobs.")
                        except Exception:
                            pass
                    continue
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("Channel scheduling loop failed")
            await asyncio.sleep(10)
    return worker
