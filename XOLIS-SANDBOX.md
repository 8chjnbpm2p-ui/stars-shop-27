# Xolis browser sandbox (UZS)

This is a layout and state-machine test, **not an activated payments integration**.
No page creates a live Xolis invoice, receives funds, reads a bank notification,
changes the production wallet, or issues digital goods.

- Telegram Mini App (including a frame, Telegram platform marker or initData):
  the Xolis method is hidden. Digital goods remain payable only in Stars.
- Ordinary browser on the existing GitHub Pages project: Wallet → Xolis (Test)
  opens `xolis-test.html`. The local test admin and buyer share a dedicated
  browser-local sandbox. The owner can test the complete experience on a phone.
  Its default link is example.com; saved HTTPS test URLs are shown in plain
  link/QR form and are never opened automatically. The admin tab is visibly a
  simulation, not a role in the real shop.
- After the next free server deployment, the actual authenticated owner of the
  read-only `/uzs/` balance site can open `/uzs/xolis-test/`. The server
  keeps the test link and requests in ephemeral isolated memory. It requires
  the verified owner's existing session, rejects Telegram contexts and
  cross-origin calls, and never accesses the live balance except normal
  session identity verification.

## Test flow

Choose an amount 1,000–1,000,000 UZS. A request gets a 10-minute immutable
expiry and a snapshot of the configured test link. Click “Я оплатил · тест”
to send it to the **test** admin queue. The owner can approve or reject;
a repeated approval cannot add the test amount twice. The test balance is
displayed separately. Refresh preserves the local test request; server
test data is intentionally lost on restart. An unsubmitted expired request
cannot be approved. No personal card fields, SMS codes or real transaction IDs
are collected.

## Production blockers

Parent's actual merchant account and permitted activities must be reviewed,
along with verified payment links and merchant terms. A genuine browser
checkout needs amount-specific provider orders or settlement references,
authorized server-side merchant reconciliation, a durable idempotency key
and a protected ledger. Never trust “Я оплатил”, a QR scan, a screenshot, a
client success event, or a mere timeout as proof of real payment. Telegram
digital goods must remain Stars-only, irrespective of the browser test.

## Checks

`node tests/test_xolis_sandbox.cjs` and
`node tests/test_wallet_payment_visibility.cjs`
`PYTHONPATH=.:tests python -m unittest -v tests/test_xolis_sandbox.py`

The QR generator is bundled locally under the MIT license. No third-party QR
service receives a test link.
