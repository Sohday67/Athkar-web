"use strict";
const app = document.querySelector("#app");
const $ = (selector) => app.ownerDocument.querySelector(selector);
const host = window.AthkarHost;
// Use the actual reader bounds in a full tab, PiP window or compact card.
function sizeViewport(width = app.clientWidth, height = app.clientHeight) {
  if (height <= 0 || width <= 0) return;
  const root = app.ownerDocument.documentElement;
  root.classList.toggle("short", height < 390);
  const base = Math.sqrt(width * height);
  root.style.setProperty(
    "--reading-px",
    Math.max(16, Math.min(44, base * 0.048)) + "px",
  );
  root.style.setProperty(
    "--control-px",
    Math.max(32, Math.min(53, base * 0.063)) + "px",
  );
}
sizeViewport();
new ResizeObserver(() => sizeViewport()).observe(app);
const icons = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.7 8.7 0 1 0 20.5 14Z"/>',
  bed: '<path d="M3 18v-8m18 8v-6H3m2-4h5v4H5zm7 0h6q3 0 3 4h-9z"/>',
  sunrise:
    '<path d="M3 17h18M5 21h14M7 15a5 5 0 0 1 10 0M12 3v3M4 9l2 2m12 0 2-2"/>',
  prayer: '<path d="m3 15 9-9 9 9m-15-1v7h12v-7M12 2v2"/>',
  layers: '<path d="m3 12 9-6 9 6-9 6zm1 5 8 5 8-5"/>',
  flower:
    '<path d="M12 12C4 2 0 12 9 14c-7 7 2 12 4 3 5 8 12 0 4-4 9-5 0-13-4-5Z"/>',
  book: '<path d="M12 6v15M2 4q6-2 10 2 4-4 10-2v14q-6-2-10 2-4-4-10-2Z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  beads:
    '<circle cx="12" cy="10" r="7" stroke-dasharray="1 3"/><path d="m12 17 3 4m-3-4-2 4"/>',
  shield: '<path d="m12 2 8 4v6q0 6-8 10-8-4-8-10V6Z"/>',
  heart: '<path d="M12 20 4.1 12A5 5 0 0 1 12 6a5 5 0 0 1 7.9 6z"/>',
  settings:
    '<path d="m9 3 1-1h4l1 3 3 1 3 1 1 4-2 2-1 3-1 3-4 1-2-2-3-1-3-1-1-4 2-2 1-3z"/><circle cx="12" cy="11" r="3"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',
  pip: '<rect x="2" y="4" width="20" height="16" rx="3"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6"/>',
  back: '<path d="m9 5 7 7-7 7"/>',
  next: '<path d="m15 5-7 7 7 7"/>',
  list: '<path d="M4 6h11M4 12h11M4 18h11m4-12h1m-1 6h1m-1 6h1"/>',
  star: '<path d="m12 2 3 6.4 7 1-5 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-5 7-1Z"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',
  play: '<path fill="currentColor" d="m7 4 13 8-13 8z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  audio: '<path d="M3 9h4l5-5v16l-5-5H3zm13-2q5 5 0 10m3-13q8 8 0 16"/>',
  type: '<path d="m3 18 5-13 5 13m-8-4h6m2 4 3-8 4 8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24">' +
  (icons[k] || icons.book) +
  "</svg>";
const westernDigits = (s) =>
  String(s).replace(/[٠-٩۰-۹]/gu, (c) => String(c.charCodeAt(0) & 15));
