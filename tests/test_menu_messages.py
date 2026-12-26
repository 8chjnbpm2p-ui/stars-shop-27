import asyncio
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

from telegram.error import BadRequest
from menu_messages import show_private_menu, _last_menu


class MenuTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = lambda: sqlite3.connect(Path(self.tmp.name) / "state.db")
        self.bot = NS(send_message=AsyncMock(), delete_message=AsyncMock())
        self.context = NS(bot=self.bot)
        self.chat = NS(type="private", id=100)
        self.input = NS(chat=self.chat, message_id=1, reply_text=AsyncMock())

    def tearDown(self):
        self.tmp.cleanup()

    async def test_customer_navigation_removes_only_known_menu_and_command(self):
        self.bot.send_message.side_effect = [NS(message_id=2), NS(message_id=5)]
        await show_private_menu(self.input, self.context, self.db, "Home")
        await show_private_menu(NS(chat=self.chat, message_id=4), self.context, self.db, "Category")
        self.assertEqual([x.kwargs["message_id"] for x in self.bot.delete_message.await_args_list], [1, 2, 4])
        self.assertEqual(_last_menu(self.db, 100), 5)
        # Independent chat cannot inherit previous menu IDs.
        self.assertIsNone(_last_menu(self.db, 200))

    async def test_owner_callbacks_edit_in_place(self):
        self.bot.send_message.return_value = NS(message_id=3)
        await show_private_menu(self.input, self.context, self.db, "Admin")
        msg = NS(chat=self.chat, message_id=3, edit_text=AsyncMock())
        for label in ("Payments", "Orders", "Admin"):
            await show_private_menu(msg, self.context, self.db, label, edit=True)
        self.assertEqual(msg.edit_text.await_count, 3)
        self.assertEqual(self.bot.send_message.await_count, 1)
        self.assertEqual(self.bot.delete_message.await_count, 1)
        self.assertEqual(_last_menu(self.db, 100), 3)

    async def test_old_message_fallback_and_delete_failure(self):
        self.bot.send_message.return_value = NS(message_id=9)
        msg = NS(chat=self.chat, message_id=3, edit_text=AsyncMock(side_effect=BadRequest("Message can't be edited")))
        self.bot.delete_message.side_effect = BadRequest("Message can't be deleted")
        await show_private_menu(msg, self.context, self.db, "Admin", edit=True)
        self.assertEqual(_last_menu(self.db, 100), 9)
        self.bot.delete_message.assert_awaited_once_with(chat_id=100, message_id=3)

    async def test_not_modified_does_not_send_again(self):
        msg = NS(chat=self.chat, message_id=3, edit_text=AsyncMock(side_effect=BadRequest("Message is not modified")))
        await show_private_menu(msg, self.context, self.db, "Admin", edit=True)
        self.bot.send_message.assert_not_awaited()
        self.bot.delete_message.assert_not_awaited()

    async def test_start_and_welcome_preserved(self):
        self.bot.send_message.side_effect = [NS(message_id=2), NS(message_id=4), NS(message_id=6)]
        await show_private_menu(self.input, self.context, self.db, "Welcome", permanent=True)
        self.assertIsNone(_last_menu(self.db, 100))
        await show_private_menu(NS(chat=self.chat, message_id=3), self.context, self.db, "Category")
        await show_private_menu(NS(chat=self.chat, message_id=4), self.context, self.db, "Home", remove_input=False)
        self.assertEqual([x.kwargs["message_id"] for x in self.bot.delete_message.await_args_list], [3, 4])
        self.assertEqual(_last_menu(self.db, 100), 6)

    async def test_group_never_deletes(self):
        self.input.chat.type = "group"
        await show_private_menu(self.input, self.context, self.db, "Menu")
        self.input.reply_text.assert_awaited_once()
        self.bot.delete_message.assert_not_awaited()
        self.assertIsNone(_last_menu(self.db, 100))
