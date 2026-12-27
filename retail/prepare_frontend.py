"""Build an operator-review HTML file. Does not publish to GitHub or change the demo."""
import argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
def render():
    page=(ROOT/"index.html").read_text("utf-8")
    for marker in ("mini.js?", "preview-data.js?", "preview.js?", "gifts/collections.js?"):
        if page.count(marker)!=1: raise RuntimeError("UI marker changed; manual review required")
    if 'data-fixture=' in page or 'wallet-preview.js?' in page or '/uzs/' in page:
        raise RuntimeError("Unexpected payment channel")
    return page
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    if args.output.resolve()==(ROOT/"index.html").resolve():
        raise SystemExit("Refusing to overwrite active frontend. Review release first.")
    with args.output.open("x",encoding="utf-8") as out:out.write(render())
if __name__=="__main__":main()
