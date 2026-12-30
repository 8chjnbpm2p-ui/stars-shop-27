# Mirohodec Shop — independent web storefront

- Public catalogue (no games or Telegram Mini App SDK): `/store.html` on static GitHub Pages.
- Real same-origin account page: `https://starsshopbot27.onrender.com/store/` after the next authorized deployment.
- Keep the existing Telegram Mini App and its game URLs untouched. This browser-only route is not a Mini App payment method.

## What runs without enabling payments

The server serves the catalogue and uses the existing authenticated read-only balance viewer. Only the authenticated account's real balance and entries are shown. A verified owner can read the existing request journal and order/balance overview. No bank details, deposit submission, or checkout are available when payment permission, account or supplier configuration is absent. A public static catalogue is not a checkout.

## Enable only after merchant review

Use the existing production wallet and reviewed registry. `S27_WALLET_ENABLED` and `S27_WALLET_FULFILL` remain off unless the issuing bank and applicable jurisdiction permit the method and the merchant's age/eligibility, product resale authorization, refund/receipt requirements, price/currency terms, supplier stock and funding have been verified. No personal PAN, CVV, PIN, login code or SMS content is collected. Actual authorized bank payment instructions are kept in the server configuration, not the public repository. Existing rate, registry, OIDC, ledger and supplier guards remain mandatory.

Customer selects an amount and transfers it outside the website through an authorized bank channel. The customer enters only the actual bank transaction reference and amount; each request is recorded pending. The owner opens the browser admin dashboard after Telegram Login and independently checks the settled credit in the bank statement, amount, and transaction reference. A screenshot or SMS alone is not authoritative. The server verifies the owner session and expected amount/reference, locks the row, prevents duplicate credit and records the ledger entry and audit event atomically. Repeated confirmation cannot credit twice.

A customer order uses the actual server catalog, validates recipient fields and supplier stock, and debits the ledger once. Existing provider delivery and refund mechanisms remain unchanged; no stored payment card or direct cash withdrawal feature is added.

## Test

`PYTHONPATH=.:tests python -m unittest -v tests/test_browser_store.py tests/test_wallet_http.py tests/test_wallet.py`

These tests use an ephemeral loopback PostgreSQL cluster and disposable simulated provider only. Never run them against a production DSN or actual supplier account.
