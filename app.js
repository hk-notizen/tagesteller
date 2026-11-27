'use strict';
/* Tagesteller – Kalorien- und Nährwerttagebuch. Alle Daten bleiben lokal auf dem Gerät. */

const STORE_KEY = 'tagesteller.v1';
const MEALS = [
  { id: 'breakfast', label: 'Frühstück' },
  { id: 'lunch', label: 'Mittagessen' },
  { id: 'dinner', label: 'Abendessen' },
  { id: 'snacks', label: 'Snacks' },
];
const ACTIVITY = [
  { v: 1.2, label: 'Kaum Bewegung (Büro, kein Sport)' },
  { v: 1.375, label: 'Leicht aktiv (1–3× Sport pro Woche)' },
  { v: 1.55, label: 'Mäßig aktiv (3–5× Sport pro Woche)' },
  { v: 1.725, label: 'Sehr aktiv (6–7× Sport pro Woche)' },
  { v: 1.9, label: 'Extrem aktiv (körperliche Arbeit + Sport)' },
];
const GOALS = [
  { v: -0.75, label: '0,75 kg pro Woche abnehmen' },
  { v: -0.5, label: '0,5 kg pro Woche abnehmen' },
  { v: -0.25, label: '0,25 kg pro Woche abnehmen' },
  { v: 0, label: 'Gewicht halten' },
  { v: 0.25, label: '0,25 kg pro Woche zunehmen' },
  { v: 0.5, label: '0,5 kg pro Woche zunehmen' },
];
const KCAL_PER_KG_WEEK = 1100; // 7700 kcal pro kg Körperfett / 7 Tage
const OFF_FIELDS = 'code,product_name,product_name_de,generic_name,brands,nutriments,serving_quantity,serving_size,quantity';

/* ---------- Helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.').trim()); return Number.isFinite(n) ? n : NaN; };
const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;
const fmt = (n, d = 0) => (Number.isFinite(n) ? n : 0).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const keyToDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 9v6M10 9v6M13 9v6M16 9v6"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>',
};

/* ---------- State ---------- */
function blank() { return { profile: null, foods: {}, diary: {}, recent: [] }; }
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return Object.assign(blank(), JSON.parse(raw));
  } catch (e) { /* ignore */ }
  return blank();
}
let S = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); }
  catch (e) { toast('Speichern fehlgeschlagen. Ist der Speicher voll?'); }
}
const UI = { tab: S.profile ? 'diary' : 'profile', day: dateKey(new Date()) };

/* ---------- Nutrition math ---------- */
function calcGoals(p) {
  if (!p) return null;
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161);
  const tdee = bmr * p.activity;
  let kcal = tdee + p.goal * KCAL_PER_KG_WEEK;
  const floor = p.sex === 'm' ? 1500 : 1200;
  let floored = false;
  if (kcal < floor) { kcal = floor; floored = true; }
  if (p.kcalOverride) { kcal = p.kcalOverride; floored = false; }
  kcal = Math.round(kcal / 10) * 10;
  const sp = p.split || { p: 25, c: 45, f: 30 };
  return { bmr, tdee, kcal, floored, p: kcal * sp.p / 100 / 4, c: kcal * sp.c / 100 / 4, f: kcal * sp.f / 100 / 9 };
}
function entryNutr(e) {
  const k = e.amount / 100;
  return { kcal: e.per100.kcal * k, p: e.per100.p * k, c: e.per100.c * k, f: e.per100.f * k };
}
function sumEntries(list) {
  return list.reduce((a, e) => { const n = entryNutr(e); a.kcal += n.kcal; a.p += n.p; a.c += n.c; a.f += n.f; return a; }, { kcal: 0, p: 0, c: 0, f: 0 });
}

/* ---------- Open Food Facts ---------- */
function offToFood(p) {
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (!Number.isFinite(kcal) && Number.isFinite(num(n['energy-kj_100g']))) kcal = num(n['energy-kj_100g']) / 4.184;
  if (!Number.isFinite(kcal) && Number.isFinite(num(n.energy_100g))) kcal = num(n.energy_100g) / 4.184;
  const name = (p.product_name_de || p.product_name || p.generic_name || '').trim();
  const unitMl = /\bml\b|\bl\b|liter/i.test(p.quantity || '') || /ml/i.test(p.serving_size || '');
  const serving = num(p.serving_quantity);
  return {
    id: 'off:' + p.code,
    code: p.code,
    name: name || 'Unbenanntes Produkt',
    brand: String(p.brands || '').split(',')[0].replace(/^[a-z]{2}:/, '').trim(),
    unit: unitMl ? 'ml' : 'g',
    serving: Number.isFinite(serving) && serving > 0 ? serving : null,
    servingLabel: p.serving_size || '',
    per100: {
      kcal: Number.isFinite(kcal) ? kcal : NaN,
      p: num(n.proteins_100g) || 0,
      c: num(n.carbohydrates_100g) || 0,
      f: num(n.fat_100g) || 0,
    },
    source: 'off',
  };
}
const hasNutr = (f) => Number.isFinite(f.per100.kcal);

