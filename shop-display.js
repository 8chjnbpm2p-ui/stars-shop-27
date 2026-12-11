(() => {
  "use strict";
  const currencyKey = "stars-shop:display-currency:v1";
  const quoteKey = "stars-shop:rub-quote:v1";
  const rubUrl = "https://cbu.uz/ru/arkhiv-kursov-valyut/json/RUB/";
  const day = 864e5;
  const integer = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 0});
  const decimal = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
  const buttons = [...document.querySelectorAll("[data-shop-currency]")];
  const note = document.getElementById("shopCurrencyNote");
  const status = document.getElementById("shopCurrencyText");
  const source = document.getElementById("shopCurrencySource");

  function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function save(key, val) { try { localStorage.setItem(key, val); } catch {} }

  function validQuote(value) {
    if (!value || !Number.isFinite(value.rate) || value.rate <= 0 ||
        !Number.isFinite(value.fetchedAt) || value.fetchedAt > Date.now() ||
        Date.now() - value.fetchedAt > 7 * day) return false;
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.date);
    if (!match) return false;
    const officialDate = Date.UTC(+match[3], +match[2] - 1, +match[1]);
    return officialDate <= Date.now() + day && Date.now() - officialDate <= 14 * day;
  }

  let currency = read(currencyKey) === "RUB" ? "RUB" : "UZS";
  let quote = null;
  try {
    const cached = JSON.parse(read(quoteKey));
    if (validQuote(cached)) quote = cached;
  } catch {}
  let pending = null;
  let tried = false;

  function formatPrice(amount) {
    if (!Number.isFinite(amount)) return "—";
    if (currency === "RUB" && validQuote(quote)) {
      return (amount ? "≈ " : "") + decimal.format(amount / quote.rate) + " ₽";
    }
    return integer.format(amount) + " сум";
  }

  function render() {
    buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.shopCurrency === currency)));
    document.querySelectorAll("[data-price-uzs]").forEach(node => {
      node.textContent = (node.dataset.pricePrefix || "") + formatPrice(Number(node.dataset.priceUzs));
    });
    note.hidden = currency !== "RUB";
    source.hidden = !validQuote(quote);
    if (validQuote(quote)) {
      status.textContent = "Рубли ориентировочно · курс на " + quote.date + " · оплата в сумах · ";
    } else {
      status.textContent = tried
        ? "Курс недоступен. Цены показаны в сумах."
        : "Проверяем курс рубля… Пока цены в сумах.";
    }
  }

  function loadQuote() {
    if (pending || (validQuote(quote) && Date.now() - quote.fetchedAt < 6 * 36e5)) return;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 6500);
    pending = fetch(rubUrl, {credentials: "omit", referrerPolicy: "no-referrer", signal: abort.signal})
      .then(response => { if (!response.ok) throw Error("Rate not available"); return response.json(); })
      .then(data => {
        const row = Array.isArray(data) && data.find(item => item.Ccy === "RUB");
        const next = row && {rate: Number(row.Rate) / Number(row.Nominal), date: row.Date, fetchedAt: Date.now()};
        if (!validQuote(next)) throw Error("Invalid rate");
        quote = next;
        save(quoteKey, JSON.stringify(next));
      })
      .catch(() => {})
      .finally(() => { clearTimeout(timeout); tried = true; pending = null; render(); });
  }

  function setCurrency(value) {
    if (value !== "RUB" && value !== "UZS") return;
    currency = value;
    save(currencyKey, value);
    if (currency === "RUB") { tried = false; loadQuote(); }
    render();
  }

  function detectDevice() {
    const tg = window.Telegram?.WebApp;
    const platform = String(tg?.platform || "").toLowerCase();
    const ua = navigator.userAgent || "";
    const os = navigator.userAgentData?.platform || "";
    const ipad = /iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let name = "Не удалось определить";
    if (ipad) name = "iPad";
    else if (/iPhone/i.test(ua)) name = "iPhone";
    else if (/iPod/i.test(ua)) name = "iPod touch";
    else if (platform === "ios" || os === "iOS") name = "Устройство iOS";
    else if (/Android/.test(ua) || os === "Android" || /^android(?:[_-]|$)/.test(platform)) name = "Android";
    else if (/Windows/.test(ua) || os === "Windows") name = "Windows";
    else if (/CrOS/.test(ua) || os === "Chrome OS") name = "Chromebook";
    else if (/Macintosh|Mac OS X/.test(ua) || os === "macOS" || platform === "macos") name = "Mac";
    else if (/Linux/.test(ua) || os === "Linux") name = "Linux";
    else if (platform === "tdesktop") name = "Компьютер";
    const app = platform && platform !== "unknown"
      ? (/^web/.test(platform) ? "Telegram Web" : "Приложение Telegram")
      : "Веб-браузер";
    return {name, app};
  }

  function updateDevice() {
    const device = detectDevice();
    document.querySelectorAll("[data-current-device]").forEach(node => { node.textContent = device.name; });
    document.querySelectorAll("[data-device-app]").forEach(node => { node.textContent = device.app; });
  }

  window.StarsDisplay = {formatPrice, updateDevice};
  buttons.forEach(button => button.addEventListener("click", () => setCurrency(button.dataset.shopCurrency)));
  if (currency === "RUB") loadQuote();
  render();
  updateDevice();
})();
