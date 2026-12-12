"""Produce a candidate snapshot, saving nothing on GitHub. Python stdlib only."""
import argparse, concurrent.futures, datetime as dt, html, json, math, re, sys, urllib.request
from pathlib import Path

UTC=dt.timezone.utc
BASE="https://fragment.com"
COLLECTIONS={"chillflame", "xmasstocking", "vicecream", "bigyear", "lolpop",
             "icecream", "instantramen", "easteregg"}

def field(pattern, markup):
    m=re.search(pattern,markup,re.S)
    return html.unescape(m[1]).strip() if m else None

def get(route):
    with urllib.request.urlopen(BASE+route,timeout=12) as r:
        if r.url.split("/")[2]!="fragment.com": raise ValueError("Unexpected host")
        return r.read(2200000).decode("utf8")

def estimate_prices(gram, rub, floor):
    # Fractional listings use the next tier. Include the agreed fee buffer.
    tier = math.ceil(gram)
    uzs = math.ceil(tier * floor / 1000) * 1000 + 20000
    return uzs, max({8: 700, 9: 780, 10: 850}[tier], math.ceil(uzs / rub / 10) * 10)


def parse_detail(slug, markup, now, rub, floor):
    status=field(r'tm-section-header-status[^>]*>([^<]+)',markup)
    if status is None: raise ValueError("No verified listing status")
    if status!="For sale": return None
    title=field(r'tm-section-header-title[^>]*>([^<]+)',markup)
    if not title or not title.endswith(" #"+slug.rsplit("-",1)[1]): raise ValueError("Wrong lot")
    price=field(r'Buy for <span[^>]*>([0-9.]+)</span>',markup)
    end=field(r'<time class="tm-countdown-timer" datetime="([^"]+)',markup)
    if not price or not end: return None
    expiry=dt.datetime.fromisoformat(end)
    ton=float(price)
    if not (8<=ton<=10 and expiry>now): return None
    uzs, rub_estimate=estimate_prices(ton,rub,floor)
    row={"title":title.rsplit(" #",1)[0],"url":BASE+"/gift/"+slug,
         "estimateUzs":uzs,"estimateRub":rub_estimate,
         "fragment":{"ton":ton,"checkedAt":now.isoformat(timespec="seconds"),"expiresAt":expiry.isoformat()}}
    for name,key in [("Model","model"),("Backdrop","background"),("Symbol","symbol")]:
        val=field(r"attr%5B"+name+r'%5D=[^"]*" class="table-cell-value-link">([^<]+)',markup)
        if val:row[key]=val
    return row

def candidates(markup, now):
    for slug,card in re.findall(r'<a href="/gift/([a-z0-9]+-[0-9]+)(?:\?[^"]*)?" class="tm-grid-item">(.*?)</a>',markup,re.S):
        if "tm-status-avail" not in card: continue
        price=field(r'class="tm-grid-item-value [^"]*icon-ton">([0-9.]+)',card)
        end=field(r'<time datetime="([^"]+)',card)
        if price and end and 8<=float(price)<=10 and dt.datetime.fromisoformat(end)-now>=dt.timedelta(days=30):
            yield (end,slug)

def main():
    cli=argparse.ArgumentParser();cli.add_argument("--previous",required=True);cli.add_argument("--fixture");cli.add_argument("--rub",type=float,required=True);cli.add_argument("--uzs-per-ton",type=int,default=10000);a=cli.parse_args()
    if not 20<=a.rub<=1000 or not 10000<=a.uzs_per_ton<=100000:cli.error("invalid pricing references")
    prior=json.loads(Path(a.previous).read_text()); now=dt.datetime.now(UTC)
    def normalized_route(route):
        if not re.fullmatch(r"/gift/[a-z0-9]+-[1-9][0-9]{0,11}", route):raise ValueError("Untrusted listing route")
        return route
    def detail(slug):
        route=normalized_route("/gift/"+slug)
        markup=(Path(a.fixture)/"details"/(slug+".html")).read_text() if a.fixture else get(route)
        return parse_detail(slug,markup,now,a.rub,a.uzs_per_ton)
    existing={}
    for row in prior["lots"]:
        m=re.fullmatch(r"https://fragment\.com/gift/([a-z0-9]+-[1-9][0-9]{0,11})",row["url"])
        if m and m[1].rsplit("-",1)[0] in COLLECTIONS: existing[m[1].rsplit("-",1)[0]]=m[1],row
    queue={}
    def collect(data):
        for end,slug in candidates(data,now):
            collection=slug.rsplit("-",1)[0]
            if collection in COLLECTIONS:queue.setdefault(collection,set()).add((end,slug))
    try: collect((Path(a.fixture)/"market.html").read_text() if a.fixture else get("/gifts?filter=sale"))
    except Exception as e: print("Catalog candidate lookup unavailable:",type(e).__name__,file=sys.stderr)
    def lookup(collection):
        if collection in existing:
            slug,row=existing[collection]
            try:
                latest=detail(slug)
                if latest:return latest
            except Exception:
                print("Could not confirm:",slug,file=sys.stderr)
                return row # Never promote unknown availability; browser expires last check automatically.
        try:
            if collection=="chillflame" or not queue.get(collection):
                markup=(Path(a.fixture)/(collection+".html")).read_text() if a.fixture else get("/gifts/"+collection+"?filter=sale")
                collect(markup)
        except Exception: pass
        for _,slug in sorted(queue.get(collection,()),reverse=True)[:3]:
            try:
                row=detail(slug)
                if row and dt.datetime.fromisoformat(row["fragment"]["expiresAt"])-now>=dt.timedelta(days=30): return row
            except Exception: pass
        return None
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        rows=[r for r in executor.map(lookup,sorted(COLLECTIONS)) if r]
    print(json.dumps({"pricing":{"uzsPerGram":a.uzs_per_ton,"rubUzs":a.rub},"lots":rows},ensure_ascii=False,indent=2))
if __name__=="__main__":main()
