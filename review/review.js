// Translation review: one question per screen; answers kept in this browser and sent as a GitHub issue or copied.
"use strict";

const $ = (id) => document.getElementById(id);
const STORE = "pa-translation-review-v1";
const SPEC = /%(?:\d+\$)?(lld|ld|d|@|f|s)/g;
// A GitHub "new issue" link longer than this may be cut off; past it, the issue asks for the copied answers instead.
const MAX_URL = 7500;
// "Send answers" calls the backend's submit_translation_review, which emails the report to support@.
// The key is the public anon key the app also ships with; the function fixes the recipient and limits sending.
const API = "https://wonnaaxvfpsdnjzplmnt.supabase.co/rest/v1/rpc/submit_translation_review";
const API_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indvbm5hYXh2ZnBzZG5qenBsbW50Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNzIxMTcsImV4cCI6MjExMDY0ODExN30.gHcrq9L5OH19_ELz3hmG7SmFe1n3JKrZ9Q5j61nqjA4";

let data = null;
let ui = null;            // the page's texts: { [lang]: { key: text } } (ui.json)
let uiLang = "en";        // the language the page is shown in
let rerender = null;      // redraws the current screen after the page language changes
let lang = null;          // the language being reviewed
let index = 0;            // current item
let saved = load();       // { reviewer, answers: { [lang]: { [id]: {status, suggestion, comment} } }, other: { [lang]: text }, at: { [lang]: index } }

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode: answers last until the tab closes */ }
}
// MARK: Page language

const RTL = new Set(["ar"]);
function t(key, vars = {}) {
  const text = ui?.[uiLang]?.[key] ?? ui?.en?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}
// The best of `codes` for a language tag: exact, Cantonese for Chinese of Hong Kong/Macau, else the same base language.
function matchCode(wanted, codes) {
  const w = String(wanted || "").toLowerCase();
  if (!w) return null;
  const exact = codes.find((c) => c.toLowerCase() === w);
  if (exact) return exact;
  if (w.startsWith("zh") && /hk|mo|yue|hant/.test(w) && codes.includes("yue-Hant")) return "yue-Hant";
  if (w.startsWith("zh") && codes.includes("zh-Hans")) return "zh-Hans";
  return codes.find((c) => c.split("-")[0].toLowerCase() === w.split("-")[0]) ?? null;
}
// The apps link here with ?lang=<their language> (Settings → Language): the page opens in it and lists it first.
// Set once the data has loaded (null without the parameter, or when it's not a reviewed language).
let linked = null;
function guessLanguage() {
  if (linked && ui[linked]) return linked; // the link asks for it, over an earlier choice
  if (saved.ui && ui[saved.ui]) return saved.ui;
  const codes = Object.keys(ui);
  for (const wanted of navigator.languages || [navigator.language]) {
    const code = matchCode(wanted, codes);
    if (code) return code;
  }
  return "en";
}
function setLanguage(code, chosen = false) {
  if (!ui[code]) return;
  uiLang = code;
  if (chosen) { saved.ui = code; persist(); }
  document.documentElement.lang = code;
  document.documentElement.dir = RTL.has(code) ? "rtl" : "ltr";
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);
  document.title = `${t("bar_title")} · Property Asset`;
  $("ui-lang").value = code;
  rerender?.();
}
function renderLanguagePicker() {
  const names = { en: "English" };
  for (const l of data.languages) names[l.code] = l.native;
  $("ui-lang").replaceChildren(...Object.keys(ui).map((code) => {
    const o = document.createElement("option");
    o.value = code; o.textContent = names[code] || code; o.lang = code;
    return o;
  }));
}

const answers = () => ((saved.answers ??= {})[lang.code] ??= {});

function show(id) {
  for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}
function progress(fraction) { $("progress-fill").style.width = `${Math.round(fraction * 100)}%`; }
function specs(text) { return [...text.matchAll(SPEC)].map((m) => m[1]).sort().join(","); }

// MARK: Start

