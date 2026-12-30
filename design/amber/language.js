/* Store chrome localization. The backend, recipient, order IDs and payment data remain unchanged. */
(() => {
  "use strict";
  const key = "stars-shop:display-language:v1";
  const select = document.getElementById("amberLanguage");
  if (!select) return;
  const dictionary = new Map(Object.entries({
    "Получатель проверен.":"Qabul qiluvchi tekshirildi.","Получателя можно использовать для оформления заказа.":"Qabul qiluvchi tekshirildi.","Проверяем...":"Tekshirilmoqda...","Повторить проверку":"Qayta tekshirish","Заказов пока нет":"Hozircha buyurtmalar yo‘q","Новые заказы появятся здесь.":"Yangi buyurtmalar shu yerda ko‘rinadi.","Игры":"O‘yinlar","‹ Профиль":"‹ Profil","Об играх":"O‘yinlar haqida","О Stars VPN":"Stars VPN haqida","Открой портал или построй свой мир":"Portalni oching yoki o‘z dunyongizni quring","Фэнтези":"Fantastika","Песочница":"Erkin olam","Выбери игру и нажми «Играть». Обе игры открываются прямо в магазине.":"O‘yinni tanlang va «O‘ynash» tugmasini bosing. Ikkala o‘yin ham do‘konda ochiladi.","Понятно":"Tushunarli","Настройки подключения":"Ulanish sozlamalari","Выбери локацию для Stars VPN":"Stars VPN uchun manzilni tanlang","Устройство":"Qurilma","Загрузка":"Yuklash","Отдача":"Uzatish","Перевод на карту":"Kartaga o‘tkazma","Реквизиты для оплаты":"To‘lov rekvizitlari","Номер карты":"Karta raqami","Скопировать номер карты":"Karta raqamini nusxalash","Все реквизиты и условия":"Barcha rekvizitlar va shartlar","Скопировано":"Nusxalandi","Не удалось скопировать. Выдели текст вручную.":"Nusxalab bo‘lmadi. Matnni qo‘lda belgilang.","Не отправляй деньги повторно. После перевода нажми «Я оплатил» и дождись проверки.":"Pulni qayta yubormang. O‘tkazmadan so‘ng «To‘ladim» tugmasini bosing va tekshiruvni kuting.","Магазин":"Do‘kon","Stars, Premium и подарки для Telegram.":"Telegram uchun Stars, Premium va sovg‘alar.",
    "Звёзды":"Yulduzlar","Подарки":"Sovg‘alar","Больше возможностей в Telegram.":"Telegramda ko‘proq imkoniyat.",
    "Порадуй близких в Telegram.":"Telegramda yaqinlaringizni xursand qiling.","Купить":"Sotib olish",
    "3 месяца":"3 oy","6 месяцев":"6 oy","12 месяцев":"12 oy",
    "Заказы":"Buyurtmalar","Корзина":"Savat","История заказов":"Buyurtmalar tarixi","Все категории":"Barcha bo‘limlar","← Все категории":"← Barcha bo‘limlar","Поддержка":"Yordam","Профиль":"Profil","Игра":"O‘yin","Наши игры":"O‘yinlarimiz",
    "Настройки":"Sozlamalar","Язык":"Til","Гостевой аккаунт":"Mehmon",
    "Пользователь Telegram":"Telegram foydalanuvchisi","Username не указан":"Foydalanuvchi nomi kiritilmagan",
    "← В профиль":"← Profilga","← Назад в профиль":"← Profilga qaytish",
    "Выбирай приключение и отправляйся в свой мир.":"Sarguzashtni tanlang va o‘z dunyongizga yo‘l oling.",
    "Играть ›":"O‘ynash ›","Приключение Lo":"Lo sarguzashti",
    "Ответы на вопросы о покупках и заказах":"Xaridlar va buyurtmalar haqidagi savollarga javoblar",
    "Частые вопросы":"Ko‘p so‘raladigan savollar","Как купить звёзды?":"Yulduzlarni qanday sotib olish mumkin?",
    "Открой вкладку «Звёзды», выбери пакет и укажи получателя. Проверь имя пользователя и сумму перед оформлением заказа.":"«Yulduzlar» bo‘limini oching, paketni tanlang va qabul qiluvchini kiriting. Buyurtma berishdan oldin nom va summani tekshiring.",
    "Можно отправить подарок другу?":"Do‘stga sovg‘a yuborish mumkinmi?",
    "Да. Выбери подарок на витрине, укажи Telegram получателя и открой заявку.":"Ha. Sovg‘ani tanlang, qabul qiluvchining Telegram nomini kiriting va ariza oching.",
    "Где посмотреть заказ?":"Buyurtmani qayerdan ko‘rish mumkin?",
    "Открой «Заказы» в нижнем меню. Там будут активные заказы и история покупок.":"Pastki menyudagi «Buyurtmalar» bo‘limini oching. Faol buyurtmalar va xaridlar tarixi shu yerda.",
    "Как происходит оплата?":"To‘lov qanday amalga oshiriladi?",
    "Следуй указаниям в оформленном заказе. Нажимай «Я оплатил» только после фактического перевода. Статус можно проверить в заказах.":"Buyurtmadagi ko‘rsatmalarga amal qiling. Pulni yuborganingizdan keyingina «To‘ladim» tugmasini bosing. Holatni buyurtmalarda tekshiring.",
    "Если вопрос остался, напиши нам в Telegram. По заказу укажи его номер.":"Savolingiz qolsa, Telegramda yozing. Buyurtma bo‘yicha uning raqamini ko‘rsating.",
    "Открыть чат поддержки":"Yordam chatini ochish",
    "Оформление заказа":"Buyurtma berish","Себе":"O‘zimga","Другу":"Do‘stimga","Итого":"Jami",
    "Этот аккаунт":"Shu akkaunt","Telegram username получателя":"Qabul qiluvchining Telegram nomi",
    "1. Открой Telegram.":"1. Telegramni oching.","2. Перейди в профиль получателя.":"2. Qabul qiluvchining profiliga o‘ting.",
    "3. Скопируй имя пользователя и вставь сюда.":"3. Foydalanuvchi nomini nusxalab, shu yerga qo‘ying.",
    "Проверим, можно ли подарить подписку этому аккаунту.":"Ushbu akkauntga obuna sovg‘a qilish mumkinligini tekshiramiz.",
    "Получатель":"Qabul qiluvchi","Проверить username":"Nomni tekshirish","Перейти к оплате":"To‘lovga o‘tish",
    "Оплата в сумах. Сумма проверяется при оформлении.":"To‘lov so‘mda. Buyurtma berishda summa tekshiriladi.",
    "← К заказам":"← Buyurtmalarga","ШАГ 2 · ОПЛАТА":"2-QADAM · TO‘LOV","Оплата заказа":"Buyurtma to‘lovi",
    "Переведи точную сумму по указанным реквизитам. После перевода нажми «Я оплатил». Заказ будет передан администратору для проверки.":"Ko‘rsatilgan rekvizitlarga aniq summani yuboring. Pulni o‘tkazgandan so‘ng «To‘ladim» tugmasini bosing. Administrator buyurtmani tekshiradi.",
    "Уточнить реквизиты в поддержке ↗":"Rekvizitlarni yordam xizmatidan aniqlash ↗","Скопировать реквизиты":"Rekvizitlarni nusxalash",
    "Я оплатил":"To‘ladim","Я уже оплатил":"Allaqachon to‘ladim","Отправлено":"Yuborildi","Отправляем...":"Yuborilmoqda...",
    "← В магазин":"← Do‘konga","Обновить":"Yangilash","Статистика покупок":"Xaridlar statistikasi","Куплено Stars":"Xarid qilingan Stars","Потрачено":"Sarflangan",
    "Успешных покупок":"Muvaffaqiyatli xaridlar","Активные":"Faol","История покупок":"Xaridlar tarixi",
    "Сводка появится после загрузки заказов.":"Buyurtmalar yuklangach, ma’lumotlar ko‘rinadi.",
    "Сводка недоступна.":"Ma’lumot mavjud emas.","По загруженным завершённым заказам.":"Yuklangan yakuniy buyurtmalar bo‘yicha.",
    "Сводка неполная: часть данных недоступна.":"Ma’lumot to‘liq emas: ayrim ma’lumotlar mavjud emas.",
    "Покупок пока нет":"Hozircha xaridlar yo‘q","Нет активных заказов":"Faol buyurtmalar yo‘q",
    "Завершённые покупки появятся здесь.":"Yakunlangan xaridlar shu yerda ko‘rinadi.",
    "Новые заказы и их статусы будут видны здесь.":"Yangi buyurtmalar va ularning holati shu yerda ko‘rinadi.",
    "В загруженной части заказов для этого раздела нет.":"Yuklangan ma’lumotda bu bo‘lim uchun buyurtma yo‘q.",
    "Загружаем заказы…":"Buyurtmalar yuklanmoqda…",
    "Чтобы увидеть заказы, открой мини-магазин кнопкой под сообщением бота в Telegram.":"Buyurtmalarni ko‘rish uchun Telegram botidagi xabar ostidagi tugma orqali mini-do‘konni oching.",
    "Открой мини-магазин заново из Telegram.":"Mini-do‘konni Telegramdan qayta oching.",
    "Не удалось загрузить заказы. Нажми «Обновить».":"Buyurtmalar yuklanmadi. «Yangilash» tugmasini bosing.",
    "Ожидает оплаты":"To‘lov kutilmoqda","Оплата на проверке":"To‘lov tekshirilmoqda","Обрабатывается":"Bajarilmoqda",
    "Требуется проверка":"Tekshiruv kerak","Выполнен":"Bajarildi","Отменён":"Bekor qilindi","Ошибка":"Xato",
    "Оплата":"To‘lov","Проверка":"Tekshiruv","Готово":"Tayyor","Вернуться к оплате":"To‘lovga qaytish",
    "Загружаю витрину…":"Do‘kon yuklanmoqda…","Запросить другой подарок":"Boshqa sovg‘a so‘rash",
    "Кому отправить подарок?":"Sovg‘a kimga yuboriladi?","Какой подарок ищешь?":"Qaysi sovg‘ani qidiryapsiz?",
    "Пожелания":"Istaklar","необязательно":"ixtiyoriy","Получатель в Telegram":"Telegramdagi qabul qiluvchi",
    "Открыть заявку в Telegram":"Telegramda ariza ochish","Готовый текст заявки":"Tayyor ariza matni",
    "Скопировать заявку":"Arizani nusxalash","Заявка заполнится сама. Если Telegram откроет пустой чат, вставь готовый текст.":"Ariza avtomatik to‘ldiriladi. Telegram chatni bo‘sh ochsa, tayyor matnni joylashtiring.",
    "Коллекция или название подарка":"To‘plam yoki sovg‘a nomi","Модель, фон, узор или номер":"Model, fon, naqsh yoki raqam",
    "● НЕ ПОДКЛЮЧЕНО":"● ULANMAGAN","Не подключено":"Ulanmagan","Сервер готовится к запуску.":"Server ishga tushirishga tayyorlanmoqda.",
    "Выбранная локация":"Tanlangan joylashuv","↓ Загрузка":"↓ Yuklab olish","↑ Отдача":"↑ Uzatish","Протокол":"Protokol",
    "Текущее устройство":"Joriy qurilma","Где открыт Stars VPN":"Stars VPN ochilgan qurilma","Определяем…":"Aniqlanmoqda…",
    "Серверы":"Serverlar","Планируемые локации. Доступных серверов пока нет.":"Rejalashtirilgan joylashuvlar. Hozircha mavjud serverlar yo‘q.",
    "🇺🇿 Узбекистан":"🇺🇿 O‘zbekiston","🇳🇱 Нидерланды":"🇳🇱 Niderlandiya","🇩🇪 Германия":"🇩🇪 Germaniya","🇵🇱 Польша":"🇵🇱 Polsha",
    "🇺🇿 Узбекистан · локальный тест":"🇺🇿 O‘zbekiston · mahalliy sinov","🇳🇱 Нидерланды · планируется":"🇳🇱 Niderlandiya · rejalashtirilmoqda",
    "🇩🇪 Германия · планируется":"🇩🇪 Germaniya · rejalashtirilmoqda","🇵🇱 Польша · планируется":"🇵🇱 Polsha · rejalashtirilmoqda",
    "✦ Подписка":"✦ Obuna","Подписка":"Obuna","Продажи ещё не открыты. Цены не утверждены.":"Savdo hali boshlanmagan. Narxlar tasdiqlanmagan.",
    "7 дней · скоро":"7 kun · tez orada","30 дней · скоро":"30 kun · tez orada","90 дней · скоро":"90 kun · tez orada","365 дней · скоро":"365 kun · tez orada",
    "Мой VPN":"Mening VPN’im","Подписка не активирована":"Obuna faollashtirilmagan","Как подключиться":"Qanday ulanish mumkin",
    "После запуска сервера потребуется конфигурация и приложение WireGuard. Telegram не включает системный VPN напрямую.":"Server ishga tushgach, konfiguratsiya va WireGuard ilovasi kerak bo‘ladi. Telegram tizim VPN’ini bevosita yoqmaydi.",
    "Поддержка ›":"Yordam ›","Главная":"Asosiy","Предварительная версия · VPN ещё не запущен":"Dastlabki versiya · VPN hali ishga tushmagan",
    "Подключение станет доступно после настройки сервера и WireGuard.":"Server va WireGuard sozlangach, ulanish mavjud bo‘ladi.",
    "Не удалось определить":"Aniqlanmagan","Устройство iOS":"iOS qurilmasi","Компьютер":"Kompyuter","Веб-браузер":"Veb-brauzer","Приложение Telegram":"Telegram ilovasi",
    "Закрыть":"Yopish","Категории магазина":"Do‘kon bo‘limlari","Разделы магазина":"Do‘kon bo‘limlari","Информация о подключении":"Ulanish haqida",
    "Разделы VPN":"VPN bo‘limlari","Раздел заказов":"Buyurtmalar bo‘limi","Сводка покупок":"Xaridlar ma’lumoti","Этапы заказа":"Buyurtma bosqichlari",
    "Открыть меню разделов":"Menyuni ochish","Играть":"O‘ynash","Играть в Block World":"Block World o‘ynash"
  }));
  for (const [original, localized] of Object.entries({"Цены предварительные. Заказы и оплата временно недоступны.":"Narxlar dastlabki. Buyurtmalar va to‘lov vaqtincha mavjud emas.","Цены предварительные":"Dastlabki narxlar","Цена уточняется":"Narx aniqlanmoqda","Предварительная цена в сумах":"So‘mdagi dastlabki narx","Пока недоступно":"Hozircha mavjud emas","Недоступно":"Mavjud emas","Stars, Premium и подарки":"Stars, Premium va sovg‘alar","Stars, Premium":"Stars, Premium","и подарки":"va sovg‘alar","UC, Prime и Royale Pass":"UC, Prime va Royale Pass","UC, Prime":"UC, Prime","и Royale Pass":"va Royale Pass","Алмазы и пропуски":"Olmoslar va passlar","Алмазы":"Olmoslar","и пропуски":"va passlar","Кристаллы и благословение":"Kristallar va baraka","Кристаллы":"Kristallar","и благословение":"va baraka","Подарочные карты":"Sovg‘a kartalari","Игровая валюта PUBG Mobile.":"PUBG Mobile o‘yin valyutasi.","Подписки Prime и Prime Plus.":"Prime va Prime Plus obunalari.","Наборы":"To‘plamlar","Наборы и паки":"To‘plamlar","Игровые наборы и специальные паки.":"O‘yin to‘plamlari va maxsus paketlar.","Пропуски и награды сезона.":"Mavsum passlari va mukofotlari.","Валюта режима World of Wonder.":"World of Wonder rejimi valyutasi.","Тип товара":"Mahsulot turi","Пропуски":"Passlar","Пропуски и наборы":"Passlar va to‘plamlar","Игровая валюта Mobile Legends.":"Mobile Legends o‘yin valyutasi.","Еженедельные и ежемесячные наборы.":"Haftalik va oylik to‘plamlar.","Кристаллы Сотворения":"Yaratilish kristallari","Кристаллы Сотворения для Genshin Impact.":"Genshin Impact uchun Yaratilish kristallari.","Благословение":"Baraka","Благословение полой луны":"Oy barakasi","Благословение полой луны.":"Oy barakasi.","Карты":"Kartalar","Карты пополнения Robux.":"Robux to‘ldirish kartalari.","Продажа карт станет доступна после подтверждения авторизации продавца.":"Kartalar savdosi sotuvchi vakolati tasdiqlangach ochiladi.","Звёзды для подарков, подписок и покупок в Telegram.":"Telegramda sovg‘alar, obunalar va xaridlar uchun yulduzlar.","Оплата готовится":"To‘lov tayyorlanmoqda","Режим":"Rejim","Светлый":"Yorug‘","Тёмный":"Qorong‘i","Проверяем получателя…":"Qabul qiluvchi tekshirilmoqda…","Проверка занимает чуть больше времени. Подождите…":"Tekshiruv biroz ko‘proq vaqt olmoqda. Kutib turing…","Выбери локацию для VPN":"VPN uchun joylashuvni tanlang","Подборки":"To‘plamlar","Баланс":"Balans","Корзина":"Savat","В корзину":"Savatga","Увеличить":"Ko‘paytirish","Уменьшить":"Kamaytirish","Всего":"Jami","ДЕМО · без реальных платежей":"DEMO · haqiqiy to‘lovlarsiz","Только проверка интерфейса. Все суммы и заказы тестовые. Не переводите деньги.":"Faqat interfeys sinovi. Barcha summalar va buyurtmalar sinov uchun. Pul yubormang.","Демо-каталог · цены предварительные":"Demo-katalog · dastlabki narxlar","Корзина пока пуста":"Savat hozircha bo‘sh","Оформить тестовый заказ":"Sinov buyurtmasini rasmiylashtirish","Тестовое пополнение":"Sinov to‘ldirishi","Тестовый заказ":"Sinov buyurtmasi","Тестовый":"Sinov","Здесь будут все тестовые заказы из всех игр":"Barcha o‘yinlarning sinov buyurtmalari shu yerda ko‘rinadi","Демо-баланс":"Demo-balans","Забронируйте тестовую сумму. В демо нет номера карты и возможности перевода денег.":"Sinov summasini band qiling. Demo rejimida karta raqami va pul o‘tkazish imkoniyati yo‘q.","Сумма, например 50 000":"Summa, masalan 50 000","Забронировать тестовую сумму":"Sinov summasini band qilish","Имитировать подтверждение":"Tasdiqlashni sinash","Отменить бронь":"Bandni bekor qilish","История операций":"Operatsiyalar tarixi","Операций пока нет":"Hozircha operatsiyalar yo‘q","Светлая / тёмная тема":"Yorug‘ / qorong‘i mavzu","Тестовая покупка":"Sinov xaridi","Недостаточно тестового баланса. Пополните демо-баланс.":"Sinov balansi yetarli emas. Demo-balansni to‘ldiring.","Введите целое число от 1 000 сум или завершите текущую бронь.":"1 000 so‘mdan boshlab butun son kiriting yoki joriy bandni yakunlang.","Это тест интерфейса. Здесь не принимаются деньги и не выдаются цифровые товары.":"Bu interfeys sinovi. Bu yerda pul qabul qilinmaydi va raqamli mahsulotlar berilmaydi."})) dictionary.set(original, localized);
  for(const [original,localized] of Object.entries({"Отправить тестовую заявку":"Sinov arizasini yuborish","Ожидает подтверждения администратора":"Administrator tasdig‘i kutilmoqda","Баланс ещё не начислен.":"Balans hali to‘ldirilmagan.","Демо-админка":"Demo boshqaruv paneli","Только демонстрация роли администратора. Не используется в реальном магазине.":"Faqat administrator roli sinovi. Haqiqiy do‘konda ishlatilmaydi.","Заявки на пополнение":"To‘ldirish arizalari","Ожидает проверки":"Tekshiruv kutilmoqda","Сверьте тестовую сумму. Реальных банковских данных нет.":"Sinov summasini tekshiring. Haqiqiy bank ma’lumotlari yo‘q.","Подтверждённая тестовая сумма":"Tasdiqlangan sinov summasi","Подтвердить вручную":"Qo‘lda tasdiqlash","Отклонить заявку":"Arizani rad etish","Нет ожидающих заявок":"Kutilayotgan arizalar yo‘q","Демо-баланс покупателя":"Xaridorning demo-balansi","Сумма не совпадает или бронь истекла.":"Summa mos kelmadi yoki band muddati tugadi.","ДЕМО: не отправляйте деньги.":"DEMO: pul yubormang.","Тестовая заявка отклонена":"Sinov arizasi rad etildi","Тёмная тема":"Qorong‘i mavzu","Светлая тема":"Yorug‘ mavzu"})) dictionary.set(original,localized);
  for (const [original,localized] of Object.entries({"Кошелёк":"Hamyon","Баланс магазина":"Do‘kon balansi","Пополнение готовится":"To‘ldirish tayyorlanmoqda","Пополнение пока недоступно. Не переводите деньги до подключения оплаты.":"Hozircha to‘ldirish mavjud emas. To‘lov ulanmaguncha pul yubormang.","Пополнить баланс":"Balansni to‘ldirish","⚠ Сумма должна точно совпадать":"⚠ Summa aniq mos kelishi kerak","ТЕСТОВЫЙ ЭКРАН":"SINOV EKRANI","Реквизиты не подключены":"To‘lov rekvizitlari ulanmagan","Не переводите деньги":"Pul yubormang","Как пополнить баланс":"Balansni qanday to‘ldirish mumkin","Забронируйте тестовую сумму.":"Sinov summasini band qiling.","Отправьте тестовую заявку.":"Sinov arizasini yuboring.","Дождитесь ручного подтверждения администратора.":"Administratorning qo‘lda tasdiqlashini kuting."})) dictionary.set(original,localized);
  for(const [original,localized] of Object.entries({"Тестовый получатель":"Sinov qabul qiluvchisi","Заказы на выдачу":"Yetkazish uchun buyurtmalar","Подтвердить тестовую выдачу":"Sinov yetkazishni tasdiqlash","Отклонить и вернуть баланс":"Rad etish va balansni qaytarish","Нет заказов на выдачу":"Yetkazish uchun buyurtma yo‘q","Тестовая выдача завершена":"Sinov yetkazish tugallandi","Отклонён · тестовый возврат":"Rad etildi · sinov qaytarmasi","Тестовый возврат":"Sinov qaytarmasi","Итого (демо)":"Jami (demo)"})) dictionary.set(original,localized);
  let lang = "ru";
  try { if (localStorage.getItem(key) === "uz") lang = "uz"; } catch {}
  const records = new WeakMap(), attrs = new WeakMap();
  function translate(raw) {
    const trimmed = raw.trim().replace(/\s+/g," ");
    const exact = dictionary.get(trimmed);
    if (exact !== undefined) return raw.replace(raw.trim(),exact);
    if (/^[+−-]?[\d\s]+ сум$/.test(trimmed)) return raw.replace(/ сум\s*$/," so‘m");
    if (/^[\d\s]+ (алмаз|алмаза|алмазов)$/.test(trimmed)) return trimmed.replace(/ (алмаз|алмаза|алмазов)$/," olmos");
    if (/ мес\.$/.test(trimmed)) return trimmed.replace(/ мес\.$/," oy");
    if (/\d+ шт\.$/.test(trimmed)) return trimmed.replace(" шт."," dona");
    if (/^[\d\s]+ кристалл(?:а|ов)?$/.test(trimmed)) return trimmed.replace(/ кристалл(?:а|ов)?$/," kristall");
    if (/^Telegram Premium на \d+ мес\.$/.test(trimmed)) return trimmed.replace("Telegram Premium на ","Telegram Premium ").replace(" мес."," oy");
    if (/^[≈\d][\d\s≈]* сум$/.test(trimmed)) return raw.replace(/ сум\s*$/," so‘m");
    if (/^Сумма: /.test(trimmed)) return raw.replace("Сумма: ","Summa: ").replace(/ сум$/," so‘m");
    if (/^Дата: /.test(trimmed)) return raw.replace("Дата: ","Sana: ");
    if (/^Получатель: @?[\w]+$/.test(trimmed)) return raw.replace("Получатель: ","Qabul qiluvchi: ");
    return raw;
  }
  const blocked = "script,style,svg,textarea,[contenteditable],#paymentDetails,#marketDraftText,.winter-profile-art";
  function updateText(n) {
    const parent = n.parentElement;
    if (!parent || parent.closest(blocked)) return;
    const old = records.get(n);
    const original = old && n.data === old.translated ? old.original : n.data;
    // Do not translate an actual Telegram identity even if it equals a menu label.
    if (parent.closest("#userDisplayName") && !["Гостевой аккаунт","Пользователь Telegram"].includes(original.trim())) return;
    const next = lang === "uz" ? translate(original) : original;
    if (n.data !== next) n.data = next;
    if (next !== original) records.set(n,{original,translated:next}); else records.delete(n);
  }
  function updateAttributes(el) {
    if (!el || el.closest(blocked)) return;
    const state = attrs.get(el) || {};
    for (const name of ["placeholder","aria-label","title"]) {
      const value = el.getAttribute(name); if (value === null) continue;
      const old = state[name]; const original = old && value === old.translated ? old.original : value;
      const next = lang === "uz" ? translate(original) : original;
      if (value !== next) el.setAttribute(name,next);
      if (next !== original) state[name]={original,translated:next}; else delete state[name];
    }
    attrs.set(el,state);
  }
  function scan(root) {
    if (root.nodeType === Node.TEXT_NODE) {updateText(root);return;}
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    if (root.closest(blocked)) return;
    updateAttributes(root);
    root.querySelectorAll("[placeholder],[aria-label],[title]").forEach(updateAttributes);
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) updateText(walker.currentNode);
  }
  function setLanguage(value) {
    lang = value === "uz" ? "uz" : "ru";
    select.value = lang;
    document.documentElement.lang = lang;
    try { localStorage.setItem(key,lang); } catch {}
    scan(document.body);
  }
  select.addEventListener("change",() => setLanguage(select.value));
  const observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === "characterData") updateText(r.target);
      else if (r.type === 'attributes') updateAttributes(r.target);
      else for (const n of r.addedNodes) scan(n);
    }
  });
  setLanguage(lang);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label','title']});
})();

// Keep the game card in sync with the Mini App language. Load no 3D code here.
if (document.getElementById('gameLibrary')) {
  const nightCard = document.createElement('script');
  nightCard.src = new URL('../../game/night-run/entry.js?v=47', document.currentScript.src).href;
  document.body.appendChild(nightCard);
}