async function fetchJSON(url, ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}
async function offSearch(q) {
  // Open-Food-Facts-Suchdienst (search-a-licious); zuerst Produkte aus Deutschland
  const base = `https://search.openfoodfacts.org/search?page_size=30&langs=de&fields=${OFF_FIELDS}&q=`;
  let data = await fetchJSON(base + encodeURIComponent(`${q} countries:"en:germany"`));
  let hits = data.hits || [];
  if (!hits.length) { data = await fetchJSON(base + encodeURIComponent(q)); hits = data.hits || []; }
  return hits.filter((p) => p.code).map((p) => {
    const f = offToFood({ ...p, brands: Array.isArray(p.brands) ? p.brands.join(',') : p.brands });
    if (!hasNutr(f)) f.lazy = true; // Nährwerte beim Antippen nachladen
    return f;
  });
}
async function offProduct(code) {
  const data = await fetchJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  if (data.status !== 1 || !data.product) return null;
  data.product.code = data.product.code || code;
  return offToFood(data.product);
}

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---------- Router ---------- */
function render() {
  $$('#tabbar .tab').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === UI.tab ? 'page' : 'false'));
  if (UI.tab === 'diary') renderDiary();
  else if (UI.tab === 'foods') renderFoods();
  else renderProfile();
}
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  if (b.dataset.tab !== 'profile' && !S.profile) { toast('Bitte zuerst dein Profil ausfüllen.'); return; }
  UI.tab = b.dataset.tab;
  render();
  window.scrollTo(0, 0);
});

/* ---------- Diary ---------- */
function dayLabel(k) {
  const today = dateKey(new Date());
  const d = keyToDate(k);
  const y = new Date(); y.setDate(y.getDate() - 1);
  const t = new Date(); t.setDate(t.getDate() + 1);
  if (k === today) return 'Heute';
  if (k === dateKey(y)) return 'Gestern';
  if (k === dateKey(t)) return 'Morgen';
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}
function shiftDay(n) {
  const d = keyToDate(UI.day); d.setDate(d.getDate() + n); UI.day = dateKey(d); renderDiary();
}
function renderDiary() {
  const g = calcGoals(S.profile);
  const entries = S.diary[UI.day] || [];
  const tot = sumEntries(entries);
  const remaining = g.kcal - tot.kcal;
  const over = remaining < 0;
  const C = 2 * Math.PI * 54;
  const prog = Math.min(1, tot.kcal / g.kcal);
  const macro = (cls, name, val, goal) => {
    const pct = Math.min(100, (val / goal) * 100);
    return `<div class="macro ${cls}${val > goal * 1.05 ? ' over' : ''}">
      <div class="name">${name}</div>
      <div class="val num"><b>${fmt(val)}</b> / ${fmt(goal)} g</div>
      <div class="meter"><i style="width:${pct}%"></i></div></div>`;
  };
  const meals = MEALS.map((m) => {
    const list = entries.filter((e) => e.meal === m.id);
    const s = sumEntries(list);
    return `<section class="meal">
      <header><h2>${m.label}</h2><span class="num">${list.length ? fmt(s.kcal) + ' kcal' : ''}</span></header>
      <ul class="rows">${list.map((e) => `<li><button type="button" class="row" data-entry="${esc(e.id)}">
          <span class="main"><span class="t">${esc(e.name)}</span><span class="s num">${e.brand ? esc(e.brand) + ' · ' : ''}${fmt(e.amount)} ${esc(e.unit || 'g')}</span></span>
          <span class="k num">${fmt(entryNutr(e).kcal)}</span></button></li>`).join('')}</ul>
      <button type="button" class="addline" data-add="${m.id}">${ICON.plus} Lebensmittel hinzufügen</button>
    </section>`;
  }).join('');

  $('#view').innerHTML = `
    <div class="topbar">
      <button type="button" class="iconbtn" id="prevDay" aria-label="Vorheriger Tag">${ICON.left}</button>
      <h1 id="dayTitle">${esc(dayLabel(UI.day))}</h1>
      <button type="button" class="iconbtn" id="nextDay" aria-label="Nächster Tag">${ICON.right}</button>
    </div>
    <section class="summary" aria-label="Tagesübersicht">
      <div class="ringrow">
        <div class="ring${over ? ' over' : ''}">
          <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="54" fill="none" stroke-width="11"/>
          <circle class="bar" cx="60" cy="60" r="54" fill="none" stroke-width="11" stroke-linecap="round"
            stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (over ? 1 : prog))}"/></svg>
          <div class="center"><div class="big num">${fmt(Math.abs(remaining))}</div><div class="lbl">${over ? 'kcal drüber' : 'kcal übrig'}</div></div>
        </div>
        <div class="equation num">
          <div><span>Ziel</span><b>${fmt(g.kcal)}</b></div>
          <div><span>Gegessen</span><b>− ${fmt(tot.kcal)}</b></div>
          <div class="sep"><span>${over ? 'Drüber' : 'Übrig'}</span><b>${fmt(Math.abs(remaining))} kcal</b></div>
        </div>
      </div>
      <div class="macros">
        ${macro('p', 'Eiweiß', tot.p, g.p)}
        ${macro('c', 'Kohlenhydr.', tot.c, g.c)}
        ${macro('f', 'Fett', tot.f, g.f)}
      </div>
    </section>
    ${installHint()}
    <div class="meals">${meals}</div>`;

  $('#prevDay').onclick = () => shiftDay(-1);
  $('#nextDay').onclick = () => shiftDay(1);
  $('#dayTitle').onclick = () => { UI.day = dateKey(new Date()); renderDiary(); };
  $$('[data-add]').forEach((b) => (b.onclick = () => openAddSheet(b.dataset.add)));
  $$('[data-entry]').forEach((b) => (b.onclick = () => {
    const e = (S.diary[UI.day] || []).find((x) => x.id === b.dataset.entry);
    if (e) openFoodSheet(entryToFood(e), { entry: e });
  }));
}
function entryToFood(e) {
  return { id: e.foodId, name: e.name, brand: e.brand, unit: e.unit || 'g', serving: e.serving || null, servingLabel: e.servingLabel || '', per100: e.per100, code: e.code || '' };
}

