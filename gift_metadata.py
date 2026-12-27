"""Read-only public Telegram gift previews for whitelisted Fragment listings."""
import asyncio
import json
import re
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

import aiohttp
from aiohttp import web

ROOT = Path(__file__).resolve().parent
VALID_SLUG = re.compile(r"[a-z0-9]+-[1-9][0-9]{0,11}\Z")
CDN_HOST = re.compile(r"cdn[0-9]*\.telesco\.pe\Z")
MAX_HTML_BYTES = 1_000_000
CACHE_TTL = 6 * 3600
FAIL_TTL = 120
LIMIT = asyncio.Semaphore(4)
cache = {}

def normalize(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())

def read_assignment(path, prefix):
    raw = path.read_text(encoding="utf-8")
    return json.loads(raw.split(prefix, 1)[1].strip().rstrip(";"))

def allowed_lots():
    try:
        cols = read_assignment(ROOT / "gifts" / "collections-data.js", "window.S27GiftCollections=")
        snap = read_assignment(ROOT / "gifts" / "fragment-data.js", "window.S27FragmentLots=")
        names = {normalize(row["name"]): re.sub(r"[^A-Za-z0-9]", "",row["name"]) for row in cols}
        return {
            f"{coll}-{lot[0]}": f"{names[coll]}-{lot[0]}"
            for coll, group in snap["byCollection"].items() if coll in names
            for lot in group["lots"] if VALID_SLUG.fullmatch(f"{coll}-{lot[0]}")
        }
    except (OSError,ValueError,TypeError,KeyError,IndexError):
        return {}

ALLOWED = allowed_lots()

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.fields = {}
    def handle_starttag(self, tag, attrs):
        if tag != "meta":
            return
        a = dict(attrs)
        key = a.get("property") or a.get("name")
        if key in {"og:title", "og:description", "og:image"}:
            self.fields[key] = a.get("content", "")

def valid_image(url):
    try:
        p = urlparse(url)
        return bool(
            len(url) <= 1200 and p.scheme == "https" and p.hostname and
            CDN_HOST.fullmatch(p.hostname) and p.path.startswith("/file/") and
            not p.username and not p.password and not p.port and not p.query and not p.fragment
        )
    except (ValueError,TypeError):
        return False

def parse_preview(html, slug):
    p = Metadata()
    p.feed(html)
    fields = p.fields
    if normalize(fields.get("og:title", "")) != normalize(slug):
        return None
    image = fields.get("og:image", "")
    if not valid_image(image):
        return None
    attrs = {}
    for line in fields.get("og:description", "").splitlines():
        key, sep, value = line.partition(":")
        if sep and key in ("Model","Backdrop","Symbol") and 0 < len(value.strip()) < 100:
            attrs[key.lower()] = value.strip()
    if not all(key in attrs for key in ("model","backdrop","symbol")):
        return None
    return {"image": image, **attrs}

def read_seeds():
    try:
        seeds = read_assignment(ROOT / "gifts" / "fragment-metadata.js", "window.S27FragmentMetadata=")
        return {key: value for key, value in seeds.items() if key in ALLOWED and
                isinstance(value,dict) and valid_image(value.get("image","")) and
                all(isinstance(value.get(a),str) and 0<len(value[a])<100 for a in ("model","backdrop","symbol"))}
    except (OSError,ValueError,TypeError,KeyError,IndexError):
        return {}

SEEDS = read_seeds()

async def load_public(slug):
    async with LIMIT:
        now = time.monotonic()
        old = cache.get(slug)
        if old is not None and now < old[0]:
            return old[1]
        data = None
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8),headers={"Accept":"text/html"}) as session:
                async with session.get("https://t.me/nft/"+ALLOWED[slug],allow_redirects=False) as response:
                    if response.status == 200 and response.content_type == "text/html":
                        chunks = bytearray()
                        async for chunk in response.content.iter_chunked(16384):
                            chunks.extend(chunk)
                            if len(chunks) > MAX_HTML_BYTES:
                                break
                        if len(chunks) <= MAX_HTML_BYTES:
                            data = parse_preview(chunks.decode("utf-8","replace"),slug)
        except (aiohttp.ClientError,asyncio.TimeoutError,ValueError,UnicodeError):
            data = None
        cache[slug] = (time.monotonic()+(CACHE_TTL if data else FAIL_TTL),data)
        return data

async def gift_metadata(request):
    slug = request.query.get("slug","")
    if not VALID_SLUG.fullmatch(slug) or slug not in ALLOWED:
        return web.json_response({"error":"Unknown listing"},status=404)
    data = SEEDS.get(slug) or await load_public(slug)
    if not data:
        return web.json_response({"error":"Preview temporarily unavailable"},status=503)
    return web.json_response(data,headers={"Cache-Control":"public, max-age=900"})
