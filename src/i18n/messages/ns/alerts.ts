const en = {
  kinds: {
    expired: "Expired",
    expiring: "Expiring soon",
    out_of_stock: "Out of stock",
    low_stock: "Low stock",
    request_approval: "Needs approval",
    request_new: "New request",
    request_update: "Your request",
  },
  request: {
    approval: "New biobank request to approve: {title}",
    new: "Approved biobank request to prepare: {title}",
    update: "Your biobank request {title} is now: {status}",
  },
  outOfStock: "{name} is out of stock",
  outOfStockZero:
    "{name} is out of stock — {quantity} {unit} left, at or below its zero point of {zero} {unit}",
  lowStock: "{name} is running low — {quantity} {unit} left (minimum {min} {unit})",
  expired: "{name} expired on {date}",
  expiresToday: "{name} expires today ({date})",
  expiresIn: { one: "{name} expires in {count} day ({date})", other: "{name} expires in {count} days ({date})" },
  resolvedLine: "{kind}: {name}",
  badgeExpiresToday: "Expires today",
  badgeExpiresIn: "Expires in {count}d",
  ok: "OK",
  notStocked: "Not stocked",
  notStockedTitle: "No stock has been recorded for this item",
  bell: {
    title: "Notifications",
    label: "Notifications",
    labelUnread: "Notifications, {count} unread",
    markAllRead: "Mark all read",
    empty: "Nothing new — no stock alarms or requests waiting on you.",
    openCenter: "Open notification center",
  },
  page: {
    title: "Notifications",
    description:
      "Biobank requests waiting on you, news on your own requests, and alarms for stock that has expired, expires within {days} days, has fallen to its low level, or reached its zero point. Alarms clear themselves once the item is restocked, re-dated or discarded; request notices once the request moves on.",
    active: "Active",
    resolved: "Resolved",
    count: "{count} × {kind}",
    raised: "raised {when}",
    resolvedAt: "resolved {when}",
    noneResolved: "No resolved alarms yet.",
    allClear: "All clear — nothing expired, expiring or out of stock.",
    allClearHint: "Nothing has expired, run low, or is waiting on you.",
  },
};

const fa: typeof en = {
  kinds: {
    expired: "منقضی شده",
    expiring: "نزدیک به انقضا",
    out_of_stock: "تمام شده",
    low_stock: "موجودی کم",
    request_approval: "نیازمند تأیید",
    request_new: "درخواست جدید",
    request_update: "درخواست شما",
  },
  request: {
    approval: "درخواست جدید بیوبانک برای تأیید: {title}",
    new: "درخواست تأییدشدهٔ بیوبانک برای آماده‌سازی: {title}",
    update: "وضعیت درخواست بیوبانک شما «{title}»: {status}",
  },
  outOfStock: "موجودی {name} تمام شده است",
  outOfStockZero:
    "موجودی {name} تمام شده است — {quantity} {unit} باقی مانده که به نقطهٔ صفر ({zero} {unit}) رسیده یا کمتر است",
  lowStock: "موجودی {name} رو به اتمام است — {quantity} {unit} باقی مانده (حداقل {min} {unit})",
  expired: "تاریخ انقضای {name} در {date} گذشته است",
  expiresToday: "{name} امروز ({date}) منقضی می‌شود",
  expiresIn: { one: "{name} تا {count} روز دیگر ({date}) منقضی می‌شود", other: "{name} تا {count} روز دیگر ({date}) منقضی می‌شود" },
  resolvedLine: "{kind}: {name}",
  badgeExpiresToday: "انقضا: امروز",
  badgeExpiresIn: "انقضا تا {count} روز",
  ok: "عادی",
  notStocked: "ثبت نشده",
  notStockedTitle: "هنوز موجودی‌ای برای این مورد ثبت نشده",
  bell: {
    title: "اعلان‌ها",
    label: "اعلان‌ها",
    labelUnread: "اعلان‌ها، {count} خوانده‌نشده",
    markAllRead: "خواندن همه",
    empty: "مورد تازه‌ای نیست — هشدار موجودی یا درخواستی منتظر شما نیست.",
    openCenter: "باز کردن مرکز اعلان‌ها",
  },
  page: {
    title: "اعلان‌ها",
    description:
      "درخواست‌های بیوبانک که منتظر شما هستند، خبرهای درخواست‌های خودتان، و هشدار برای موجودی‌هایی که منقضی شده‌اند، تا {days} روز دیگر منقضی می‌شوند، به حد هشدار رسیده‌اند یا به نقطهٔ صفر رسیده‌اند. هشدارها پس از تأمین دوباره، تغییر تاریخ یا دور ریختن، و اعلان درخواست‌ها پس از پیشرفت درخواست، خودبه‌خود برطرف می‌شوند.",
    active: "فعال",
    resolved: "برطرف‌شده",
    count: "{count} × {kind}",
    raised: "ایجاد: {when}",
    resolvedAt: "برطرف: {when}",
    noneResolved: "هنوز هشدار برطرف‌شده‌ای وجود ندارد.",
    allClear: "همه‌چیز مرتب است — هیچ موردی منقضی، نزدیک به انقضا یا تمام‌شده نیست.",
    allClearHint: "هیچ چیزی منقضی نشده، کم نیامده یا منتظر شما نیست.",
  },
};

const messages = { en, fa };
export default messages;