const esc = (s) =>
  westernDigits(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = String;
const ctl = (action, k, label, cls = "round", extra = "") =>
  '<button class="' +
  cls +
  '" data-act="' +
  action +
  '" aria-label="' +
  esc(label) +
  '" title="' +
  esc(label) +
  '" ' +
  extra +
  ">" +
  icon(k) +
  "</button>";
const storagePrefix = "athkar." + new URL("./", location.href).pathname + ".";
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(storagePrefix + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, data) {
  localStorage.setItem(storagePrefix + key, JSON.stringify(data));
}
let library = [],
  lexicon = {},
  quranSounds = {},
  place = "Right",
  dashboardDark = true,
  active = false,
  loaded = false;
let state, prefs, favorites, progress;
let mic = "off",
  follower,
  words = [],
  audioToken = null,
  playing = false,
  nextManualTap = 0;
let query = "",
  returnView = "home",
  readingOrigin = "home",
  noticeTimer;
// Play mode repeats the recording of a dhikr said up to this many times, once
// per repetition. Longer counts, such as 33 or 100, are played once.
const REPEAT_PLAYS = 10;
// A saved reading place is reopened only this long after it was last left.
const RESUME_MS = 3 * 60 * 60 * 1000;
const recent = (at) => {
  const age = Date.now() - Number(at);
  // A small step back of the clock still counts as recent.
  return age > -60000 && age < RESUME_MS;
};
function restore() {
  state = read("reader", null);
  if (!recent(state?.at)) {
    state = { screen: "home", id: "Page1", index: 0, done: 0 };
    write("reader", state);
    write("recitation", null);
    forgetMistakes();
  }
  prefs = Object.assign(
    {
      theme: "auto",
      voice: "alafasy",
      speed: 1,
      size: 1,
      travelVoice: "travel.m4a",
    },
    read("prefs", {}),
  );
  if (!Object.hasOwn(reciters, prefs.voice)) {
    prefs.voice = "alafasy";
    write("prefs", prefs);
  }
  favorites = read("favorites", []);
  progress = read("progress", {});
  const stale = Object.keys(progress).filter((id) => !recent(progress[id]?.[2]));
  if (stale.length) {
    for (const id of stale) delete progress[id];
    write("progress", progress);
  }
  if (!library.some((c) => c.id === state.id)) state.id = "Page1";
  state.index = Math.max(
    0,
    Math.min(group().entries.length - 1, Number(state.index) || 0),
  );
  state.done = Math.max(
    0,
    Math.min(entry().count - 1, Number(state.done) || 0),
  );
  returnView = state.returnView || "home";
  readingOrigin = state.readingOrigin || "home";
}
function save() {
  state.returnView = returnView;
  state.readingOrigin = readingOrigin;
  state.at = Date.now();
  write("reader", state);
  if (state.screen === "reader") {
    progress[state.id] = [state.index, state.done, state.at];
    write("progress", progress);
  }
}
const group = () => library.find((c) => c.id === state.id);
const entry = () => group().entries[state.index];
const pageKey = () => state.id + "/" + state.index;
function notify(message) {
  clearTimeout(noticeTimer);
  $("#notice").textContent = message;
  $("#notice").className = "on";
  noticeTimer = setTimeout(() => ($("#notice").className = ""), 3000);
}
function appearance() {
  app.ownerDocument.documentElement.classList.toggle(
    "light",
    prefs.theme === "light" || (prefs.theme === "auto" && !dashboardDark),
  );
  app.ownerDocument.documentElement.classList.toggle("mini", place === "Floating");
  app.ownerDocument.documentElement.style.setProperty("--size", prefs.size);
}
function moveButton() {
  return ctl(
    "move",
    place === "Floating" ? "expand" : "pip",
    place === "Floating" ? "توسيع النافذة" : "صورة داخل صورة",
  );
}
function navbar(title, extra = "") {
  return (
    '<header class="nav">' +
    ctl("back", "back", "رجوع") +
    "<h1>" +
    esc(title) +
    "</h1>" +
    extra +
    moveButton() +
    "</header>"
  );
}
function home() {
  const now = new Date(),
    date = (calendar, opts) =>
      new Intl.DateTimeFormat(
        "ar-SA-u-ca-" + calendar + "-nu-latn",
        opts,
      ).format(now);
  const calendar = (calendar, part) =>
    Number(
      new Intl.DateTimeFormat("en-US-u-ca-" + calendar + "-nu-latn", {
        [part]: "numeric",
      })
        .formatToParts(now)
        .find((x) => x.type === part).value,
    );
  const lunarDay = calendar("islamic-umalqura", "day");
  const phase = lunarDay === 30 ? 0 : Math.min(lunarDay, 30 - lunarDay);
  const phaseName =
    phase === 0
      ? "No"
      : phase >= 14
        ? "Full"
        : phase >= 11
          ? "13"
          : String(phase);
  const art = (name, alt, cls = "") =>
    '<img class="' +
    cls +
    '" src="art/' +
    name +
    '.webp" alt="' +
    esc(alt) +
    '">';
  const dayTitle = art(
    "day-" + (now.getDay() + 1),
    date("gregory", { weekday: "long" }),
    "ink weekday",
  );
  const hijriMonth = calendar("islamic-umalqura", "month");
  const monthLine = (cal, asset, month, day) =>
    '<span class="monthline"><b>' +
    num(day) +
    "</b>" +
    art(asset + "-" + month, date(cal, { month: "long" }), "ink month") +
    "<small>" +
    num(calendar(cal, "year")) +
    "</small></span>";
  const tiles = library
    .slice(0, 2)
    .map(
      (c, i) =>
        '<button class="tile ' +
        (i ? "mooncard" : "sun") +
        '" data-category="' +
        c.id +
        '">' +
        icon(c.icon) +
        "<div><strong>" +
        c.title +
        "</strong><small>" +
        num(c.entries.length) +
        " ذكرًا</small></div></button>",
    )
    .join("");
  const more = library
    .slice(2)
    .map(
      (c) =>
        '<button class="pill" data-category="' +
        c.id +
        '">' +
        icon(c.icon) +
        c.title +
        "</button>",
    )
    .join("");
  return (
    '<section class="view home"><div class="sky"></div><header class="nav">' +
    moveButton() +
    '<h1 class="wordmark">' +
    art("athkarMainLogo", "أذكار", "brand") +
    "</h1>" +
    ctl("search", "search", "البحث") +
    ctl("settings", "settings", "الإعدادات") +
    '</header><div class="scroller homescroll"><div class="datehead"><h2 class="day">' +
    dayTitle +
    "</h2>" +
    art("moon" + phaseName, "", "lunar " + (lunarDay > 15 ? "waning" : "")) +
    '</div><div class="dateband">' +
    monthLine("islamic-umalqura", "hijri", hijriMonth, lunarDay) +
    monthLine("gregory", "meladi", now.getMonth() + 1, now.getDate()) +
    '</div><div class="tiles">' +
    tiles +
    '</div><div class="pills">' +
    more +
    '<button class="pill" data-act="favorites">' +
    icon("star") +
    "المفضلة</button></div></div></section>"
  );
}
function article(item, pageWords) {
  const body = item.blocks
    .map(([kind, value]) => {
      const text = ["text", "quran"].includes(kind)
        ? value
            .split(/\s+/u)
            .map((w) => {
              // The IPA's Hafs font shapes a whole digit run into one ayah medallion.
              if (kind === "quran" && /^[٠-٩]+$/u.test(w)) return w;
              if (!AthkarFollow.key(w)) return esc(w);
              const index =
                pageWords.push({ text: w, verse: kind === "quran" }) - 1;
              return (
                '<span class="word" data-word="' +
                index +
                '">' +
                esc(w) +
                "</span>"
              );
            })
            .join(" ")
        : esc(value);
      return '<p class="' + esc(kind) + '">' + text + "</p>";
    })
    .join("");
  return (
    '<article class="scroller readscroll"><div class="readbody">' +
    body +
    "</div></article>"
  );
}
function reader() {
  return (
    '<section class="view reader">' +
    navbar(group().title, ctl("contents", "list", "فهرس الأذكار")) +
    '<div class="line"><b></b></div><div class="readstage"></div>' +
    '<footer class="readfoot"><div class="meta" dir="ltr"></div><div class="toolbar"><div class="toolgroup">' +
    ctl("prev", "back", "الذكر السابق", "tool") +
    ctl("play", "play", "تشغيل الصوت", "tool") +
    ctl("mic", "mic", "متابعة قراءتي بالميكروفون", "tool") +
    '</div><button class="counter" data-act="count"></button><div class="toolgroup">' +
    ctl("fav", "star", "المفضلة", "tool optional") +
    ctl("next", "next", "الذكر التالي", "tool") +
    "</div></div></footer></section>"
  );
}
function option(action, k, title, detail = "") {
  return (
    '<button class="option" data-act="' +
    action +
    '">' +
    icon(k) +
    "<strong>" +
    esc(title) +
    "</strong><small>" +
    esc(detail) +
    "</small></button>"
  );
}
function field(key, k, title, values) {
  const opts = values
    .map(
      ([a, b]) =>
        '<option value="' +
        esc(a) +
        '" ' +
        (String(prefs[key]) === String(a) ? "selected" : "") +
        ">" +
        esc(b) +
        "</option>",
    )
    .join("");
  return (
    '<label class="option">' +
    icon(k) +
    "<strong>" +
    title +
    '</strong><select data-pref="' +
    key +
    '" aria-label="' +
    title +
    '">' +
    opts +
    "</select></label>"
  );
}
const reciters = {
  alafasy: "الصوت الأصلي - الشيخ مشاري العفاسي",
  alnufais: "القارئ أحمد النفيس",
};
const reciterTitle = "صوت الملفات الصوتية للأذكار";
function reciterSettings() {
  const rows = Object.entries(reciters).map(
    ([id, label]) =>
      '<label class="option reciter-choice"><strong>' +
      label +
      '</strong><input type="radio" name="voice" data-pref="voice" value="' +
      id +
      '" ' +
      (id === prefs.voice ? "checked" : "") +
      '><span aria-hidden="true">' +
      icon("check") +
      "</span></label>",
  );
  return (
    '<section class="view">' +
    navbar(reciterTitle) +
    '<div class="scroller content"><div class="group" role="radiogroup" aria-label="' +
    reciterTitle +
    '">' +
    rows.join("") +
    "</div></div></section>"
  );
}
function settings() {
  return (
    '<section class="view">' +
    navbar("الإعدادات") +
    '<div class="scroller content"><div class="sectionlabel">الملفات الصوتية</div><div class="group">' +
    option(
      "reciters",
      "audio",
      reciterTitle,
      prefs.voice === "alnufais" ? "أحمد النفيس" : "مشاري العفاسي",
    ) +
    field("travelVoice", "audio", "دعاء السفر", [
      ["travel.m4a", "التسجيل الأصلي"],
      ["travel-alnufais.m4a", "أحمد النفيس"],
      ["travel-saudi.m4a", "التسجيل السعودي"],
    ]) +
    field("speed", "clock", "سرعة التشغيل", [
      [0.75, "0.75 ×"],
      [1, "1 ×"],
      [1.25, "1.25 ×"],
      [1.5, "1.5 ×"],
    ]) +
    '</div><div class="sectionlabel">المظهر</div><div class="group">' +
    field("theme", "moon", "مظهر التطبيق", [
      ["auto", "تلقائي حسب الجهاز"],
      ["light", "مظهر النهار"],
      ["dark", "مظهر الليل"],
    ]) +
    field("size", "type", "حجم خط القراءة", [
      [0.85, "صغير"],
      [1, "متوسط"],
      [1.2, "كبير"],
      [1.4, "كبير جدًا"],
    ]) +
    '</div><div class="sectionlabel">متابعة التلاوة</div><div class="group">' +
    option("about", "mic", "التعرّف على القراءة", "Tilawa v2 Full") +
    "</div></div></section>"
  );
}
function entryRows(items) {
  return items
    .map(
      ([c, i]) =>
        '<button class="option" data-entry="' +
        c.id +
        "/" +
        i +
        '">' +
        icon(c.icon) +
        "<strong>" +
        esc(c.entries[i].title) +
        "</strong><small>" +
        num(i + 1) +
        "</small></button>",
    )
    .join("");
}
const normalizeSearch = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}|ـ/gu, "")
    .replace(/[أإآٱ]/g, "ا");
