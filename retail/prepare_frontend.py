"""Build an operator-review HTML file. Does not publish to GitHub or change the demo."""
import argparse
import re
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
def render():
    page=(ROOT/"index.html").read_text("utf-8")
    # Strip the read-only published preview before building a real-mode candidate.
    page=re.sub(r"<!-- s27:preview-(head|store|body):start -->.*?<!-- s27:preview-\1:end -->","",page,flags=re.S)
    slots={
      "<!-- s27:extensions-head -->": '<link rel="stylesheet" href="./retail/web/catalog.css"><script>window.StarsRetailMode="production";</script>',
      "<!-- s27:catalog -->": '<div class="s27" id="s27Store"></div>',
      "<!-- s27:orders -->": '<div class="s27" id="s27Orders"></div>',
      "<!-- s27:extensions-body -->": '<script src="./retail/web/catalog.js"></script>',
    }
    for marker, value in slots.items():
        if page.count(marker)!=1: raise RuntimeError("UI marker changed; manual review required")
        page=page.replace(marker,value)
    return page
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    if args.output.resolve()==(ROOT/"index.html").resolve():
        raise SystemExit("Refusing to overwrite active frontend. Review release first.")
    with args.output.open("x",encoding="utf-8") as out:out.write(render())
if __name__=="__main__":main()