function renderStart() {
  $("reviewer").value = saved.reviewer || "";
  const first = data.languages.filter((l) => l.code === linked);
  $("langs").replaceChildren(...[...first, ...data.languages.filter((l) => l.code !== linked)].map((l) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = l.code === linked ? "lang-btn linked" : "lang-btn";
    const done = Object.keys(saved.answers?.[l.code] || {}).length;
    b.innerHTML = `<span class="native"></span><small></small>`;
    if (l.reviewed || done) {
      const tag = document.createElement("span");
      tag.className = l.reviewed ? "reviewed" : "resume";
      tag.textContent = l.reviewed ? t("reviewed") : t("answered", { done, total: l.items.length });
      b.append(tag);
    }
    b.querySelector(".native").textContent = l.native;
    b.querySelector(".native").lang = l.code;
    b.querySelector("small").textContent = l.name;
    b.addEventListener("click", () => start(l));
    return b;
  }));
  progress(0);
  rerender = renderStart;
  show("screen-start");
}

function start(l) {
  saved.reviewer = $("reviewer").value.trim();
  lang = l;
  persist();
  // Show the page in the language being reviewed, unless the reviewer picked a page language.
  if ((!saved.ui || l.code === linked) && ui[l.code]) setLanguage(l.code);
  const resumeAt = saved.at?.[l.code] ?? 0;
  index = Math.min(resumeAt, l.items.length - 1);
  renderItem();
}

// MARK: Items

function renderItem() {
  const item = lang.items[index];
  const answer = answers()[item.id];
  const terms = lang.items.filter((i) => i.group === "term").length;
  const isTerm = item.group === "term";
  $("item-group").textContent = isTerm ? t("key_term") : t("please_check");
  $("item-count").textContent = isTerm ? t("count", { n: index + 1, total: terms })
    : t("count", { n: index - terms + 1, total: lang.items.length - terms });
  $("item-where").textContent = item.where === "Website" ? t("where_web") : item.where === "Android" ? t("where_android") : t("where_app");
  $("item-english").textContent = item.english;
  const current = $("item-current");
  current.textContent = item.current;
  current.lang = lang.code; current.dir = lang.dir;
  $("item-note").textContent = item.note || (isTerm ? t("term_note") : "");
  $("item-note").lang = item.note ? "en" : uiLang;

  const suggestion = $("suggestion");
  suggestion.value = answer?.suggestion ?? item.current;
  suggestion.lang = lang.code; suggestion.dir = lang.dir;
  suggestion.rows = item.plural ? Math.max(3, item.current.split("\n").length + 1) : 3;
  $("comment").value = answer?.comment ?? "";
  select(answer?.status ?? null, false);
  $("back").disabled = false;
  progress(index / (lang.items.length + 1));
  (saved.at ??= {})[lang.code] = index; persist();
  rerender = () => {
    const status = currentStatus(), text = $("suggestion").value, comment = $("comment").value;
    renderItem(); select(status, false); $("suggestion").value = text; $("comment").value = comment;
  };
  show("screen-item");
  document.querySelector(".choice")?.focus({ preventScroll: true });
}

function select(status, focus = true) {
  for (const c of document.querySelectorAll(".choice")) c.setAttribute("aria-pressed", String(c.dataset.status === status));
  $("item-edit").hidden = status !== "change";
  $("item-comment").hidden = status === null || status === "ok";
  $("next").disabled = status === null;
  checkPlaceholders();
  if (!focus) return;
  if (status === "change") { $("suggestion").focus(); $("suggestion").select(); }
  else if (status === "unsure") $("comment").focus();
  else $("next").focus();
}

function currentStatus() {
  return document.querySelector('.choice[aria-pressed="true"]')?.dataset.status ?? null;
}

function checkPlaceholders() {
  const item = lang?.items[index];
  const warn = $("placeholder-warn");
  if (!item || currentStatus() !== "change") { warn.hidden = true; return; }
  const ok = specs($("suggestion").value) === specs(item.current);
  warn.hidden = ok;
  if (!ok) warn.textContent = t("placeholder_warn", { list: [...item.current.matchAll(SPEC)].map((m) => m[0]).join(" ") || t("none") });
}

function saveItem() {
  const item = lang.items[index];
  const status = currentStatus();
  if (!status) return false;
  const entry = { status };
  if (status === "change") entry.suggestion = $("suggestion").value.trim();
  if (status !== "ok" && $("comment").value.trim()) entry.comment = $("comment").value.trim();
  if (status === "change" && entry.suggestion === item.current && !entry.comment) entry.status = "ok";
  answers()[item.id] = entry;
  persist();
  return true;
}

