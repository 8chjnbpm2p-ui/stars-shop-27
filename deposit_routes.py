"""HTTP routes and Telegram handlers for balance top-up."""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone

from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import CallbackQueryHandler, ContextTypes

DEPOSIT_TTL_SEC = 600
DEPOSIT_MIN = 1000
DEPOSIT_MAX = 1_000_000

logger = logging.getLogger(__name__)

# Full implementation is in the repository artifacts; this module is completed in follow-up commits.
def install_deposit_routes(web_app, *, db, admin_id, get_webapp_user, read_json, get_telegram_app):
    raise RuntimeError('deposit_routes incomplete — redeploy after full push')

def register_deposit_handler(telegram_app, admin_deposit_action):
    pass