/* ---------- Sheets ---------- */
const sheets = [];
function openSheet({ title, body, short = false, back = false, onClose }) {
  const layer = $('#layer');
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  const sh = document.createElement('div');
  sh.className = 'sheet' + (short ? ' short' : '');
  sh.setAttribute('role', 'dialog');
  sh.setAttribute('aria-modal', 'true');
  sh.innerHTML = `<div class="sheet-head">
      ${back ? `<button type="button" class="iconbtn" data-close aria-label="Zurück">${ICON.back}</button>` : ''}
      <h2>${esc(title)}</h2>
      ${back ? '' : `<button type="button" class="iconbtn" data-close aria-label="Schließen">${ICON.close}</button>`}
    </div><div class="sheet-body"></div>`;
  const bodyEl = $('.sheet-body', sh);
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.append(body);
  layer.append(bd, sh);
  const rec = { bd, sh, body: bodyEl, onClose };
  sheets.push(rec);
  bd.onclick = () => closeSheet(rec);
  $('[data-close]', sh).onclick = () => closeSheet(rec);
  document.body.style.overflow = 'hidden';
  return rec;
}
function closeSheet(rec = sheets[sheets.length - 1]) {
  if (!rec) return;
  const i = sheets.indexOf(rec);
  if (i >= 0) sheets.splice(i, 1);
  rec.bd.remove(); rec.sh.remove();
  if (rec.onClose) rec.onClose();
  if (!sheets.length) document.body.style.overflow = '';
}
function closeAllSheets() { while (sheets.length) closeSheet(); }

/* ---------- Add sheet (search) ---------- */
function foodRow(f, extra = '') {
  const kcal = hasNutr(f) ? `${fmt(f.per100.kcal)} kcal / 100 ${esc(f.unit)}` : f.lazy ? 'Antippen für Nährwerte' : 'Keine Nährwerte';
  return `<li><button type="button" class="row" data-food="${esc(f.id)}">
    <span class="main"><span class="t">${esc(f.name)}${f.source === 'custom' ? '<span class="badge">Eigenes</span>' : ''}</span>
    <span class="s num">${f.brand ? esc(f.brand) + ' · ' : ''}${kcal}</span></span>${extra}</button></li>`;
}
function openAddSheet(meal) {
  const mealLabel = MEALS.find((m) => m.id === meal).label;
  const wrap = document.createElement('div');
  wrap.className = 'stack';
  wrap.innerHTML = `
    <form class="searchbar" id="searchForm" role="search">
      <input id="searchInput" type="search" enterkeyhint="search" placeholder="z. B. Haferflocken, Skyr …" autocomplete="off" aria-label="Lebensmittel suchen">
      <button class="btn" type="submit" aria-label="Suchen">${ICON.search}</button>
    </form>
    <div class="grid2">
      <button type="button" class="btn secondary" id="scanBtn">${ICON.scan} Barcode</button>
      <button type="button" class="btn secondary" id="newFoodBtn">${ICON.plus} Eigenes</button>
    </div>
    <div id="results"></div>`;
  const rec = openSheet({ title: `Hinzufügen: ${mealLabel}`, body: wrap });
  const results = $('#results', wrap);
  const cache = new Map();
  let busy = false;
  const bindRows = () => $$('[data-food]', results).forEach((b) => (b.onclick = async () => {
    let f = cache.get(b.dataset.food) || S.foods[b.dataset.food];
    if (!f || busy) return;
    if (f.lazy) {
      busy = true;
      const sub = $('.s', b); const before = sub.textContent; sub.textContent = 'Lade Nährwerte …';
      try { const full = await offProduct(f.code); if (full) { f = full; cache.set(f.id, f); } else { f = { ...f, lazy: false }; } }
      catch (e) { toast('Nährwerte konnten nicht geladen werden. Bitte nochmal antippen.'); }
      busy = false; sub.textContent = before;
      if (f.lazy || !rec.sh.isConnected) return;
    }
    if (!hasNutr(f)) { openCustomFood({ prefill: f, meal }); return; }
    openFoodSheet(f, { meal });
  }));
  const showDefault = () => {
    const recent = S.recent.map((id) => S.foods[id]).filter(Boolean).slice(0, 25);
    const custom = Object.values(S.foods).filter((f) => f.source === 'custom').sort((a, b) => a.name.localeCompare(b.name, 'de'));
    results.innerHTML = (recent.length ? `<h3 class="section-title">Zuletzt verwendet</h3><ul class="listcard rows">${recent.map((f) => foodRow(f)).join('')}</ul>` : '')
      + (custom.length ? `<h3 class="section-title">Eigene Lebensmittel</h3><ul class="listcard rows">${custom.map((f) => foodRow(f)).join('')}</ul>` : '')
      + (!recent.length && !custom.length ? `<p class="empty">Suche nach einem Lebensmittel, scanne einen Barcode oder lege ein eigenes Lebensmittel an.</p>` : '');
    bindRows();
  };
  let searchId = 0;
  $('#searchForm', wrap).onsubmit = async (e) => {
    e.preventDefault();
    const input = $('#searchInput', wrap);
    const q = input.value.trim();
    input.blur();
    if (!q) { showDefault(); return; }
    const my = ++searchId;
    const ql = q.toLowerCase();
    const local = Object.values(S.foods).filter((f) => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(ql));
    results.innerHTML = (local.length ? `<h3 class="section-title">Deine Lebensmittel</h3><ul class="listcard rows">${local.map((f) => foodRow(f)).join('')}</ul>` : '')
      + `<h3 class="section-title">Open Food Facts</h3><div id="offRes"><div class="spinner" aria-label="Suche läuft"></div></div>`;
    bindRows();
    try {
      const found = await offSearch(q);
      if (my !== searchId || !rec.sh.isConnected) return;
      found.forEach((f) => cache.set(f.id, f));
      const box = $('#offRes', results);
      box.innerHTML = found.length
        ? `<ul class="listcard rows">${found.map((f) => foodRow(f)).join('')}</ul>`
        : `<p class="empty">Nichts gefunden. Versuch einen anderen Begriff oder lege das Lebensmittel selbst an.</p>`;
      bindRows();
    } catch (err) {
      if (my !== searchId) return;
      const box = $('#offRes', results);
      if (box) box.innerHTML = `<p class="empty">Die Suche hat gerade nicht geklappt${navigator.onLine ? '' : ' (keine Internetverbindung)'}. Bitte gleich nochmal versuchen.</p>`;
    }
  };
  $('#scanBtn', wrap).onclick = () => openScanner(meal);
  $('#newFoodBtn', wrap).onclick = () => openCustomFood({ meal });
  showDefault();
}

