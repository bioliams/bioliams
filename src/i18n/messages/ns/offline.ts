const en = {
  title: "Offline.",
  savedCopy: "This page is a saved copy from {when} — it may be out of date.",
  notSaved: "This page wasn’t saved on this device, so it can’t be shown.",
  whatWorks:
    "Pages you’ve opened still open. Stock use is saved here and recorded when you’re back; other changes need a connection.",
  waiting: { one: "{count} stock use is waiting to be sent.", other: "{count} stock uses are waiting to be sent." },
  sending: { one: "Sending {count} stock use recorded offline…", other: "Sending {count} stock uses recorded offline…" },
  retry: "Send now",
  synced: { one: "{count} stock use recorded offline has been sent", other: "{count} stock uses recorded offline have been sent" },
  rejected: "Stock use recorded offline at {when} wasn’t accepted",
  queued: { one: "{count} item saved on this device — no connection", other: "{count} items saved on this device — no connection" },
  queuedHelp: "It’ll be recorded automatically when you’re back online. Keep this device signed in until then.",
};

const fa: typeof en = {
  title: "آفلاین هستید.",
  savedCopy: "این صفحه نسخهٔ ذخیره‌شده از {when} است — ممکن است به‌روز نباشد.",
  notSaved: "این صفحه روی این دستگاه ذخیره نشده، پس قابل نمایش نیست.",
  whatWorks:
    "صفحه‌هایی که قبلاً باز کرده‌اید باز می‌شوند. مصرف موجودی همین‌جا ذخیره و پس از اتصال ثبت می‌شود؛ سایر تغییرات به اتصال نیاز دارند.",
  waiting: { one: "{count} مصرف موجودی منتظر ارسال است.", other: "{count} مصرف موجودی منتظر ارسال است." },
  sending: { one: "در حال ارسال {count} مصرف موجودیِ ثبت‌شده در حالت آفلاین…", other: "در حال ارسال {count} مصرف موجودیِ ثبت‌شده در حالت آفلاین…" },
  retry: "ارسال اکنون",
  synced: { one: "{count} مصرف موجودیِ آفلاین ارسال شد", other: "{count} مصرف موجودیِ آفلاین ارسال شد" },
  rejected: "مصرف موجودی ثبت‌شده در حالت آفلاین در {when} پذیرفته نشد",
  queued: { one: "{count} مورد روی این دستگاه ذخیره شد — اتصال برقرار نیست", other: "{count} مورد روی این دستگاه ذخیره شد — اتصال برقرار نیست" },
  queuedHelp: "پس از اتصال دوباره، خودکار ثبت می‌شود. تا آن زمان از این دستگاه خارج نشوید.",
};

const messages = { en, fa };
export default messages;