function searchRows() {
  const q = normalizeSearch(query.trim());
  if (!q) return "";
  const results = [];
  for (const c of library)
    c.entries.forEach((e, i) => {
      if (
        normalizeSearch(
          e.title + " " + e.blocks.map((b) => b[1]).join(" "),
        ).includes(q)
      )
        results.push([c, i]);
    });
  return results.length
    ? entryRows(results)
    : '<p class="empty">لا توجد نتائج</p>';
}
function listView() {
  const type = state.screen,
    title = { search: "البحث", contents: "فهرس الأذكار", favorites: "المفضلة" }[
      type
    ];
  let body = "";
  if (type === "search")
    body =
      '<input class="searchinput" type="search" placeholder="ابحث في الأذكار" aria-label="ابحث في الأذكار" value="' +
      esc(query) +
      '"><div class="group" id="results">' +
      searchRows() +
      "</div>";
  else {
    const items =
      type === "contents"
        ? group().entries.map((_, i) => [group(), i])
        : favorites
            .map((s) => s.split("/"))
            .map(([id, i]) => [library.find((c) => c.id === id), Number(i)])
            .filter(([c, i]) => c?.entries[i]);
    body = items.length
      ? '<div class="group">' + entryRows(items) + "</div>"
      : '<p class="empty">احفظ ذكرًا بالضغط على النجمة في صفحة القراءة.</p>';
  }
  return (
    '<section class="view">' +
    navbar(title) +
    '<div class="scroller content">' +
    body +
    "</div></section>"
  );
}
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let finishSlide;
function slide(previous, current, direction, page = false, progress = 0) {
  if (!previous || !direction || reducedMotion.matches) {
    previous?.remove();
    return;
  }
  previous.inert = true;
  previous.setAttribute("aria-hidden", "true");
  previous.classList.add("departing");
  if (!page && direction > 0) previous.classList.add("under");
  const enter = -direction * (page || direction > 0 ? 100 : 28);
  const leave = direction * (page || direction < 0 ? 100 : 28);
  const timing = {
    duration: Math.max(95, (page ? 340 : 365) * (1 - progress)),
    easing: "cubic-bezier(.22,.75,.22,1)",
  };
  const at = (percent) => ({ transform: `translate3d(${percent}%,0,0)` });
  const incoming = current.animate([at(enter * (1 - progress)), at(0)], timing);
  const outgoing = previous.animate([at(leave * progress), at(leave)], timing);
  const finish = () => {
    outgoing.onfinish = null;
    previous.remove();
    incoming.cancel();
    outgoing.cancel();
    finishSlide = null;
  };
  outgoing.onfinish = finish;
  finishSlide = finish;
}
const footerSize = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    target.parentElement?.style.setProperty(
      "--footer-height",
      target.offsetHeight + "px",
    );
  }
});
function newFollower() {
  let opening = words[0];
  if (state.done + 1 >= entry().count) {
    const next = group().entries[state.index + 1];
    opening = null;
    for (const [kind, text] of next?.blocks || []) {
      if (kind !== "text" && kind !== "quran") continue;
      const first = text.split(/\s+/u).find((w) => AthkarFollow.key(w));
      if (first) {
        opening = { text: first, verse: kind === "quran" };
        break;
      }
    }
  }
  return new AthkarFollow.Follower(words, lexicon, quranSounds, opening);
}
function storeMistakes() {
  const key = "verse-errors." + pageKey();
  if (follower.mistakes.size) write(key, [...follower.mistakes]);
  else localStorage.removeItem(storagePrefix + key);
}
// Missed words last until the microphone or play mode is started again.
function forgetMistakes() {
  for (const key of Object.keys(localStorage))
    if (key.startsWith(storagePrefix + "verse-errors.")) localStorage.removeItem(key);
}
function clearMistakes() {
  forgetMistakes();
  const missed = [...follower.mistakes];
  follower.mistakes.clear();
  markWords(missed);
}
function showPage(direction = 0, fraction = 0) {
  const item = entry(),
    stage = $(".readstage");
  const previous = stage.firstElementChild;
  words = [];
  stage.insertAdjacentHTML("afterbegin", article(item, words));
  follower = newFollower();
  const savedErrors = read("verse-errors." + pageKey(), []);
  if (Array.isArray(savedErrors))
    follower.mistakes = new Set(
      savedErrors.filter((i) => Number.isInteger(i) && words[i]?.verse),
    );
  const checkpoint = read("recitation", null);
  if (
    checkpoint?.page === pageKey() &&
    checkpoint.done === state.done &&
    Number.isInteger(checkpoint.index) &&
    checkpoint.index >= 0 &&
    checkpoint.index < words.length &&
    Array.isArray(checkpoint.matched)
  ) {
    follower.index = checkpoint.index;
    follower.matched = new Set(
      checkpoint.matched.filter(
        (i) => Number.isInteger(i) && i >= 0 && i < checkpoint.index,
      ),
    );
    // Migrate the single blocked word from earlier reader versions.
    if (
      checkpoint.mistake === checkpoint.index &&
      words[checkpoint.index]?.verse
    ) {
      follower.mistakes.add(checkpoint.index);
      storeMistakes();
    }
    follower.focus =
      Number.isInteger(checkpoint.focus) && words[checkpoint.focus]
        ? checkpoint.focus
        : checkpoint.index - 1;
  }
  markWords([...follower.matched, ...follower.mistakes]);
  const total = group().entries.length;
  $(".line b").style.width = ((state.index + 1) * 100) / total + "%";
  $(".meta").textContent = num(state.index + 1) + " | " + num(total);
  $('[data-act="prev"]').disabled = state.index === 0;
  $('[data-act="fav"]').classList.toggle(
    "active",
    favorites.includes(pageKey()),
  );
  const counter = $(".counter");
  counter.setAttribute(
    "aria-label",
    item.count > 1 ? "تسجيل تكرار" : "إتمام الذكر",
  );
  counter.innerHTML =
    item.count > 1
      ? "<span>" + num(item.count - state.done) + "</span>"
      : icon("check");
  slide(previous, stage.firstElementChild, direction, true, fraction);
  controls();
}
function render(direction = 0) {
  if (!loaded) return;
  clearDrag();
  finishSlide?.();
  footerSize.disconnect();
  const previous = app.firstElementChild;
  let markup;
  appearance();
  host?.nested(state.screen !== "home");
  switch (state.screen) {
    case "home":
      markup = home();
      break;
    case "reader":
      markup = reader();
      break;
    case "settings":
      markup = settings();
      break;
    case "reciters":
      markup = reciterSettings();
      break;
    case "about":
      markup =
        '<section class="view">' +
        navbar("متابعة التلاوة") +
        '<div class="scroller content"><p>اضغط على الميكروفون وابدأ القراءة. في الآيات، يمكنك مواصلة القراءة إذا ظهرت كلمة بالأحمر. أعد قراءتها بشكل صحيح لإزالة التظليل الأحمر. في سائر الأذكار، واصل القراءة وسيتابع التظليل من الكلمات التي يتعرّف عليها.</p><p>تجري متابعة التلاوة على جهازك. عند تشغيل الميكروفون لأول مرة، يُنزّل نموذج تلاوة الكامل (68 م.ب.) ويُحفظ للمرات القادمة.</p><p dir="ltr">Tilawa v2 Full · CC BY 4.0<br><a href="https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-full-c16-l128-int8-1.onnx" target="_blank" rel="noopener noreferrer">تنزيل النموذج من GitHub</a><br>Tanzil · quran-transcript</p></div></section>';
      break;
    case "complete":
      markup =
        '<section class="view">' +
        navbar(group().title) +
        '<div class="empty"><img class="taqabal" src="art/taqabal.webp" alt="تقبّل الله منك"><p>أتممت ' +
        esc(group().title) +
        '</p><button class="pill" data-category="' +
        state.id +
        '">القراءة من البداية</button></div></section>';
      break;
    default:
      markup = listView();
  }
  app.insertAdjacentHTML("afterbegin", markup);
  if (state.screen === "reader") {
    showPage();
    footerSize.observe($(".readfoot"));
  }
  slide(previous, app.firstElementChild, direction);
}
function controls() {
  if (!loaded || state.screen !== "reader") return;
  const button = $('[data-act="mic"]');
  if (!button) return;
  button.classList.toggle("active", mic !== "off");
  button.setAttribute("aria-pressed", String(mic !== "off"));
  button.setAttribute("aria-busy", String(mic === "loading"));
  const play = $('[data-act="play"]');
  play.innerHTML = icon(playing ? "pause" : "play");
  const label = playing
    ? "إيقاف الصوت"
    : entry().audio
      ? "تشغيل الصوت"
      : "قراءة بصوت الجهاز";
  play.setAttribute("aria-label", label);
  play.title = label;
}
function clearMedia() {
  audioToken = null;
  playing = false;
  mic = "off";
  host?.stop();
  controls();
}
function navigate(screen, direction = 1) {
  clearMedia();
  state.screen = screen;
  save();
  render(direction);
}
function back() {
  if (state.screen === "about" || state.screen === "reciters")
    navigate("settings", -1);
  else if (state.screen === "settings") navigate(returnView, -1);
  else if (state.screen === "contents") navigate("reader", -1);
  else if (state.screen === "reader") navigate(readingOrigin, -1);
  else if (state.screen !== "home") navigate("home", -1);
}
function openGroup(id, idx) {
  const saved = progress[id];
  const resume = saved && recent(saved[2]) ? saved : [0, 0];
  const last = state.screen;
  if (last === "favorites" || last === "search") readingOrigin = last;
  else if (last !== "contents") readingOrigin = "home";
  state.id = id;
  state.index = idx ?? resume[0];
  state.done = idx == null ? resume[1] : 0;
  if (state.index >= group().entries.length) {
    state.index = 0;
    state.done = 0;
  }
  navigate("reader", last === "contents" ? -1 : 1);
}
function step(direction, fraction = 0) {
  clearDrag();
  finishSlide?.();
  const next = state.index + direction;
  if (next < 0) return;
  write("recitation", null);
  if (next >= group().entries.length) {
    delete progress[state.id];
    write("progress", progress);
    navigate("complete");
    return;
  }
  // Play mode and the microphone stay on across pages until switched off.
  const resume = playing;
  state.index = next;
  state.done = 0;
  save();
  showPage(direction, fraction);
  if (resume) play(true);
}
function flight(source, target) {
  const a = source?.getBoundingClientRect(),
    b = target.getBoundingClientRect();
  if (!a || a.bottom <= 0 || a.top > app.ownerDocument.defaultView.innerHeight || reducedMotion.matches)
    return;
  const dot = app.ownerDocument.createElement("i");
  dot.className = "fly";
  Object.assign(dot.style, {
    left: a.left + "px",
    top: a.top + "px",
    width: a.width + "px",
    height: a.height + "px",
  });
  app.ownerDocument.body.append(dot);
  const dest =
    "translate(" +
    (b.left + b.width / 2 - a.left) +
    "px," +
    (b.top + b.height / 2 - a.top) +
    "px) scale(.1)";
  dot.animate(
    [
      { opacity: 0.45, transform: "scale(1)" },
      { opacity: 0.9, offset: 0.8 },
      { opacity: 0, transform: dest },
    ],
    { duration: 320, easing: "cubic-bezier(.35,.03,.3,1)" },
  ).onfinish = () => dot.remove();
}
function count(voice = false, played = false) {
  if (state.screen !== "reader" || !active) return;
  if (!voice && !played) {
    if (performance.now() < nextManualTap) return;
    nextManualTap = performance.now() + 150;
  }
  const counter = $(".counter");
  if (voice)
    flight($(".readstage").firstElementChild.querySelector(".latest"), counter);
  if (!reducedMotion.matches)
    counter.animate(
      [
        { transform: "scale(1)" },
        { transform: "scale(1.16)", offset: 0.65 },
        { transform: "scale(1)" },
      ],
      { duration: voice ? 420 : 220 },
    );
  // Recognition commits synchronously. The counter and slide animations run
  // independently, even if the first word of the next page is already here.
  if (state.done + 1 >= entry().count) {
    step(1);
    return;
  }
  state.done++;
  write("recitation", null);
  save();
  counter.firstElementChild.textContent = num(entry().count - state.done);
  const errors = follower.mistakes;
  follower = newFollower();
  follower.mistakes = errors;
  const page = $(".readstage").firstElementChild;
  page
    .querySelectorAll(".said, .latest")
    .forEach((el) => el.classList.remove("said", "latest"));
  page.scrollTo({ top: 0, behavior: "instant" });
}
function markWords(indices) {
  const page = $(".readstage").firstElementChild;
  const word = (index) => page.querySelector('[data-word="' + index + '"]');
  page.querySelector(".latest")?.classList.remove("latest");
  for (const i of indices) {
    const node = word(i);
    node?.classList.toggle("mistake", follower.mistakes.has(i));
    node?.classList.toggle("said", follower.matched.has(i));
  }
  const current = word(follower.focus);
  if (!current) return;
  current.classList.toggle("latest", follower.matched.has(follower.focus));
  const r = current.getBoundingClientRect();
  if (
    r.bottom > $(".readfoot").getBoundingClientRect().top - 8 ||
    r.top < page.getBoundingClientRect().top
  )
    current.scrollIntoView({ block: "center", behavior: "smooth" });
}
function track(chunk) {
  while (
    chunk &&
    mic === "listening" &&
    active &&
    state.screen === "reader" &&
    words.length
  ) {
    chunk = follower.push(chunk);
    if (follower.changed.size) {
      markWords(follower.changed);
      if (follower.errorsChanged) storeMistakes();
    }
    if (follower.index === words.length) {
      const released = follower.released;
      count(true);
      if (state.screen === "reader") follower.released = released;
    } else if (follower.changed.size) {
      write("recitation", {
        page: pageKey(),
        done: state.done,
        index: follower.index,
        focus: follower.focus,
        matched: [...follower.matched],
      });
    }
  }
}
function play(restart = false) {
  if (playing && !restart) {
    clearMedia();
    return;
  }
  clearMedia();
  clearMistakes();
  playing = true;
  controls();
  const item = entry(),
    id = (audioToken = crypto.randomUUID());
  const src =
    prefs.voice === "alnufais" ? item.alnufais || item.audio : item.audio;
  if (!src) {
    host?.speech(words.map((w) => w.text).join(" "), prefs.speed, "", id);
    return;
  }
  const file =
    item.audio === "travel.m4a" && prefs.travelVoice ? prefs.travelVoice : src;
  host?.recording(file, prefs.speed, id);
}
function startMic() {
  clearMedia();
  mic = "loading";
  clearMistakes();
  follower.resetInput(true);
  controls();
  host?.listen();
}
app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!active) return;
  if (!b) {
    if (
      e.target.closest(".readscroll") &&
      performance.now() > suppressTapUntil &&
      !app.ownerDocument.getSelection()?.toString()
    )
      count();
    return;
  }
  if (b.dataset.category) {
    openGroup(b.dataset.category);
    return;
  }
  if (b.dataset.entry) {
    const [id, i] = b.dataset.entry.split("/");
    openGroup(id, Number(i));
    return;
  }
  switch (b.dataset.act) {
    case "back":
      back();
      break;
    case "move":
      save();
      host?.move();
      break;
    case "settings":
      returnView = state.screen;
      navigate("settings");
      break;
    case "contents":
    case "about":
    case "reciters":
    case "favorites":
    case "search":
      navigate(b.dataset.act);
      break;
    case "next":
      step(1);
      break;
    case "prev":
      step(-1);
      break;
    case "count":
      count();
      break;
    case "play":
      play();
      break;
    case "mic":
      if (mic === "off") startMic();
      else clearMedia();
      break;
    case "fav": {
      const id = pageKey();
      favorites = favorites.includes(id)
        ? favorites.filter((x) => x !== id)
        : [...favorites, id];
      write("favorites", favorites);
      b.classList.toggle("active", favorites.includes(id));
      break;
    }
  }
});
app.addEventListener("change", (e) => {
  const k = e.target.dataset.pref;
  if (!k) return;
  prefs[k] = ["size", "speed"].includes(k)
    ? Number(e.target.value)
    : e.target.value;
  write("prefs", prefs);
  appearance();
});
app.addEventListener("input", (e) => {
  if (e.target.classList.contains("searchinput")) {
    query = e.target.value;
    $("#results").innerHTML = searchRows();
  }
});
let touch,
  suppressTapUntil = 0;