/* ---------- Food detail / amount ---------- */
function openFoodSheet(food, { meal, entry } = {}) {
  let amount = entry ? entry.amount : (food.serving || 100);
  let curMeal = entry ? entry.meal : meal;
  const u = food.unit || 'g';
  const wrap = document.createElement('div');
  wrap.className = 'stack';
  const chips = [];
  if (food.serving) chips.push({ v: food.serving, label: `1 Portion (${fmt(food.serving)} ${u})` });
  if (food.serving) chips.push({ v: food.serving * 2, label: `2 Portionen` });
  chips.push({ v: 100, label: `100 ${u}` });
  if (!food.serving) chips.push({ v: 50, label: `50 ${u}` }, { v: 200, label: `200 ${u}` });
  wrap.innerHTML = `
    ${food.brand ? `<p class="hint">${esc(food.brand)}${food.code ? ' · ' + esc(food.code) : ''}</p>` : ''}
    <div class="preview num" id="pv"></div>
    <label class="field">Menge
      <div class="amount"><input id="amt" type="text" inputmode="decimal" value="${fmt(amount, 1)}" aria-label="Menge in ${u}"><span class="unit">${u}</span></div>
    </label>
    <div class="chips">${chips.map((c) => `<button type="button" class="chip" data-v="${c.v}">${esc(c.label)}</button>`).join('')}</div>
    <div class="field">Mahlzeit
      <div class="seg" id="mealSeg">${MEALS.map((m) => `<button type="button" data-m="${m.id}" aria-pressed="${m.id === curMeal}">${m.label.replace('essen', '.')}</button>`).join('')}</div>
    </div>
    <p class="hint num">Pro 100 ${u}: ${fmt(food.per100.kcal)} kcal · ${fmt(food.per100.p, 1)} g Eiweiß · ${fmt(food.per100.c, 1)} g KH · ${fmt(food.per100.f, 1)} g Fett</p>
    <button type="button" class="btn block" id="saveEntry">${entry ? 'Änderung speichern' : 'Eintragen'}</button>
    ${entry ? '<button type="button" class="btn danger block" id="delEntry">Eintrag löschen</button>' : ''}`;
  const rec = openSheet({ title: food.name, body: wrap, back: !entry });
  const pv = $('#pv', wrap);
  const amt = $('#amt', wrap);
  const update = () => {
    const n = entryNutr({ amount: Number.isFinite(amount) ? amount : 0, per100: food.per100 });
    pv.innerHTML = `<div><b>${fmt(n.kcal)}</b><span>kcal</span></div><div class="p"><b>${fmt(n.p, 1)}</b><span>Eiweiß</span></div><div class="c"><b>${fmt(n.c, 1)}</b><span>KH</span></div><div class="f"><b>${fmt(n.f, 1)}</b><span>Fett</span></div>`;
    $$('.chip', wrap).forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.v) === amount)));
  };
  amt.addEventListener('input', () => { amount = num(amt.value); update(); });
  amt.addEventListener('focus', () => amt.select());
  $$('.chip', wrap).forEach((c) => (c.onclick = () => { amount = Number(c.dataset.v); amt.value = fmt(amount, 1); update(); }));
  $$('#mealSeg button', wrap).forEach((b) => (b.onclick = () => {
    curMeal = b.dataset.m;
    $$('#mealSeg button', wrap).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  $('#saveEntry', wrap).onclick = () => {
    if (!Number.isFinite(amount) || amount <= 0) { toast('Bitte eine Menge größer als 0 eingeben.'); amt.focus(); return; }
    if (!curMeal) curMeal = 'snacks';
    const list = (S.diary[UI.day] = S.diary[UI.day] || []);
    if (entry) {
      entry.amount = amount; entry.meal = curMeal;
    } else {
      if (!S.foods[food.id]) { const { lazy, ...clean } = food; S.foods[food.id] = clean; }
      list.push({
        id: uid(), meal: curMeal, foodId: food.id, name: food.name, brand: food.brand || '', code: food.code || '',
        unit: u, serving: food.serving || null, servingLabel: food.servingLabel || '', per100: { ...food.per100 }, amount,
      });
      S.recent = [food.id, ...S.recent.filter((id) => id !== food.id)].slice(0, 60);
    }
    save();
    closeAllSheets();
    UI.tab = 'diary';
    render();
    toast(entry ? 'Gespeichert' : `${food.name} eingetragen`);
  };
  if (entry) $('#delEntry', wrap).onclick = () => {
    S.diary[UI.day] = (S.diary[UI.day] || []).filter((x) => x.id !== entry.id);
    save(); closeSheet(rec); render(); toast('Eintrag gelöscht');
  };
  update();
}

/* ---------- Custom foods ---------- */
function openCustomFood({ prefill, meal, edit } = {}) {
  const f = edit || prefill || {};
  const p = f.per100 || {};
  const v = (x) => (Number.isFinite(x) ? fmt(x, 1) : '');
  const wrap = document.createElement('form');
  wrap.className = 'stack';
  wrap.noValidate = true;
  wrap.innerHTML = `
    ${prefill && !edit && prefill.name ? `<p class="hint">Für dieses Produkt fehlen Angaben. Ergänze die Werte von der Verpackung.</p>` : ''}
    <label class="field">Name<input id="cf-name" required value="${esc(f.name && f.name !== 'Unbenanntes Produkt' ? f.name : '')}" placeholder="z. B. Omas Linseneintopf"></label>
    <div class="grid2">
      <label class="field">Marke (optional)<input id="cf-brand" value="${esc(f.brand || '')}"></label>
      <label class="field">Einheit<select id="cf-unit"><option value="g">Gramm (g)</option><option value="ml"${f.unit === 'ml' ? ' selected' : ''}>Milliliter (ml)</option></select></label>
    </div>
    <h3 class="section-title" style="margin:6px 0 -4px">Nährwerte pro 100 g bzw. 100 ml</h3>
    <div class="grid2">
      <label class="field">Kalorien (kcal)<input id="cf-kcal" inputmode="decimal" value="${v(p.kcal)}"></label>
      <label class="field">Eiweiß (g)<input id="cf-p" inputmode="decimal" value="${v(p.p)}"></label>
      <label class="field">Kohlenhydrate (g)<input id="cf-c" inputmode="decimal" value="${v(p.c)}"></label>
      <label class="field">Fett (g)<input id="cf-f" inputmode="decimal" value="${v(p.f)}"></label>
    </div>
    <div class="grid2">
      <label class="field">Portion (optional)<input id="cf-serving" inputmode="decimal" value="${v(f.serving)}" placeholder="z. B. 30"></label>
      <label class="field">Barcode (optional)<input id="cf-code" inputmode="numeric" value="${esc(f.code || '')}"></label>
    </div>
    <button class="btn block" type="submit">${edit ? 'Speichern' : meal ? 'Speichern und weiter' : 'Speichern'}</button>
    ${edit ? '<button type="button" class="btn danger block" id="cf-del">Lebensmittel löschen</button>' : ''}`;
  const rec = openSheet({ title: edit ? 'Lebensmittel bearbeiten' : 'Eigenes Lebensmittel', body: wrap, back: true });
  wrap.onsubmit = (e) => {
    e.preventDefault();
    const name = $('#cf-name', wrap).value.trim();
    const kcal = num($('#cf-kcal', wrap).value);
    if (!name) { toast('Bitte einen Namen eingeben.'); $('#cf-name', wrap).focus(); return; }
    if (!Number.isFinite(kcal) || kcal < 0) { toast('Bitte die Kalorien pro 100 eingeben.'); $('#cf-kcal', wrap).focus(); return; }
    const g = (id) => { const n = num($(id, wrap).value); return Number.isFinite(n) && n >= 0 ? n : 0; };
    const serving = num($('#cf-serving', wrap).value);
    const food = {
      id: edit ? edit.id : 'custom:' + uid(),
      source: 'custom',
      name, brand: $('#cf-brand', wrap).value.trim(),
      unit: $('#cf-unit', wrap).value,
      code: $('#cf-code', wrap).value.replace(/\D/g, ''),
      serving: Number.isFinite(serving) && serving > 0 ? serving : null,
      servingLabel: '',
      per100: { kcal, p: g('#cf-p'), c: g('#cf-c'), f: g('#cf-f') },
    };
    S.foods[food.id] = food;
    save();
    closeSheet(rec);
    if (meal) openFoodSheet(food, { meal });
    else { render(); toast('Lebensmittel gespeichert'); }
  };
  if (edit) $('#cf-del', wrap).onclick = () => {
    delete S.foods[edit.id];
    S.recent = S.recent.filter((id) => id !== edit.id);
    save(); closeSheet(rec); render(); toast('Lebensmittel gelöscht (Tagebuch-Einträge bleiben erhalten)');
  };
}

/* ---------- Barcode scanner ---------- */
let scanStop = null;
async function openScanner(meal) {
  const el = document.createElement('div');
  el.className = 'scanner';
  el.innerHTML = `
    <video playsinline muted autoplay></video>
    <div class="frame" aria-hidden="true"></div>
    <div class="top"><span style="font-weight:600">Barcode scannen</span><button type="button" class="iconbtn" id="scClose" aria-label="Scanner schließen">${ICON.close}</button></div>
    <div class="bottom">
      <p id="scMsg">Halte den Barcode in den Rahmen.</p>
      <form class="manual" id="scManual"><input id="scCode" inputmode="numeric" placeholder="Oder Nummer eintippen" aria-label="Barcode-Nummer"><button class="btn" type="submit">OK</button></form>
    </div>`;
  document.body.append(el);
  const video = $('video', el);
  const msg = $('#scMsg', el);
  let done = false;
  const stop = () => {
    if (scanStop) { try { scanStop(); } catch (e) { /* ignore */ } scanStop = null; }
    const s = video.srcObject;
    if (s) s.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const close = () => { done = true; stop(); el.remove(); };
  $('#scClose', el).onclick = close;
  const handle = async (code) => {
    if (done) return;
    done = true;
    stop();
    if (navigator.vibrate) navigator.vibrate(40);
    msg.textContent = `Gefunden: ${code}. Suche Produkt …`;
    await lookupBarcode(code, meal);
    el.remove();
  };
  $('#scManual', el).onsubmit = (e) => {
    e.preventDefault();
    const c = $('#scCode', el).value.replace(/\D/g, '');
    if (c.length >= 6) handle(c); else toast('Bitte die ganze Nummer unter dem Barcode eingeben.');
  };

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    msg.textContent = 'Die Kamera ist hier nicht verfügbar. Du kannst die Nummer unten eintippen.';
    return;
  }
  try {
    // Native BarcodeDetector (Android/Chrome), sonst ZXing (iPhone/Safari)
    if ('BarcodeDetector' in window) {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('ean_13')) {
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        if (done) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.srcObject = stream;
        await video.play();
        let alive = true;
        scanStop = () => { alive = false; };
        const tick = async () => {
          if (!alive || done) return;
          try { const r = await det.detect(video); if (r.length && r[0].rawValue) { handle(r[0].rawValue); return; } } catch (e) { /* frame not ready */ }
          setTimeout(tick, 120);
        };
        tick();
        return;
      }
    }
    if (!window.ZXing) throw new Error('Scanner-Bibliothek nicht geladen');
    const Z = window.ZXing;
    const hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    const reader = new Z.BrowserMultiFormatReader(hints, 150);
    scanStop = () => reader.reset();
    await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      video,
      (result) => { if (result && !done) handle(result.getText()); }
    );
    if (done) stop();
  } catch (err) {
    if (done) return;
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    msg.textContent = denied
      ? 'Kein Kamerazugriff. Erlaube die Kamera in den iPhone-Einstellungen oder tippe die Nummer unten ein.'
      : 'Die Kamera ließ sich nicht starten. Du kannst die Nummer unten eintippen.';
  }
}
async function lookupBarcode(code, meal) {
  const local = Object.values(S.foods).find((f) => f.code === code);
  if (local && hasNutr(local)) { openFoodSheet(local, { meal }); return; }
  try {
    const f = await offProduct(code);
    if (!f) { toast('Produkt nicht gefunden. Leg es einfach selbst an.'); openCustomFood({ prefill: { code }, meal }); return; }
    if (!hasNutr(f)) { openCustomFood({ prefill: f, meal }); return; }
    openFoodSheet(f, { meal });
  } catch (e) {
    toast('Keine Verbindung zu Open Food Facts. Bitte später erneut versuchen.');
    openCustomFood({ prefill: { code }, meal });
  }
}

