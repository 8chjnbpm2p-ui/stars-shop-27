(() => {
  "use strict";
  const integer = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 0});
  // Ignore and clear only obsolete local display preferences. Prices always remain UZS.
  try {
    localStorage.removeItem("stars-shop:display-currency:v1");
    localStorage.removeItem("stars-shop:rub-quote:v1");
  } catch {}

  function formatPrice(amount) {
    return Number.isFinite(amount) ? integer.format(amount) + " сум" : "—";
  }

  function render() {
    document.querySelectorAll("[data-price-uzs]").forEach(node => {
      node.textContent = (node.dataset.pricePrefix || "") + formatPrice(Number(node.dataset.priceUzs));
    });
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
  render();
  updateDevice();
})();
