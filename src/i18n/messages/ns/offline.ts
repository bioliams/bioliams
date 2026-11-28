const en = {
  title: "Offline.",
  savedCopy: "This page is a saved copy from {when} — it may be out of date.",
  notSaved: "This page wasn’t saved on this device, so it can’t be shown.",
  whatWorks:
    "Saved pages still open, and what you record — stock use, new items, edits, movements, results, biobank requests — is kept here and sent when you’re back. Admin settings need a connection.",
  waitingCount: { one: "{count} change waiting", other: "{count} changes waiting" },
  sendingAll: {
    one: "Sending {count} change made offline…",
    other: "Sending {count} changes made offline…",
  },
  retry: "Send now",
  discard: "Don’t send: {what}",
  syncedAll: {
    one: "{count} change made offline has been sent",
    other: "{count} changes made offline have been sent",
  },
  rejectedItem: "Not accepted: {what} (made offline {when})",
  savedHere: "Saved on this device: {what}",
  queuedHelp: "No connection — it’ll be sent automatically when you’re back online. Stay signed in on this device until then.",
  unavailable: "No connection, and this can’t be saved for later here.",
  labels: {
    use: "Use {what}",
    register: "Register {what}",
    edit: "Edit {what}",
    results: "Results for {what}",
    request: "Biobank request: {what}",
    biobank: "Biobank: {what}",
  },
};

const fa: typeof en = {
  title: "آفلاین هستید.",
  savedCopy: "این صفحه نسخهٔ ذخیره‌شده از {when} است — ممکن است به‌روز نباشد.",
  notSaved: "این صفحه روی این دستگاه ذخیره نشده، پس قابل نمایش نیست.",
  whatWorks:
    "صفحه‌های ذخیره‌شده باز می‌شوند و آنچه ثبت می‌کنید — مصرف موجودی، مورد جدید، ویرایش، جابه‌جایی، نتایج، درخواست بیوبانک — همین‌جا نگه داشته و پس از اتصال ارسال می‌شود. تنظیمات مدیریتی به اتصال نیاز دارند.",
  waitingCount: { one: "{count} تغییر در انتظار", other: "{count} تغییر در انتظار" },
  sendingAll: {
    one: "در حال ارسال {count} تغییرِ انجام‌شده در حالت آفلاین…",
    other: "در حال ارسال {count} تغییرِ انجام‌شده در حالت آفلاین…",
  },
  retry: "ارسال اکنون",
  discard: "ارسال نشود: {what}",
  syncedAll: {
    one: "{count} تغییرِ آفلاین ارسال شد",
    other: "{count} تغییرِ آفلاین ارسال شد",
  },
  rejectedItem: "پذیرفته نشد: {what} (انجام‌شده در حالت آفلاین، {when})",
  savedHere: "روی این دستگاه ذخیره شد: {what}",
  queuedHelp: "اتصال برقرار نیست — پس از اتصال دوباره، خودکار ارسال می‌شود. تا آن زمان از این دستگاه خارج نشوید.",
  unavailable: "اتصال برقرار نیست و این مورد اینجا برای بعد ذخیره نمی‌شود.",
  labels: {
    use: "مصرف {what}",
    register: "ثبت {what}",
    edit: "ویرایش {what}",
    results: "نتایج {what}",
    request: "درخواست بیوبانک: {what}",
    biobank: "بیوبانک: {what}",
  },
};

const messages = { en, fa };
export default messages;