/* ---------- Foods tab ---------- */
function renderFoods() {
  const custom = Object.values(S.foods).filter((f) => f.source === 'custom').sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const recent = S.recent.map((id) => S.foods[id]).filter((f) => f && f.source !== 'custom').slice(0, 30);
  $('#view').innerHTML = `
    <div class="topbar"><h1 class="left">Lebensmittel</h1>
      <button type="button" class="iconbtn" id="addCustom" aria-label="Eigenes Lebensmittel anlegen">${ICON.plus}</button></div>
    <h3 class="section-title">Eigene Lebensmittel</h3>
    ${custom.length ? `<ul class="listcard rows">${custom.map((f) => foodRow(f)).join('')}</ul>`
      : `<div class="card"><p class="hint">Hier landen Lebensmittel, die du selbst anlegst, etwa Gerichte von zuhause oder Produkte ohne Barcode.</p><div style="margin-top:12px"><button type="button" class="btn secondary" id="addCustom2">${ICON.plus} Lebensmittel anlegen</button></div></div>`}
    ${recent.length ? `<h3 class="section-title">Zuletzt aus Open Food Facts</h3><ul class="listcard rows">${recent.map((f) => foodRow(f)).join('')}</ul>` : ''}
    <p class="hint" style="margin:18px 4px 0">Produktdaten von Open Food Facts (openfoodfacts.org), lizenziert unter der Open Database License.</p>`;
  $('#addCustom').onclick = () => openCustomFood({});
  const a2 = $('#addCustom2'); if (a2) a2.onclick = () => openCustomFood({});
  $$('[data-food]').forEach((b) => (b.onclick = () => {
    const f = S.foods[b.dataset.food];
    if (!f) return;
    if (f.source === 'custom') openCustomFood({ edit: f });
    else openFoodSheet(f, { meal: 'snacks' });
  }));
}