function next() {
  if (!saveItem()) return;
  if (index < lang.items.length - 1) { index += 1; renderItem(); }
  else renderOther();
}

function back() {
  if (currentStatus()) saveItem();
  if (index > 0) { index -= 1; renderItem(); } else renderStart();
}

// MARK: Anything else, then send

function renderOther() {
  const [before, after] = t(lang.has_site === false ? "other_lede_english" : "other_lede").split("{link}");
  const link = document.createElement("a");
  link.href = lang.site; link.target = "_blank"; link.rel = "noopener"; link.textContent = t("open_tab");
  $("other-lede").replaceChildren(before ?? "", link, after ?? "");
  $("other").value = saved.other?.[lang.code] ?? "";
  $("other").lang = lang.code; $("other").dir = lang.dir;
  progress(lang.items.length / (lang.items.length + 1));
  rerender = () => { saveOther(); renderOther(); };
  show("screen-other");
  $("other").focus({ preventScroll: true });
}

function saveOther() { (saved.other ??= {})[lang.code] = $("other").value.trim(); persist(); }

function counts() {
  const all = answers();
  const c = { ok: 0, change: 0, unsure: 0, open: 0 };
  for (const item of lang.items) c[all[item.id]?.status ?? "open"] += 1;
  return c;
}

function report() {
  const all = answers();
  const c = counts();
  const who = saved.reviewer || "(no name given)";
  const lines = [`## Translation review: ${lang.name} (${lang.code})`, "",
    `Reviewer: ${who}  `, `${lang.items.length} items: ${c.ok} look right, ${c.change} ${c.change === 1 ? "change" : "changes"}, ${c.unsure} not sure` +
    (c.open ? `, ${c.open} not answered` : ""), ""];
  const block = (title, status) => {
    const items = lang.items.filter((i) => all[i.id]?.status === status);
    if (!items.length) return;
    lines.push(`### ${title}`, "");
    for (const i of items) {
      const a = all[i.id];
      lines.push(`**${i.where}:** \`${i.english.replace(/`/g, "'")}\`  `, `Current: ${i.current.replace(/\n/g, " · ")}  `);
      if (a.suggestion) lines.push(`Suggested: ${a.suggestion.replace(/\n/g, " · ")}  `);
      if (a.comment) lines.push(`Comment: ${a.comment}  `);
      lines.push("");
    }
  };
  block("Changes", "change");
  block("Not sure", "unsure");
  const other = saved.other?.[lang.code];
  if (other) lines.push("### Other feedback", "", other, "");
  const machine = { lang: lang.code, reviewer: saved.reviewer || null,
    answers: lang.items.filter((i) => all[i.id] && all[i.id].status !== "ok")
      .map((i) => ({ where: i.where, key: i.key, ...all[i.id] })), other: other || null };
  lines.push("<details><summary>Answers as data</summary>", "", "```json", JSON.stringify(machine, null, 1), "```", "</details>");
  return lines.join("\n");
}

function renderSend() {
  saveOther();
  const c = counts();
  $("summary").textContent = t("summary", { done: lang.items.length - c.open, total: lang.items.length,
    ok: c.ok, change: c.change, unsure: c.unsure }) + (c.open ? ` ${t("summary_open", { open: c.open })}` : "");
  const text = report();
  $("answers-text").value = text;
  const title = `Translation review: ${lang.name}${saved.reviewer ? ` (${saved.reviewer})` : ""}`;
  const base = `https://github.com/${data.repo}/issues/new?title=${encodeURIComponent(title)}&body=`;
  const full = base + encodeURIComponent(text);
  const tooLong = full.length > MAX_URL;
  $("send-github").href = tooLong
    ? base + encodeURIComponent("Paste your answers here: they were copied when you pressed the button.")
    : full;
  $("send-github").dataset.copyFirst = String(tooLong);
  $("send-status").textContent = "";
  showSent(saved.sent?.[lang.code] === text);

  const all = answers();
  $("review-list").replaceChildren(...lang.items.map((item, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    const status = all[item.id]?.status;
    b.innerHTML = `<span class="key"></span><span class="pill ${status || ""}"></span>`;
    b.querySelector(".key").textContent = item.english;
    b.querySelector(".key").lang = "en";
    b.querySelector(".pill").textContent = { ok: t("looks_right"), change: t("pill_change"), unsure: t("not_sure") }[status] || t("pill_open");
    b.addEventListener("click", () => { index = i; renderItem(); });
    li.append(b);
    return li;
  }));
  progress(1);
  rerender = renderSend;
  show("screen-send");
}

