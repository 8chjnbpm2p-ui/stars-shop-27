"""Owner-only channel management for Stars Shop 27."""
import asyncio
import logging
import re
import time
from datetime import datetime, timedelta, timezone
from contextlib import closing

from telegram import InlineKeyboardButton as B, InlineKeyboardMarkup as K, ForceReply
from telegram.ext import CommandHandler, CallbackQueryHandler, MessageHandler, ApplicationHandlerStop, filters

log = logging.getLogger(__name__)
UZ = timezone(timedelta(hours=5))

def install_channel_admin(app, db, admin_id):
    def owner(update):
        return bool(update.effective_user and update.effective_chat
                    and update.effective_chat.type == "private"
                    and update.effective_user.id == admin_id())

    with closing(db()) as c, c:
        c.execute("CREATE TABLE IF NOT EXISTS channel_admin_config (id INTEGER PRIMARY KEY CHECK(id=1), chat_id INTEGER NOT NULL, title TEXT NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS channel_admin_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, due INTEGER NOT NULL, body TEXT NOT NULL, photo TEXT, status TEXT NOT NULL DEFAULT 'pending', message_id INTEGER)")
        # An interrupted send is deliberately not retried automatically to avoid duplicate posts.
        c.execute("UPDATE channel_admin_jobs SET status='uncertain' WHERE status='sending'")

    def channel():
        with closing(db()) as c:
            return c.execute("SELECT chat_id,title FROM channel_admin_config WHERE id=1").fetchone()

    async def checked(bot, chat_id):
        chat = await bot.get_chat(chat_id)
        if chat.type != "channel":
            raise ValueError("Это не канал.")
        who = await bot.get_chat_member(chat.id, admin_id())
        me = await bot.get_chat_member(chat.id, bot.id)
        if who.status not in ("creator", "administrator") or me.status != "administrator":
            raise ValueError("Владелец и бот должны быть администраторами канала.")
        return chat, me

    def keyboard():
        return K([[B("📝 Создать пост", callback_data="ca:post"), B("⏰ Расписание", callback_data="ca:schedule")],
                  [B("📊 Статистика", callback_data="ca:stats"), B("📢 Канал", callback_data="ca:channel")],
                  [B("📌 Закрепить", callback_data="ca:pin"), B("🗑 Удалить", callback_data="ca:delete")],
                  [B("📋 Запланированные", callback_data="ca:jobs")]])

    async def menu(m):
        ch = channel()
        await m.reply_text("👑 Панель владельца Stars Shop 27\nКанал: " + (ch["title"] if ch else "не привязан") + "\nВыбери действие:", reply_markup=keyboard())

    async def ask(m, context, action, text):
        prompt = await m.reply_text(text, reply_markup=ForceReply(selective=True, input_field_placeholder="Ответь на это сообщение"))
        context.user_data["ca_prompt"] = (prompt.message_id, action)

    async def publish(bot, chat_id, draft):
        _, rights = await checked(bot, chat_id)
        if not rights.can_post_messages:
            raise ValueError("У бота нет права публиковать сообщения.")
        body = draft["body"]
        if draft.get("photo"):
            return await bot.send_photo(chat_id, draft["photo"], caption=body)
        return await bot.send_message(chat_id, body)

    async def action(m, context, key):
        if key == "channel":
            await ask(m, context, "channel", "Перешли пост из своего канала ответом на это сообщение. Или отправь @username канала / его ID (-100…).")
            return
        ch = channel()
        if not ch:
            await m.reply_text("Сначала привяжи канал: /channel")
            return
        if key == "stats":
            chat, rights = await checked(context.bot, ch["chat_id"])
            n = await context.bot.get_chat_member_count(chat.id)
            await m.reply_text(f"📊 {chat.title}\nУчастников: {n}\nПубликация: {'✅' if rights.can_post_messages else '❌'}\nРедактирование: {'✅' if rights.can_edit_messages else '❌'}\nУдаление: {'✅' if rights.can_delete_messages else '❌'}\nПросмотры отдельных постов Bot API не предоставляет.")
        elif key in ("post", "schedule"):
            await ask(m, context, key, "Отправь текст будущего поста или одну фотографию с подписью ответом на это сообщение.")
        elif key in ("pin", "delete"):
            await ask(m, context, key, "Перешли нужную публикацию из привязанного канала или отправь её числовой ID ответом на это сообщение.")
        elif key == "jobs":
            with closing(db()) as c:
                rows = c.execute("SELECT id,due,status FROM channel_admin_jobs WHERE chat_id=? AND status IN ('pending','sending','failed','uncertain') ORDER BY due LIMIT 15", (ch["chat_id"],)).fetchall()
            if not rows:
                await m.reply_text("Нет запланированных публикаций.")
                return
            lines = ["📋 Запланированные публикации"]
            buttons = []
            for row in rows:
                lines.append(f"#{row['id']} · {datetime.fromtimestamp(row['due'],UZ):%d.%m %H:%M} · {row['status']}")
                if row["status"] == "pending":
                    buttons.append([B(f"Отменить #{row['id']}", callback_data=f"ca:canceljob:{row['id']}")])
            await m.reply_text("\n".join(lines), reply_markup=K(buttons) if buttons else None)

    async def command(update, context):
        if not owner(update):
            return
        m = update.effective_message
        key = m.text.split()[0].split("@")[0].lower().lstrip("/")
        context.user_data.pop("ca_prompt", None)
        context.user_data.pop("ca_draft", None)
        try:
            if key == "admin":
                await menu(m)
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
            if key == "cancel":
                context.user_data.pop("ca_draft", None)
                context.user_data.pop("ca_prompt", None)
                await m.edit_reply_markup(None)
                await m.reply_text("Отменено.")
            elif key.startswith("canceljob:"):
                ch = channel()
                with closing(db()) as c, c:
                    count = c.execute("UPDATE channel_admin_jobs SET status='cancelled' WHERE id=? AND chat_id=? AND status='pending'", (int(key.split(":")[1]), ch["chat_id"] if ch else 0)).rowcount
                await m.reply_text("Публикация отменена." if count else "Задание уже недоступно.")
            elif key in ("publish", "queue", "confirmdelete", "confirmpin"):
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
                await action(m, context, key)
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
            elif key in ("post", "schedule"):
                ch = channel()
                body = m.caption or m.text or ""
                photo = m.photo[-1].file_id if m.photo else None
                if not body and not photo:
                    raise ValueError("Нужен текст или фото.")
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

    app.add_handler(CommandHandler(["admin","channel","post","schedule","stats","pin","delete","jobs"], command), group=-10)
    app.add_handler(CallbackQueryHandler(callback, pattern=r"^ca:"), group=-10)
    app.add_handler(MessageHandler(filters.ChatType.PRIVATE & (filters.REPLY | filters.FORWARDED) & ~filters.COMMAND, reply), group=-10)

    async def worker():
        while True:
            try:
                with closing(db()) as c, c:
                    row = c.execute("SELECT * FROM channel_admin_jobs WHERE status='pending' AND due<=? ORDER BY due LIMIT 1", (int(time.time()),)).fetchone()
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