/* ---------- Profile tab ---------- */
function renderProfile() {
  const p = S.profile || { sex: 'm', age: 40, height: 178, weight: 85, activity: 1.375, goal: -0.5, split: { p: 25, c: 45, f: 30 }, kcalOverride: null };
  const first = !S.profile;
  $('#view').innerHTML = `
    <div class="topbar"><h1 class="left">${first ? 'Willkommen bei Tagesteller' : 'Profil &amp; Ziel'}</h1></div>
    ${first ? '<p class="hint" style="margin:0 4px 14px">Gib ein paar Daten ein. Daraus berechnen wir deinen Tagesbedarf. Alles bleibt nur auf diesem Gerät gespeichert.</p>' : ''}
    <form id="pf" class="card stack" novalidate>
      <div class="field">Geschlecht
        <div class="seg" id="sexSeg"><button type="button" data-s="m" aria-pressed="${p.sex === 'm'}">Männlich</button><button type="button" data-s="w" aria-pressed="${p.sex === 'w'}">Weiblich</button></div>
      </div>
      <div class="grid3">
        <label class="field">Alter<input id="pf-age" inputmode="numeric" value="${esc(p.age)}"></label>
        <label class="field">Größe (cm)<input id="pf-height" inputmode="decimal" value="${esc(fmt(p.height, 1))}"></label>
        <label class="field">Gewicht (kg)<input id="pf-weight" inputmode="decimal" value="${esc(fmt(p.weight, 1))}"></label>
      </div>
      <label class="field">Aktivität im Alltag<select id="pf-act">${ACTIVITY.map((a) => `<option value="${a.v}"${a.v === p.activity ? ' selected' : ''}>${a.label}</option>`).join('')}</select></label>
      <label class="field">Dein Ziel<select id="pf-goal">${GOALS.map((g) => `<option value="${g.v}"${g.v === p.goal ? ' selected' : ''}>${g.label}</option>`).join('')}</select></label>
      <div id="pf-result"></div>
      <h3 class="section-title" style="margin:4px 0 -4px">Makro-Verteilung (% der Kalorien)</h3>
      <div class="grid3">
        <label class="field">Eiweiß<input id="pf-sp" inputmode="numeric" value="${p.split.p}"></label>
        <label class="field">Kohlenhydr.<input id="pf-sc" inputmode="numeric" value="${p.split.c}"></label>
        <label class="field">Fett<input id="pf-sf" inputmode="numeric" value="${p.split.f}"></label>
      </div>
      <label class="field">Eigenes Kalorienziel (optional, überschreibt die Berechnung)<input id="pf-override" inputmode="numeric" value="${p.kcalOverride ? esc(p.kcalOverride) : ''}" placeholder="leer lassen = berechnet"></label>
      <button class="btn block" type="submit">${first ? 'Los geht’s' : 'Speichern'}</button>
    </form>
    ${first ? '' : `
    <h3 class="section-title">Daten sichern</h3>
    <div class="card stack">
      <p class="hint">Deine Einträge liegen nur auf diesem iPhone. Mit einer Sicherung kannst du sie auf ein neues Gerät mitnehmen.</p>
      <div class="grid2">
        <button type="button" class="btn secondary" id="exportBtn">Sichern</button>
        <label class="btn secondary" for="importFile">Laden</label>
      </div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      <button type="button" class="btn danger" id="wipeBtn">Alle Daten löschen</button>
    </div>
    <p class="hint" style="margin:18px 4px 0">Die Berechnung nutzt die Mifflin-St-Jeor-Formel. Sie ist ein Schätzwert und ersetzt keine ärztliche Beratung.</p>`}`;

  let sex = p.sex;
  const form = $('#pf');
  const read = () => ({
    sex,
    age: Math.round(num($('#pf-age').value)),
    height: num($('#pf-height').value),
    weight: num($('#pf-weight').value),
    activity: Number($('#pf-act').value),
    goal: Number($('#pf-goal').value),
    split: { p: Math.round(num($('#pf-sp').value)), c: Math.round(num($('#pf-sc').value)), f: Math.round(num($('#pf-sf').value)) },
    kcalOverride: Number.isFinite(num($('#pf-override').value)) && num($('#pf-override').value) >= 800 ? Math.round(num($('#pf-override').value)) : null,
  });
  const valid = (d) => d.age >= 14 && d.age <= 100 && d.height >= 120 && d.height <= 230 && d.weight >= 35 && d.weight <= 300;
  const splitOk = (d) => [d.split.p, d.split.c, d.split.f].every(Number.isFinite) && d.split.p + d.split.c + d.split.f === 100;
  const updateResult = () => {
    const d = read();
    const box = $('#pf-result');
    if (!valid(d)) { box.innerHTML = '<p class="hint">Bitte Alter (14–100), Größe (120–230 cm) und Gewicht (35–300 kg) eingeben.</p>'; return; }
    if (!splitOk(d)) d.split = { p: 25, c: 45, f: 30 };
    const g = calcGoals(d);
    box.innerHTML = `<div class="result num">
      <span class="sub">Dein Tagesziel</span>
      <span class="big">${fmt(g.kcal)} kcal</span>
      <span class="sub">Grundumsatz ${fmt(g.bmr)} kcal · Gesamtbedarf ${fmt(g.tdee)} kcal${d.kcalOverride ? ' · eigenes Ziel aktiv' : ''}</span>
      <span class="sub">${fmt(g.p)} g Eiweiß · ${fmt(g.c)} g Kohlenhydrate · ${fmt(g.f)} g Fett</span>
      ${g.floored ? `<span class="sub">Das Ziel wurde auf das empfohlene Minimum von ${fmt(g.kcal)} kcal angehoben.</span>` : ''}
    </div>`;
  };
  $$('#sexSeg button').forEach((b) => (b.onclick = () => {
    sex = b.dataset.s;
    $$('#sexSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    updateResult();
  }));
  form.addEventListener('input', updateResult);
  form.addEventListener('change', updateResult);
  form.onsubmit = (e) => {
    e.preventDefault();
    const d = read();
    if (!valid(d)) { toast('Bitte Alter, Größe und Gewicht prüfen.'); return; }
    if (!splitOk(d)) { toast('Die drei Prozentwerte müssen zusammen 100 ergeben.'); return; }
    const wasFirst = !S.profile;
    S.profile = d;
    save();
    if (wasFirst) { UI.tab = 'diary'; render(); toast('Profil gespeichert. Viel Erfolg!'); }
    else { toast('Gespeichert'); updateResult(); }
  };
  updateResult();

  if (!first) {
    $('#exportBtn').onclick = () => {
      const blob = new Blob([JSON.stringify({ app: 'tagesteller', version: 1, exportedAt: new Date().toISOString(), data: S }, null, 1)], { type: 'application/json' });
      const file = new File([blob], `tagesteller-sicherung-${dateKey(new Date())}.json`, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Tagesteller-Sicherung' }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = file.name;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    };
    $('#importFile').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const obj = JSON.parse(await file.text());
        const data = obj && obj.app === 'tagesteller' ? obj.data : null;
        if (!data || typeof data !== 'object' || !data.diary) throw new Error('bad');
        if (!confirm('Sicherung laden? Die aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
        S = Object.assign(blank(), data);
        save(); render(); toast('Sicherung geladen');
      } catch (err) { toast('Diese Datei ist keine gültige Tagesteller-Sicherung.'); }
      e.target.value = '';
    };
    $('#wipeBtn').onclick = () => {
      if (!confirm('Wirklich alle Einträge, Lebensmittel und das Profil löschen? Das lässt sich nicht rückgängig machen.')) return;
      S = blank(); save(); UI.tab = 'profile'; render(); toast('Alle Daten gelöscht');
    };
  }
}

/* ---------- Install-Hinweis (nur im Browser, nicht in der installierten App) ---------- */
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function installHint() {
  if (isStandalone()) return '';
  return `<section class="install card">
    <b>Noch nicht installiert</b>
    <p class="hint">So kommt Tagesteller auf deinen Home-Bildschirm: In Safari unten rechts auf die drei Punkte <b>•••</b> tippen, dann <b>Teilen</b>, dann <b>Zum Home-Bildschirm</b> und <b>Hinzufügen</b>. Siehst du die Safari-Leiste nicht, ziehe die Seite kurz nach unten.</p>
  </section>`;
}

/* ---------- Boot ---------- */
render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Wenn die App über Nacht offen bleibt: beim Zurückkehren auf "Heute" springen
let lastToday = dateKey(new Date());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = dateKey(new Date());
  if (now !== lastToday) { if (UI.day === lastToday) UI.day = now; lastToday = now; if (UI.tab === 'diary' && !sheets.length) render(); }
});