async function copyAnswers(message) {
  const text = $("answers-text").value;
  try {
    await navigator.clipboard.writeText(text);
    $("send-status").textContent = message;
    return true;
  } catch {
    const details = document.querySelector("#screen-send details");
    details.open = true;
    $("answers-text").focus(); $("answers-text").select();
    $("send-status").textContent = t("copy_failed");
    return false;
  }
}

function showSent(sent, message = "") {
  $("send-email").disabled = sent;
  $("send-email").textContent = t("send_button");
  $("send-email-status").textContent = sent ? t("sent") : message;
}

async function sendEmail() {
  const text = $("answers-text").value;
  $("send-email").disabled = true;
  $("send-email").textContent = t("sending");
  $("send-email-status").textContent = "";
  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: API_KEY, Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({ language: lang.code, reviewer: saved.reviewer || null, report: text }),
    });
    if (response.ok) {
      (saved.sent ??= {})[lang.code] = text; persist();
      showSent(true);
      return;
    }
    const error = await response.json().catch(() => ({}));
    showSent(false, t(error.hint === "rate_limited" ? "send_rate_limited" : "send_failed"));
  } catch {
    showSent(false, t("send_failed"));
  }
}

// MARK: Wiring

function wire() {
  for (const c of document.querySelectorAll(".choice")) c.addEventListener("click", () => select(c.dataset.status));
  $("next").addEventListener("click", next);
  $("back").addEventListener("click", back);
  $("suggestion").addEventListener("input", checkPlaceholders);
  $("reviewer").addEventListener("change", () => { saved.reviewer = $("reviewer").value.trim(); persist(); });
  $("other-back").addEventListener("click", () => { saveOther(); index = lang.items.length - 1; renderItem(); });
  $("other-next").addEventListener("click", renderSend);
  $("send-email").addEventListener("click", sendEmail);
  $("send-copy").addEventListener("click", () => copyAnswers(t("copied")));
  $("send-github").addEventListener("click", (event) => {
    if ($("send-github").dataset.copyFirst === "true") {
      copyAnswers(t("copied_github"));
    }
    void event;
  });
  $("restart").addEventListener("click", renderStart);
  $("ui-lang").addEventListener("change", () => setLanguage($("ui-lang").value, true));

  document.addEventListener("keydown", (event) => {
    if ($("screen-item").hidden || event.metaKey || event.ctrlKey || event.altKey) {
      if (!$("screen-item").hidden && (event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); next(); }
      return;
    }
    const typing = ["TEXTAREA", "INPUT"].includes(document.activeElement?.tagName);
    if (!typing && ["1", "2", "3"].includes(event.key)) {
      event.preventDefault();
      select(["ok", "change", "unsure"][Number(event.key) - 1]);
    } else if (event.key === "Enter" && document.activeElement?.tagName !== "TEXTAREA") {
      if (document.activeElement?.tagName === "BUTTON" && document.activeElement.id !== "next") return; // let the button act
      event.preventDefault();
      next();
    }
  });
}

const getJSON = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
Promise.all([getJSON("data.json"), getJSON("ui.json")])
  .then(([json, texts]) => {
    data = json; ui = texts;
    linked = matchCode(new URLSearchParams(location.search).get("lang"), data.languages.map((l) => l.code));
    renderLanguagePicker(); wire(); renderStart(); setLanguage(guessLanguage());
  })
  .catch(() => {
    const message = document.createElement("p");
    message.className = "lede";
    message.textContent = ui ? t("load_failed") : "The review couldn’t load. Check your connection and reload the page.";
    $("app").replaceChildren(message);
  });