function clearDrag() {
  if (touch?.preview) {
    touch.page.style.transform = "";
    touch.preview.remove();
  }
  touch = null;
}
function dragPage(dx) {
  const direction = Math.sign(dx);
  const item = group().entries[state.index + direction];
  if (touch.preview && touch.direction !== direction) {
    touch.page.style.transform = "";
    touch.preview.remove();
    touch.preview = null;
  }
  if (!item || !direction || reducedMotion.matches) return;
  const stage = $(".readstage");
  if (!touch.preview) {
    finishSlide?.();
    touch.page = stage.firstElementChild;
    stage.insertAdjacentHTML("beforeend", article(item, []));
    touch.preview = stage.lastElementChild;
    touch.preview.inert = true;
    touch.preview.setAttribute("aria-hidden", "true");
    touch.direction = direction;
  }
  touch.fraction = Math.min(1, Math.abs(dx) / stage.clientWidth);
  const offset = direction * touch.fraction * 100;
  touch.page.style.transform = `translate3d(${offset}%,0,0)`;
  touch.preview.style.transform = `translate3d(${offset - direction * 100}%,0,0)`;
}
function settleDrag() {
  if (touch?.preview) {
    const { page, preview, direction, fraction } = touch;
    page.style.transform = preview.style.transform = "";
    slide(preview, page, -direction, true, 1 - fraction);
  }
  touch = null;
}
app.addEventListener(
  "touchstart",
  (e) => {
    clearDrag();
    const p = e.touches[0];
    touch =
      active && e.touches.length === 1 && e.target.closest(".readscroll")
        ? { x: p.clientX, y: p.clientY, moved: false }
        : null;
  },
  { passive: true },
);
app.addEventListener(
  "touchmove",
  (e) => {
    if (!touch) return;
    if (e.touches.length !== 1) {
      settleDrag();
      suppressTapUntil = performance.now() + 450;
      return;
    }
    const p = e.touches[0];
    const dx = p.clientX - touch.x,
      dy = p.clientY - touch.y;
    if (!touch.moved && Math.hypot(dx, dy) > 12) {
      touch.moved = true;
      touch.horizontal = Math.abs(dx) > 2 * Math.abs(dy);
    }
    if (touch.horizontal) dragPage(dx);
  },
  { passive: true },
);
app.addEventListener(
  "touchend",
  (e) => {
    if (!touch || !active || state.screen !== "reader") return;
    const p = e.changedTouches[0],
      dx = p.clientX - touch.x,
      dy = p.clientY - touch.y;
    if (touch.moved || Math.hypot(dx, dy) > 12)
      suppressTapUntil = performance.now() + 450;
    if (
      Math.abs(dx) > Math.min(55, $(".readstage").clientWidth * 0.2) &&
      (touch.horizontal ?? Math.abs(dx) > 2 * Math.abs(dy))
    ) {
      const direction = Math.sign(dx);
      step(direction, direction === touch.direction ? touch.fraction : 0);
    } else settleDrag();
  },
  { passive: true },
);
app.addEventListener("touchcancel", () => {
  settleDrag();
  suppressTapUntil = performance.now() + 450;
});
window.athkarEvent = (type, ...args) => {
  if (type === "size") {
    sizeViewport(
      Number(args[0]) / devicePixelRatio,
      Number(args[1]) / devicePixelRatio,
    );
  } else if (type === "environment") {
    const was = active;
    const previousPlace = place;
    place = args[0];
    dashboardDark = args[1] === "true";
    active = args[2] === "true";
    if (active && !was) {
      audioToken = args[3] || null;
      playing = !!audioToken;
    }
    if (!loaded) return;
    if (!active && was) {
      clearDrag();
      finishSlide?.();
      // The destination pane shares playback. Only reset this view's controls.
      audioToken = null;
      playing = false;
      mic = "off";
      controls();
      // Stamps when the reader was left, for the resume time limit.
      save();
    }
    if (active && !was) {
      restore();
      render();
    } else {
      appearance();
      if (place !== previousPlace) {
        app.querySelectorAll('[data-act="move"]').forEach(button => { button.outerHTML = moveButton(); });
        sizeViewport();
      }
    }
  } else if (type === "back" && active) back();
  else if (type === "mic" && mic !== "off") {
    if (args[0] === "listening") {
      mic = "listening";
      controls();
    } else {
      clearMedia();
      notify(
        args[0] === "denied"
          ? "اسمح باستخدام الميكروفون من إعدادات الموقع في المتصفح"
          : args[0] === "unsupported" ? "افتح الموقع عبر اتصال آمن في متصفح يدعم الميكروفون." : "تعذّر بدء متابعة التلاوة. تحقّق من الاتصال والميكروفون وحاول مجددًا.",
      );
    }
  } else if (type === "phonemes") track(args[0]);
  else if (type === "audio" && args[1] === audioToken) {
    if (args[0] === "started") return;
    audioToken = null;
    if (args[0] === "ended" && active && state.screen === "reader") {
      // Play mode goes on through the rest of the set until it is paused.
      const item = entry();
      if (item.count > REPEAT_PLAYS) step(1);
      else {
        // Each play counts one repetition. The last one moves to the next dhikr.
        count(false, true);
        if (playing && state.screen === "reader" && entry() === item)
          play(true);
      }
      return;
    }
    playing = false;
    controls();
    if (args[0] === "unavailable") notify("صوت عربي غير متاح على الجهاز");
    if (args[0] === "failed") notify("تعذّر تشغيل التسجيل");
  }
};
window.athkarLeaving = () => {
  if (loaded) { save(); clearMedia(); }
};
Promise.all(
  ["library.json", "pronunciations.json", "quran-words.json"].map((p) =>
    fetch(p).then((r) => r.json()),
  ),
)
  .then(([data, dict, verses]) => {
    library = data;
    lexicon = dict;
    quranSounds = verses;
    loaded = true;
    restore();
    render();
  })
  .catch(() => {
    app.textContent = "تعذّر تحميل الأذكار المحلية.";
  });
