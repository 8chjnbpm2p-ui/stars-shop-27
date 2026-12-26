"""Optional read-only YuPay review. No requests on import. Never creates an order."""
import argparse
import csv
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from .catalog import Pricing, money, catalogue
from .providers import ReadOnlyYuPay, YuPay, Problem, require


def rates(env):
    names = ["XTR_REWARD_USD", "PAYMENT_FEE", "FIXED_FEE_USD", "TARGET_MARGIN",
             "WITHDRAWAL_FEE", "DEPOSIT_UZS_PER_USD", "PAYOUT_UZS_PER_USD",
             "BUYER_UZS_PER_XTR"]
    return Pricing(*(money(env[name]) for name in names))


def forecast(cost, cap, pricing):
    xtr = pricing.price(cost)
    gross = pricing.gross(xtr)
    profit = pricing.net(xtr) - cost
    return (xtr, xtr * pricing.buyer_uzs_per_xtr, profit * pricing.deposit_uzs_per_usd,
            profit / gross, "к проверке" if cap and xtr * pricing.buyer_uzs_per_xtr <= money(cap)
            else "скрыть")


def safe_text(value):
    value = str(value).replace("\r"," ").replace("\n"," ").strip()
    return "'" + value if value.startswith(("=", "-", "+", "@")) else value


def read_inventory(api):
    """Private operator report, no raw responses, delivery artifacts, accounts or tokens."""
    merchant = api.profile()
    inventory = {"status":merchant["status"],"balance_usd":str(money(merchant["balance_usd"])),
                 "telegram":{}, "topups":[], "vouchers":[]}
    tg = api.telegram()
    if tg.get("stars"):
        inventory["telegram"]["stars"]={k:tg["stars"][k] for k in ("unit_price_usd","min","max","available")}
    inventory["telegram"]["premium"]=[{k:p[k] for k in ("months","price_usd","available")} for p in tg["premium"]]
    for key, data in (("topups",api.brands()),("vouchers",api.vouchers())):
        inventory[key]=[{k:b.get(k) for k in ("slug","name","region")} for b in data]
    return inventory


def export(api, approved, pricing, stream):
    merchant = api.profile()
    balance = money(merchant["balance_usd"])
    writer = csv.writer(stream, delimiter=";")
    writer.writerow(["Раздел","Товар","Регион","Опт USD","Рынок UZS","Цена XTR",
                     "Эквивалент покупателя UZS","Расчётная прибыль UZS","Доля прибыли","Решение"])
    for sku, item in catalogue(api,approved).items():
        cap = approved.get("ceilings",{}).get(sku)
        xtr, retail, income, margin, decision=forecast(item.cost,cap,pricing)
        if item.cost > balance or merchant["status"] != "active":
            decision = "заблокировано"
        writer.writerow([item.category,safe_text(item.name),safe_text(item.region),str(item.cost),
                         str(money(cap)) if cap else "",xtr,format(retail,".2f"),
                         format(income,".2f"),format(margin,".4f"),decision])


def main():
    parser=argparse.ArgumentParser(description="YuPay · только GET. Не указывайте ключ в командной строке.")
    parser.add_argument("--read-only",action="store_true",required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--forecast",action="store_true")
    parser.add_argument("--section",choices=["topups","vouchers"])
    parser.add_argument("--brand")
    args=parser.parse_args()
    try:
        api=YuPay(ReadOnlyYuPay())
        if args.forecast:
            approved=json.loads(Path(os.environ["S27_REVIEWED_CATALOG"]).read_text("utf-8"))
            require(approved["authorized"] is True and approved["reviewed_for_region_and_age"] is True
                    and approved["payment_allowed"] is True and
                    datetime.fromisoformat(approved["valid_until"]) > datetime.now(timezone.utc))
            pricing=rates(os.environ)
        else:
            inventory=read_inventory(api)
            if args.brand or args.section:
                require(args.brand and args.section and any(b["slug"] == args.brand for b in inventory[args.section]))
                detail=(api.topups if args.section=="topups" else api.vouchers)(args.brand)
                inventory["selected"] = [{k:sku.get(k) for k in ("sku_id","name","in_stock","stock","price_usd","fields")}
                                         for sku in detail["skus"]]
        # Never overwrite an existing file. Server operator is responsible for private storage.
        with open(args.output,"x",encoding="utf-8-sig",newline="",
                              opener=lambda f, flags: os.open(f,flags,0o600)) as out:
            if args.forecast:
                export(api,approved,pricing,out)
            else:
                json.dump(inventory,out,ensure_ascii=False,indent=2)
    except Exception:
        raise SystemExit("Проверка не завершена. Сверьте настройки, права доступа и путь нового файла.") from None


if __name__=="__main__":
    main()
