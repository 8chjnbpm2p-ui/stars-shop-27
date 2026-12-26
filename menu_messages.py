"""Track disposable private-chat menu screens, never receipts or support messages."""
import logging
from contextlib import closing

from telegram.error import TelegramError, BadRequest

log = logging.getLogger(__name__)


def _last_menu(db, chat_id, new_id=None, *, clear=False):
    with closing(db()) as conn, conn:
        conn.execute("CREATE TABLE IF NOT EXISTS private_menu_messages_v2 (chat_id INTEGER PRIMARY KEY, message_id INTEGER NOT NULL)")
        row = conn.execute("SELECT message_id FROM private_menu_messages_v2 WHERE chat_id=?", (chat_id,)).fetchone()
        if clear:
            conn.execute("DELETE FROM private_menu_messages_v2 WHERE chat_id=?", (chat_id,))
        elif new_id is not None:
            conn.execute("INSERT OR REPLACE INTO private_menu_messages_v2(chat_id,message_id) VALUES (?,?)", (chat_id, new_id))
        return row[0] if row else None


async def _remove(bot, chat_id, message_id):
    if message_id is None:
        return
    try:
        await bot.delete_message(chat_id=chat_id, message_id=message_id)
    except TelegramError:
        # Telegram limits deletion by message age and availability.
        log.debug("Could not remove previous private menu")


async def show_private_menu(message, context, db, text, *, reply_markup=None, edit=False, remove_input=True, permanent=False):
    """Replace only a menu previously written by this helper.
    For inline callback navigation, edit the clicked bot screen in place.
    The calling handler must validate the private chat and known navigation input.
    """
    if message.chat.type != "private":
        return await message.reply_text(text, reply_markup=reply_markup)
    chat_id = message.chat.id
    previous = _last_menu(db, chat_id)
    if edit:
        try:
            await message.edit_text(text, reply_markup=reply_markup)
            sent = message
        except BadRequest as exc:
            if "message is not modified" in str(exc).lower():
                sent = message
            else:
                sent = await context.bot.send_message(chat_id=chat_id, text=text, reply_markup=reply_markup)
    else:
        sent = await context.bot.send_message(chat_id=chat_id, text=text, reply_markup=reply_markup)
    _last_menu(db, chat_id, sent.message_id, clear=permanent)
    if previous is not None and previous != sent.message_id:
        await _remove(context.bot, chat_id, previous)
    if edit and message.message_id != sent.message_id and message.message_id != previous:
        await _remove(context.bot, chat_id, message.message_id)
    elif not edit and not permanent and remove_input and message.message_id != previous and message.message_id != sent.message_id:
        await _remove(context.bot, chat_id, message.message_id)
    return sent
