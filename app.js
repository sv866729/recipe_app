'use strict';
/* Everything is stored in this browser with IndexedDB:
     recipes  one record per recipe
     photos   { id, type, full, thumb }  resized copies, as bytes
     kv       what is in the kitchen, the shopping list, backup dates, an unfinished form */

/* ---------- storage ---------- */
let db;
const openDb = () => new Promise((ok, no) => {
  const q = indexedDB.open('recipe-app', 1);
  q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('recipes', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }); d.createObjectStore('kv'); };
  q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); ok(q.result); };
  q.onerror = () => no(q.error);
});
const ask = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
const store = (name) => db.transaction(name).objectStore(name);
// Runs fn in one transaction over every store: it all saves, or none of it does.
const write = (fn) => new Promise((ok, no) => {
  const t = db.transaction(['recipes', 'photos', 'kv'], 'readwrite');
  t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('Not saved'));
  fn({ recipes: t.objectStore('recipes'), photos: t.objectStore('photos'), kv: t.objectStore('kv') });
});

const recipes = new Map(), thumbs = new Map();
let S = { have: [], list: { ids: [], got: {}, out: {}, extra: [] }, backup: { last: null, asked: null, changed: 0 }, started: false, tipOff: false, timers: [], aisles: {}, mine: {}, ring: 'app', apart: [] };
const ui = { cat: 'All', q: '', side: 'I', ticks: {}, pick: null, scroll: {}, quick: false, tags: [], make: false, groups: {} };
let route = [''], formState = null, fullUrl = null, shareLink = null, shared = null, backupFile = null, seq = 0;

const saveState = (tx) => { const v = structuredClone(S); return tx ? tx.kv.put(v, 'state') : write((t) => t.kv.put(v, 'state')).catch(failed); };
const failed = (e) => { console.error(e); toast(e && e.name === 'QuotaExceededError' ? 'This device is out of space, so that was not saved.' : 'That could not be saved. Please try again.'); };
const changed = (tx) => { S.backup.changed++; saveState(tx); };

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const asDate = (s) => new Date(s + 'T12:00:00');
const short = (s) => asDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(s.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) });
const DAY = 864e5;
const isPhone = /iPhone|iPod/.test(navigator.userAgent);
const isApple = isPhone || /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Tags go on top of the section, as many as she likes. These are offered first, and she can type her own.
const TAGS = ['Vegan', 'Vegetarian', 'Daniel fast', 'Gluten free', 'Dairy free', 'Nut free', 'Low carb', 'Kid friendly', 'Freezer friendly'];
const lowTag = Kitchen.tagKey;
const usedTags = () => { const m = new Map(); for (const r of recipes.values()) for (const t of r.tags || []) if (!m.has(lowTag(t))) m.set(lowTag(t), t); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
const tidyTag = (t) => { t = t.replace(/[,#\s]+/g, ' ').trim().slice(0, 30).trim(); const known = [...usedTags(), ...TAGS]; return known.find((x) => lowTag(x) === lowTag(t)) || known.find((x) => t && Kitchen.tagNear(x, t)) || t.charAt(0).toUpperCase() + t.slice(1); };
const joinTags = (...L) => [...new Map(L.flat().filter(Boolean).map((t) => [lowTag(t), t])).values()];
const SECTIONS = { Dinner: 'yellow', Soup: 'red', Breakfast: 'pink', Sides: 'green', Dessert: 'blue', Other: 'white' };
const color = (r) => SECTIONS[r.section] || 'white';
const ICON = {
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>', fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9 6v1.5M9 13v3"/>',
  cart: '<path d="M3 4h3l2 11h10l2-8H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', tag: '<path d="M4 4h8l8 8-8 8-8-8zM8.5 8.5v.01"/>', dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', save: '<path d="M12 4v11M8 11l4 4 4-4M5 19h14"/>', left: '<path d="M15 5l-7 7 7 7"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', share: '<path d="M12 15V4M8 7l4-4 4 4M6 11H5v9h14v-9h-1"/>', clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>', pause: '<path d="M9 6v12M15 6v12"/>', play: '<path d="M8 5l11 7-11 7z"/>',
  help: '<path d="M8.5 9a3.5 3.5 0 1 1 5.2 3.1c-1.200.7-1.7 1.3-1.7 2.7M12 18.5v.01"/>', star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  heart: '<path d="M12 20s-8-5-8-11a4.4 4.4 0 0 1 8-2.6A4.4 4.4 0 0 1 20 9c0 6-8 11-8 11z"/>',
};
const ic = (n, c = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${c && ` class="${c}"`}>${ICON[n]}</svg>`;
const sq = (label, icon, act, c = '', extra = '') => `<button type="button" class="sq ${c}" data-act="${act}" aria-label="${label}" ${extra}>${ic(icon)}</button>`;

function ago(s) {
  const n = Math.round((asDate(today()) - asDate(s)) / DAY);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? n + ' days ago' : n < 60 ? Math.floor(n / 7) + ' weeks ago' : n < 730 ? Math.floor(n / 30.4) + ' months ago' : Math.floor(n / 365) + ' years ago';
}
const lastMade = (r) => (r.made.length ? 'Made ' + ago(r.made[0].date) : 'Not made yet');
// Versions of a recipe are recipes of their own that share a group, oldest first.
const versions = (r) => (r.group ? [...recipes.values()].filter((x) => x.group === r.group).sort((a, b) => a.created - b.created) : [r]);
// The version that opens from the recipes screen: the one she chose, or else the oldest.
const mainOf = (V) => V.filter((v) => v.main).sort((a, b) => b.updated - a.updated)[0] || V[0];
const title = (r) => (r.version && versions(r).length > 1 ? `${r.name} (${r.version})` : r.name);
const isStarterPhoto = (id) => Object.hasOwn(STARTER_PHOTOS, id);
// Each version shows only its own photo.
const cover = (r) => r.photo || r.made.find((m) => m.photo)?.photo || (isStarterPhoto(r.id) ? r.id : null);
// Her own photos come from storage. The ones that came with the app are ordinary files.
const photoUrl = (id) => thumbs.get(id) || (id && Object.hasOwn(STARTER_PHOTOS, id) ? `photos/${id.slice(8)}.jpg` : '');
const pic = (id, alt = '') => (photoUrl(id) ? `<img src="${photoUrl(id)}" loading="lazy" alt="${esc(alt)}">` : '');
const sorted = () => [...recipes.values()].sort((a, b) => b.created - a.created || a.name.localeCompare(b.name));
const listed = () => S.list.ids.map((id) => recipes.get(id)).filter(Boolean);

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3500); }
function sheet(html) { const d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
const closeSheet = () => { const d = $('#dlg'); if (d.open) d.close(); };
const confirmSheet = (title, text, yes, no = 'Keep it') => new Promise((ok) => {
  sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="stack" style="margin-top:18px"><button class="btn red" value="1">${esc(yes)}</button><button class="btn">${esc(no)}</button></div>`);
  const d = $('#dlg'); let v = false;
  d.querySelectorAll('button').forEach((b) => { b.onclick = () => { v = b.value === '1'; d.close(); }; });
  // Closing is reported a moment late, so ignore the report from a box that was open just before this one.
  const closed = () => { if (d.open) return; d.removeEventListener('close', closed); ok(v); };
  d.addEventListener('close', closed);
});

/* ---------- photos ---------- */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const at = async (max, q) => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); c.width = c.height = 0;
      if (!b) throw new Error('No image'); return b.arrayBuffer();
    };
    return { id: uid(), type: 'image/jpeg', full: await at(1200, 0.82), thumb: await at(480, 0.78) };
  } finally { URL.revokeObjectURL(url); }
}
const addThumb = (p) => { if (!thumbs.has(p.id)) thumbs.set(p.id, URL.createObjectURL(new Blob([p.thumb], { type: p.type }))); };
const dropThumb = (id) => { if (thumbs.has(id)) { URL.revokeObjectURL(thumbs.get(id)); thumbs.delete(id); } };
const photoIds = (r) => [r.photo, ...r.made.map((m) => m.photo)].filter(Boolean);
async function pickPhoto(input) {
  const f = input.files[0]; input.value = '';
  if (!f) return null;
  try { return await shrink(f); } catch (e) { console.error(e); toast('That photo could not be opened. Try a different one.'); return null; }
}
const photoButtons = (act) => `<label class="btn yellow cam">${ic('cam')}Take photo<input class="sr" type="file" accept="image/*" capture="environment" data-file="${act}"></label><label class="btn white">Choose photo<input class="sr" type="file" accept="image/*" data-file="${act}"></label>`;

// Save a recipe with any new photos, and clear out photos nothing uses any more.
async function saveRecipe(next, newPhotos = [], others = []) {
  const old = recipes.get(next.id), keep = new Set(photoIds(next)), gone = old ? photoIds(old).filter((id) => !keep.has(id)) : [];
  next.updated = Date.now(); others.forEach((o) => { o.updated = next.updated; });
  await write((t) => { newPhotos.forEach((p) => t.photos.put(p)); gone.forEach((id) => t.photos.delete(id)); t.recipes.put(next); others.forEach((o) => t.recipes.put(o)); changed(t); });
  newPhotos.forEach(addThumb); gone.forEach(dropThumb); recipes.set(next.id, next); others.forEach((o) => recipes.set(o.id, o));
}

/* ---------- screens ---------- */
const go = (h) => { if (location.hash === '#/' + h) render(); else location.hash = '#/' + h; };
const back = () => { if (history.state?.in) history.back(); else go(''); };
const SCREENS = { '': home, r: recipePage, have: havePage, pick: pickPage, list: listPage, add: formPage, edit: formPage, backup: backupPage, s: sharedPage };

function render(keep) {
  const v = $('#view'), y = scrollY;
  route = location.hash.replace(/^#\/?/, '').split('/').map((p) => { try { return decodeURIComponent(p); } catch { return ''; } });
  const [name, id] = route;
  if (fullUrl && !(keep && name === 'r')) { URL.revokeObjectURL(fullUrl.url); fullUrl = null; }
  if (!SCREENS[name] || ((name === 'r' || name === 'edit') && !recipes.has(id))) { history.replaceState(null, '', '#/'); route = ['']; return render(); }
  if (name !== 'pick') ui.pick = null;
  if (name !== 'add' && name !== 'edit') formState = null;
  v.innerHTML = SCREENS[name](id);
  drawNav(name);
  document.title = name === 'r' ? title(recipes.get(id)) : "What's cooking";
  scrollTo(0, keep === true ? y : (ui.scroll[location.hash] && keep === 'back' ? ui.scroll[location.hash] : 0));
  if (name === 'r') { loadFull(recipes.get(id)); if (isPhone) prepareLink(recipes.get(id)); }
  if (name === 'backup') prepareBackup();
  if (name === '' && !tour && firstTime()) startTour();
  if (S.timers.length) tickTimers();
  if (name === 'add' || name === 'edit') document.querySelectorAll('.rows').forEach((b) => syncRows(b, false));
}
function drawNav(name) {
  const n = $('#nav');
  n.className = name === 'pick' ? 'pickbar' : '';
  if (name === 'pick') { n.innerHTML = `<span class="big">${ui.pick.size} picked</span><button class="btn black" data-act="makeList">Make my list</button>`; return; }
  const on = { '': '', r: '', edit: '', backup: '', have: 'have', list: 'list', add: 'add', s: null }[name];
  n.innerHTML = [['', 'Recipes', 'book'], ['have', 'Pantry', 'fridge'], ['list', 'Shopping', 'cart'], ['add', 'Add', 'plus']]
    .map(([h, t, i]) => `<a href="#/${h}"${h === on ? ' aria-current="page"' : ''}>${ic(i)}${t}</a>`).join('');
}

function home() {
  const used = new Set([...recipes.values()].map((r) => r.section)), fav = [...recipes.values()].some((r) => r.fav);
  const cats = ['All', ...(fav ? ['Favorites'] : []), ...Object.keys(SECTIONS).filter((s) => used.has(s))];
  if (!cats.includes(ui.cat)) ui.cat = 'All';
  const tags = usedTags(); ui.tags = ui.tags.filter((t) => tags.includes(t));
  const tip = isApple && !installed && !S.tipOff ? `<div class="tip"><div><b>Put this on your Home Screen first.</b> Tap Share in Safari, then Add to Home Screen, and open it from there. Safari can clear recipes you add here.</div><button data-act="tipOff" aria-label="Hide this tip">${ic('x')}</button></div>` : '';
  return `<div class="top"><div class="title"><h1>What's<br> cooking</h1><div class="pair">${sq('Show me around', 'help', 'tour', 'white')}${sq('Back up or restore', 'save', 'backup', 'pink')}</div></div>
    <div class="row"><input id="q" type="search" value="${esc(ui.q)}" placeholder="Name or ingredient" aria-label="Search recipes" autocomplete="off" enterkeyhint="search">${sq('Pick recipes to shop for', 'cart', 'pick', 'blue')}</div>
    <div class="chips" role="group" aria-label="Sections">${cats.map((c) => `<button class="chip ${SECTIONS[c] || ''}" data-act="cat" data-v="${c}" aria-pressed="${c === ui.cat}">${c}</button>`).join('')}</div>${tags.length ? `<div class="chips tagbar" role="group" aria-label="Tags">${tags.map((t) => `<button class="chip" data-act="tagFilter" data-v="${esc(t)}" aria-pressed="${ui.tags.includes(t)}">${ic('tag')}${esc(t)}</button>`).join('')}</div>` : ''}</div>${tip}
    <div id="cards">${cards()}</div>`;
}
function cards() {
  const fits = (r) => (ui.cat === 'All' || (ui.cat === 'Favorites' ? r.fav : r.section === ui.cat)) && ui.tags.every((t) => (r.tags || []).some((x) => lowTag(x) === lowTag(t))) && Kitchen.finds(ui.q, `${r.name} ${r.version || ''} ${(r.tags || []).join(' ')} ${r.ingredients.join(' ')}`);
  // One card per recipe. It opens the default version, or the first one that fits the search.
  const seen = new Set(), L = sorted().filter((r) => fits(r) && !(r.group && (seen.has(r.group) || !seen.add(r.group)))).map((r) => { const V = versions(r), m = mainOf(V); return fits(m) ? m : V.find(fits); });
  if (!L.length) return `<div class="empty stack">${recipes.size ? '<p>No recipes match that.</p>' : `<p>No recipes yet.</p><a class="btn red" href="#/add">${ic('plus')}Add a recipe</a>`}</div>`;
  const card = (r) => { const p = pic(cover(r)), V = versions(r), last = V.map((v) => v.made[0]).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 1); return `<a class="card ${color(r)} ${p ? '' : 'bare'}" href="#/r/${esc(r.id)}">${p}${V.some((v) => v.fav) ? ic('heart', 'fav') : ''}<span class="t"><span class="big">${esc(r.name)}</span><small><b>${V.length > 1 ? V.length + ' versions' : esc(r.time)}</b>${lastMade({ made: last })}</small></span></a>`; };
  return `<div class="cards">${L.map(card).join('')}</div>`;
}

const ingLine = (l) => { const { amount, name } = Kitchen.split(l); return `${amount ? `<b>${esc(amount)}</b> ` : ''}${esc(name)}`; };
const optTag = (o) => (o ? '<em>Optional</em>' : '');
function recipePage(id) {
  const V = versions(recipes.get(id)), r = recipes.get(id), p = cover(r), mine = r.photo || r.made.some((m) => m.photo), I = ui.side === 'I', done = ui.ticks[id + ui.side] || new Set();
  const tools = `<div class="tools">${sq('Back', 'left', 'back')}${isPhone && navigator.share ? sq('Share recipe', 'share', 'shareRecipe') : ''}${sq(r.fav ? 'Remove from favorites' : 'Add to favorites', 'heart', 'fav', r.fav ? 'fillheart' : '')}${sq('Edit recipe', 'edit', 'edit')}</div>`;
  const lines = (I ? r.ingredients : r.steps).map((t, i) => `<button class="line ${done.has(i) ? 'done' : ''}" data-act="tick" data-i="${i}" aria-pressed="${done.has(i)}">${I ? `<i>${ic('check')}</i>` : `<b class="n">${i + 1}</b>`}<span>${I ? ingLine(t) : esc(Kitchen.step(t).text)}</span>${optTag((I ? Kitchen.split(t) : Kitchen.step(t)).optional)}</button>${I ? '' : stepTimers(r, t, i)}`).join('');
  return `<div class="recipe"><div>
    ${p ? `<div class="hero"><img id="full" src="${fullUrl?.id === p ? fullUrl.url : photoUrl(p)}" alt="Photo of ${esc(r.name)}">${tools}</div>
    <div class="name ${color(r)}"><h1>${esc(r.name)}</h1>${facts(r) ? `<p>${facts(r)}</p>` : ''}</div>` : poster(r, tools)}
    ${r.tags?.length ? `<div class="tagrow" role="group" aria-label="Tags">${r.tags.map((t) => `<button class="chip" data-act="tagGo" data-v="${esc(t)}">${ic('tag')}${esc(t)}</button>`).join('')}</div>` : ''}
    ${V.length > 1 ? `<div class="vers" role="group" aria-label="Versions">${V.map((v) => `<button class="chip" data-act="version" data-id="${esc(v.id)}" aria-pressed="${v === r}">${v === mainOf(V) ? ic('star', 'main') : ''}${esc(v.version || 'Original')}${v === mainOf(V) ? '<span class="sr"> (default)</span>' : ''}</button>`).join('')}<button class="chip add" data-act="versionSheet" aria-label="Add a version">${ic('plus')}</button>${r === mainOf(V) ? '<p>This is the default. It opens first.</p>' : '<button class="link" data-act="setMain">Set as default</button>'}</div>` : ''}
    ${r.note ? `<div class="note ${color(r) === 'yellow' ? 'white' : 'yellow'}"><b>Next time:</b> ${esc(r.note)}</div>` : ''}
    </div><div class="wrap">
    <div class="seg"><button data-act="side" data-v="I" aria-pressed="${I}">Ingredients</button><button data-act="side" data-v="S" aria-pressed="${!I}">Steps</button></div>
    ${lines || `<p style="padding:16px 0">No ${I ? 'ingredients' : 'steps'} written down yet.</p>`}
    <form class="row addline" data-form="addLine">${I ? '<input id="addAmt" data-guess class="amt" type="text" placeholder="Amount" aria-label="Amount" autocomplete="off" enterkeyhint="next">' : ''}<input id="addLine" ${I ? 'data-guess ' : ''}type="text" placeholder="${I ? 'Ingredient' : 'Add a step'}" aria-label="${I ? 'Add an ingredient' : 'Add a step'}" autocomplete="off" enterkeyhint="done"><button class="sq" aria-label="Add">${ic('plus')}</button></form><div class="guesses"></div>
    ${I ? '' : `<button class="btn" style="width:calc(100% - 5px);margin-top:14px" data-act="timerSheet">${ic('clock')}Set a timer</button>`}
    <h2>${r.made.length ? `Made ${r.made.length} time${r.made.length > 1 ? 's' : ''}` : 'Not made yet'}</h2>
    ${r.made.length ? `<div class="log">${r.made.map((m) => `<button data-act="log" data-id="${esc(m.id)}" aria-label="Made ${short(m.date)}">${pic(m.photo) || `<span class="none">${ic('cam')}</span>`}${short(m.date)}</button>`).join('')}</div>` : ''}
    <div class="acts"><button class="btn red" data-act="made">${ic('cam')}I made this</button>${mine ? '' : `<label class="btn">${p ? 'Use my own photo' : 'Add a photo'}<input class="sr" type="file" accept="image/*" data-file="cover"></label>`}<button class="btn blue" data-act="shopThis">${ic('cart')}${S.list.ids.includes(id) ? 'On your shopping list' : 'Shop for this'}</button>${V.length > 1 ? '' : `<button class="btn" data-act="versionSheet">${ic('plus')}Add a version</button>`}<button class="btn" data-act="mergeSheet">Merge with another recipe</button>${V.length > 1 ? '<button class="link" data-act="splitOff">Make this version its own recipe</button>' : ''}</div>
    ${isStarterPhoto(p) ? `<p class="credit">Photo by <a href="${esc(STARTER_PHOTOS[p][1])}" target="_blank" rel="noopener">${esc(STARTER_PHOTOS[p][0])}</a>, <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener">CC BY 2.0</a>, resized</p>` : ''}
  </div></div>`;
}
async function loadFull(r) {
  const id = cover(r), n = ++seq;
  if (!id || isStarterPhoto(id) || fullUrl?.id === id) return;
  const p = await ask(store('photos').get(id)).catch(() => null);
  if (!p || n !== seq || route[0] !== 'r') return;
  const blob = new Blob([p.full], { type: p.type });
  if (fullUrl) URL.revokeObjectURL(fullUrl.url);
  fullUrl = { id, url: URL.createObjectURL(blob) };
  const img = $('#full'); if (img) img.src = fullUrl.url;
}

/* ---------- sharing: the whole recipe travels inside the link, after the #, so no server ever sees it ---------- */
const toUrl = async (buf) => (await b64(buf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const MAX_SHARED = 200000;
async function squeeze(bytes, Kind) {
  const reader = new Blob([bytes]).stream().pipeThrough(new Kind('deflate-raw')).getReader(), parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_SHARED) { reader.cancel(); throw new Error('Too big'); } parts.push(value); }
  return new Blob(parts).arrayBuffer();
}
async function makeLink(r) {
  const bytes = new TextEncoder().encode(JSON.stringify([1, title(r), r.section, r.serves, r.time, r.ingredients, r.steps, ...(r.tags?.length ? [r.tags] : [])]));
  const code = typeof CompressionStream === 'function' ? 'z' + await toUrl(await squeeze(bytes, CompressionStream)) : 'j' + await toUrl(bytes);
  return location.origin + location.pathname + '#/s/' + code;
}
async function readLink(code) {
  if (code.length > MAX_SHARED) throw new Error('Too big');
  const raw = unb64(code.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
  if (code[0] === 'z' && typeof DecompressionStream !== 'function') throw new Error('Old browser');
  const [v, name, section, serves, time, ing, steps, tags] = JSON.parse(new TextDecoder().decode(code[0] === 'z' ? await squeeze(raw, DecompressionStream) : raw));
  const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : ''), strs = (x) => (Array.isArray(x) ? x.filter((l) => typeof l === 'string' && l.trim()).slice(0, 300) : []);
  if (v !== 1 || !str(name, 200).trim()) throw new Error('Not a recipe');
  return { name: str(name, 200), section: Object.hasOwn(SECTIONS, section) ? section : 'Other', serves: str(serves, 120), time: str(time, 120), ingredients: strs(ing), steps: strs(steps), note: '', ...(strs(tags).length && { tags: strs(tags).slice(0, 40).map((t) => t.slice(0, 30)) }) };
}
// Made ahead of the tap: iPhone only opens the share sheet straight from one.
async function prepareLink(r) { shareLink = null; const url = await makeLink(r).catch(() => null); if (route[0] === 'r' && route[1] === r.id) shareLink = url; }
async function shareRecipe(r) {
  if (!shareLink) return toast('Just a second, then tap Share again.');
  try { await navigator.share({ title: title(r), text: title(r), url: shareLink }); } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not open. Please try again.'); }
}
function sharedPage(code) {
  if (shared?.code !== code) {
    shared = { code };
    readLink(code).then((r) => { shared = { code, r }; }, (e) => { console.error(e); shared = { code, bad: true }; }).then(() => { if (route[0] === 's' && route[1] === code) render(); });
    return '<div class="empty">Opening the recipe</div>';
  }
  if (shared.bad) return '<div class="empty stack"><h1 style="font-size:36px">This link does not work</h1><p>Part of it may have been cut off. Ask for it to be sent again.</p><a class="btn yellow" href="#/">Go to my recipes</a></div>';
  if (!shared.r) return '<div class="empty">Opening the recipe</div>';
  const r = shared.r, L = (t, a, tag) => (a.length ? `<h2>${t}</h2>${a.map((l, i) => `<div class="line" style="cursor:auto">${tag ? `<b class="n">${i + 1}</b>` : ''}<span>${tag ? esc(Kitchen.step(l).text) : ingLine(l)}</span>${optTag((tag ? Kitchen.step(l) : Kitchen.split(l)).optional)}</div>`).join('')}` : '');
  return `<div class="recipe"><div>${poster(r, '<p class="sent">Someone shared a recipe with you</p>')}
    <div class="wrap"><div class="acts"><button class="btn yellow" data-act="keep">${ic('plus')}Save to my recipes</button>${isApple && !installed ? '<button class="btn" data-act="copyLink">Copy link</button><p style="font-size:15px">Already have this app on your Home Screen? Copy the link, open the app, tap Add, and paste it there.</p>' : ''}</div></div></div>
    <div class="wrap">${L('Ingredients', r.ingredients)}${L('Steps', r.steps, true)}</div></div>`;
}
const facts = (r) => esc([r.serves && (/^\d/.test(r.serves) && /[a-z]/i.test(r.serves) ? 'Makes ' : 'Serves ') + r.serves, r.time].filter(Boolean).join(', '));
// With no photo, the name itself is the picture: as large as its longest word allows.
function poster(r, top) {
  const longest = Math.max(...r.name.split(/[\s-]+/).map((w) => w.length), 4), max = r.name.length > 34 ? 52 : r.name.length > 20 ? 66 : 84;
  return `<div class="poster ${color(r)}">${top}<h1 style="font-size:min(${max}px, calc((100cqw - 36px) / ${(longest * 0.68).toFixed(2)}))">${esc(r.name)}</h1>${facts(r) ? `<p>${facts(r)}</p>` : ''}</div>`;
}

// Every ingredient the app knows, once each: the everyday lists first, then what her recipes use.
function knownNames() {
  const all = new Map(), add = (n) => { const k = Kitchen.keyOf(n); if (k && n.length < 40 && !all.has(k)) all.set(k, n.toLowerCase()); };
  Object.values(pantry()).flat().forEach(add);
  for (const r of recipes.values()) for (const l of r.ingredients) add(Kitchen.parse(l).name);
  return all;
}
/* Ingredients she adds are kept for good in S.mine as { key: { name, group } }, in the group she picks.
   The group also decides the store section on the shopping list. */
const GROUPS = [...Object.keys(COMMON), 'Other'];
const STORE = { Vegetables: 'Produce', Fruit: 'Produce', 'Fresh herbs': 'Produce', Meat: 'Meat and fish', 'Fish and seafood': 'Meat and fish', 'Dairy and eggs': 'Dairy and eggs', 'Bread and tortillas': 'Bread and tortillas', Frozen: 'Frozen', Other: 'Everything else' };
const storeOf = (g) => STORE[g] || 'Pantry';
const BUILT_IN = new Set(Object.values(COMMON).flat().map(Kitchen.keyOf));
const ownIn = (g) => Object.values(S.mine).filter((x) => x.group === g).map((x) => x.name);
const pantry = () => Object.fromEntries(GROUPS.map((g) => [g, [...ownIn(g).sort(), ...(COMMON[g] || [])]]));
const nameOf = (l) => Kitchen.parse(l).name.toLowerCase();
const isNew = (n) => { const k = Kitchen.keyOf(n); return !!k && n.length < 40 && !BUILT_IN.has(k) && !Object.hasOwn(S.mine, k); };
// A likely group: the one holding a similar ingredient, or else the first that shares its store section.
function guessGroup(n) {
  const t = Kitchen.tokens(n), a = Kitchen.shopping([{ name: '', ingredients: ['\t' + n] }], [], S.aisles)[0]?.aisle;
  const near = Object.entries(COMMON).find(([g, items]) => storeOf(g) === a && items.some((i) => Kitchen.tokens(i).at(-1) === t.at(-1)));
  return near ? near[0] : a && !['Everything else', 'Pantry'].includes(a) ? GROUPS.find((g) => storeOf(g) === a) : null;
}
function askGroup(n, now, no) {
  return new Promise((ok) => {
    const g0 = now || guessGroup(n);
    sheet(`<h2>Where does ${esc(n)} go?</h2><p>${now ? 'Pick a new section.' : `It stays in your ingredients for good.${g0 ? ' My guess is in yellow.' : ''}`}</p><div class="wrapchips places2" role="group" aria-label="Section">${GROUPS.map((g) => `<button class="chip ${g === g0 ? 'yellow' : ''}" value="${esc(g)}">${esc(g)}</button>`).join('')}</div><button class="btn" style="margin-top:18px">${no}</button>`);
    const d = $('#dlg'); let v = null; d.querySelectorAll('button').forEach((b) => { b.onclick = () => { v = b.value || null; d.close(); }; });
    const closed = () => { if (d.open) return; d.removeEventListener('close', closed); ok(v); }; d.addEventListener('close', closed);
  });
}
function keepOwn(n, group) { const k = Kitchen.keyOf(n); S.mine[k] = { name: n, group }; S.aisles[k] = storeOf(group); ui.groups[group] = true; guessNames = null; saveState(); }
// Ask about each ingredient the app has not seen before. Saying no stops asking.
async function askNew(names) {
  const fresh = [...new Map(names.filter(isNew).map((n) => [Kitchen.keyOf(n), n])).values()]; let kept = 0;
  for (const [i, n] of fresh.entries()) { const g = await askGroup(n, null, i < fresh.length - 1 ? 'Skip these' : 'Just this once'); if (!g) break; keepOwn(n, g); kept++; }
  if (kept) toast(kept > 1 ? `${kept} ingredients saved` : `Saved to ${S.mine[Kitchen.keyOf(fresh[0])].group}`);
  return kept;
}
function ownSheet() {
  const L = Object.entries(S.mine).sort((a, b) => a[1].name.localeCompare(b[1].name)); if (!L.length) return closeSheet();
  sheet(`<h2>Your ingredients</h2><p>Tap one to change its section.</p><div class="places">${L.map(([k, x]) => `<div class="buy"><button class="line" data-act="ownMove" data-k="${esc(k)}"><span>${esc(x.name)}</span><em>${esc(x.group)}</em></button><button class="dots" data-act="ownDrop" data-k="${esc(k)}" aria-label="Remove ${esc(x.name)}">${ic('x')}</button></div>`).join('')}</div><button class="btn" data-act="closeSheet" style="margin-top:18px">Done</button>`);
}
const hasIt = (n) => S.have.some((h) => Kitchen.keyOf(h) === Kitchen.keyOf(n));
// The pantry only says that she has something, never how much: "2 onions" is kept as "onions". "2% milk" and "7up" are names.
const noAmount = (n) => { const { amount, name } = Kitchen.split(n); return amount && /^[a-z]/i.test(name) && n.trim().startsWith(amount + ' ') ? name : n.trim(); };
function addHave(n) { n = noAmount(n).toLowerCase(); if (n && !hasIt(n)) S.have.push(n); }
const pantryName = (i) => (i.key?.startsWith('canned ') && !/^canned /i.test(i.name) ? 'canned ' + i.name : i.name);
// Guesses sit under the box being typed in. Tapping one uses the name already known, so near-copies don't pile up.
let guessNames = null;
const guessBox = (t) => (t.closest('.item') ? $('.guesses', t.closest('.item')) : t.closest('form').nextElementSibling);
function clearGuesses(keep) { document.querySelectorAll('.guesses').forEach((g) => { if (g !== keep && g.innerHTML) g.innerHTML = ''; }); }
const isAmt = (t) => 'amt' in t.dataset || t.id === 'addAmt';
const AMT_HELP = 'Use a number, a measurement like cup, tbsp, lb or can, or both.';
// Tidy the amount when she leaves the box, and say so if it is not a measurement the app knows.
function checkAmt(t, el) {
  const m = Kitchen.measure(t.value), why = el && $('.why', el); if (m !== null && m !== t.value) t.value = m;
  if (el) { why.hidden = m !== null; t.setAttribute('aria-invalid', m === null); }
  return m !== null;
}
function guess(t) {
  if (isAmt(t)) {
    const box = guessBox(t); clearGuesses(box);
    box.innerHTML = Kitchen.measures(t.value).map((n) => `<button type="button" class="chip yellow" data-act="useAmt" data-v="${esc(n)}">${esc(n)}</button>`).join('');
    return;
  }
  const box = guessBox(t), q = Kitchen.split(t.value.replace(/\t/g, ' ')).name.replace(/,.*$/, '').trim(); guessNames ??= [...knownNames().values()];
  const L = t.value.includes(',') ? [] : Kitchen.suggest(q, guessNames).filter((n) => n !== t.value.trim() && !(t.id === 'have' && hasIt(n)));
  clearGuesses(box);
  box.innerHTML = L.map((n) => `<button type="button" class="chip blue" data-act="useGuess" data-v="${esc(n)}">${esc(n)}</button>`).join('');
}

function havePage() {
  // Ingredients from her own recipes that the everyday lists don't already cover.
  const known = Object.values(pantry()).flat().map(Kitchen.tokens), mine = new Map();
  for (const r of recipes.values()) if (r.updated) for (const l of r.ingredients) { const it = Kitchen.parse(l); if (it.key && it.name.length < 40 && !mine.has(it.key) && !Kitchen.isStaple(it) && !known.some((t) => Kitchen.same(t, it.tokens))) mine.set(it.key, it.name.toLowerCase()); }
  const quick = Object.entries({ ...(mine.size && { 'From your recipes': [...mine.values()].sort() }), ...pantry() }).map(([g, items]) => { const left = items.filter((i) => !hasIt(i)); return left.length ? `<details class="sub" data-g="${esc(g)}" ${ui.groups[g] ? 'open' : ''}><summary>${esc(g)}<small>${left.length}</small></summary><div class="wrapchips">${left.map((i) => `<button class="chip" data-act="haveAdd" data-v="${esc(i)}">${ic('plus')}${esc(i)}</button>`).join('')}</div></details>` : ''; }).join('');
  const found = [...recipes.values()].map((r) => ({ r, ...Kitchen.match(r, S.have) })).filter((f) => f.hit.length).sort((a, b) => a.need.length - b.need.length || b.hit.length - a.hit.length || a.r.name.localeCompare(b.r.name));
  const ready = found.filter((f) => !f.need.length).length, make = ui.make;
  const top = `<div class="head blue"><h1>${make ? 'What can I make?' : 'My pantry'}</h1></div>
    <div class="panel"><div class="seg" role="group" aria-label="Show" style="margin-top:0"><button data-act="pantrySide" data-v="" aria-pressed="${!make}">My pantry</button><button data-act="pantrySide" data-v="1" aria-pressed="${make}">Can make${ready ? ` (${ready})` : ''}</button></div>`;
  if (make) return `${top}</div><div class="found fill blue">${foundCards(found)}</div>`;
  return `${top}<form class="row" data-form="have"><input id="have" type="text" data-guess placeholder="Add what you have" aria-label="Add an ingredient you have" autocomplete="off" autocapitalize="none" enterkeyhint="done"><button class="chip" style="background:#000;color:#fff;min-height:50px;padding:0 20px">Add</button></form><div class="guesses"></div>
    <details id="quick" ${ui.quick ? 'open' : ''}><summary>Pick from a list</summary><div>${quick}</div></details>
    ${shelves() || '<p style="font-size:17px">Your pantry is empty. Add what you have at home, and it stays here until you take it out.</p>'}
    ${S.have.length ? `<p style="font-size:15px">Tap something when you run out. Salt, pepper, oil and water don't need adding.</p>` : ''}
    <div class="row">${Object.keys(S.mine).length ? '<button class="link" data-act="own" style="padding-left:0">Edit my ingredients</button>' : ''}${S.have.length > 1 ? '<button class="link" data-act="haveClear" style="padding-left:0">Empty my pantry</button>' : ''}</div></div>`;
}
// What she has, under the same sections as the pick list.
function shelves() {
  const where = new Map(Object.entries(COMMON).flatMap(([g, items]) => items.map((i) => [Kitchen.keyOf(i), g]))), on = {};
  S.have.forEach((h, i) => { const k = Kitchen.keyOf(h); (on[S.mine[k]?.group || where.get(k) || guessGroup(h) || 'Other'] ??= []).push({ h, i }); });
  return GROUPS.filter((g) => on[g]).map((g) => `<section class="shelf"><h2>${esc(g)}</h2><div class="wrapchips">${on[g].sort((a, b) => a.h.localeCompare(b.h)).map(({ h, i }) => `<button class="chip" data-act="haveDrop" data-i="${i}" aria-label="Remove ${esc(h)}">${esc(h)}${ic('x')}</button>`).join('')}</div></section>`).join('');
}
function foundCards(found) {
  const card = ({ r, need }) => { const on = S.list.ids.includes(r.id); return `<div class="card ${need.length ? 'white' : 'green'}">${pic(cover(r))}<a class="t" href="#/r/${esc(r.id)}"><span class="big">${esc(title(r))}</span><p>${need.length ? 'Need ' + esc(need.length > 3 ? need.length + ' more things' : need.length > 1 ? need.slice(0, -1).join(', ') + ' and ' + need.at(-1) : need[0]) : 'You have everything'}</p></a>${need.length ? `<button class="sq ${on ? 'on' : 'yellow'}" data-act="needShop" data-id="${esc(r.id)}" aria-pressed="${on}" aria-label="Shopping list: ${esc(title(r))}">${ic(on ? 'check' : 'cart')}</button>` : ''}</div>`; };
  const part = (name, L) => (L.length ? `<h2>${name}</h2>${L.map(card).join('')}` : '');
  return part('Ready to make', found.filter((f) => !f.need.length)) + part('Almost there', found.filter((f) => f.need.length && f.need.length < 4)) + part('Need more', found.filter((f) => f.need.length > 3))
    || `<p style="font-size:17px"><b>${S.have.length ? 'None of your recipes use what is in your pantry yet.' : 'Add what you have to your pantry, and recipes you can make show up here.'}</b></p>`;
}

function pickPage() {
  ui.pick ??= new Set(listed().map((r) => r.id));
  return `<div class="head pink"><h1>Shop for what?</h1>${sq('Cancel', 'x', 'back')}</div><div class="grid">${sorted().map((r) => { const p = pic(cover(r)); return `<button class="tile ${color(r)} ${p ? '' : 'bare'}" data-act="pickOne" data-id="${esc(r.id)}" aria-pressed="${ui.pick.has(r.id)}">${p}<span class="big">${esc(title(r))}</span><i>${ic('check')}</i></button>`; }).join('')}</div>`;
}

function listItems() {
  const all = Kitchen.shopping(listed().map((r) => ({ name: title(r), ingredients: r.ingredients })), S.have, S.aisles);
  return { buy: all.filter((i) => !i.atHome || S.list.out[i.key]), home: all.filter((i) => i.atHome && !S.list.out[i.key]) };
}
// Everything to buy, recipe items and her own extras together, each with its store section.
function toBuy() {
  const many = listed().length > 1;
  return [...listItems().buy.map((i) => ({ k: i.key, key: i.key, name: i.name, text: i.text, aisle: i.aisle, optional: i.optional, note: [i.optional && 'Optional', many && i.dishes.join(', ')].filter(Boolean).join(', ') })),
    ...S.list.extra.map((x) => { const i = Kitchen.shopping([{ name: '', ingredients: [x.text] }], S.have, S.aisles)[0]; return { k: '+' + x.id, key: i?.key, name: i?.name || x.text, text: x.text, aisle: i?.aisle || 'Everything else', note: i?.have ? 'You have this' : '' }; })];
}
// Ticked things that belong in the pantry. Something typed in that isn't food, like paper towels, stays on the list.
const bought = () => toBuy().filter((i) => S.list.got[i.k] && !(i.k[0] === '+' && i.aisle === 'Everything else' && !knownNames().has(i.key)));
function boughtBtn() { const n = bought().length; return n ? `<button class="btn green" data-act="putAway" style="margin-top:18px">${ic('fridge')}Put ${n} ticked thing${n === 1 ? '' : 's'} in my pantry</button>` : ''; }
function moveSheet(k) {
  const it = toBuy().find((i) => i.k === k); if (!it) return;
  sheet(`<h2>Where do you find ${esc(it.name)}?</h2><p>The app remembers this for next time.</p><div class="places" role="group" aria-label="Store section">${Kitchen.ORDER.map((a) => `<button class="line ${a === it.aisle ? 'on' : ''}" data-act="moveTo" data-k="${esc(it.key)}" data-n="${esc(it.name)}" data-v="${a}" aria-pressed="${a === it.aisle}"><span>${a}</span>${a === it.aisle ? ic('check') : ''}</button>`).join('')}</div><button class="btn" data-act="closeSheet" style="margin-top:18px">Cancel</button>`);
}
function listPage() {
  const L = listed(), { home: athome } = listItems(), have = athome.filter((i) => i.have), basics = athome.filter((i) => !i.have), chips = (l) => `<div class="wrapchips">${l.map((i) => `<button class="chip" data-act="outOf" data-k="${esc(i.key)}" aria-label="Buy ${esc(pantryName(i))}">${esc(pantryName(i))}</button>`).join('')}</div>`, buy = toBuy(), item = ({ k, key, name, text, note }) => `<div class="buy"><button class="line ${S.list.got[k] ? 'done' : ''}" data-act="got" data-k="${esc(k)}" aria-pressed="${!!S.list.got[k]}"><i>${ic('check')}</i><span>${esc(text)}</span>${note ? `<em>${esc(note)}</em>` : ''}</button>${key ? `<button class="dots" data-act="move" data-k="${esc(k)}" aria-label="Move ${esc(name)} to another section">${ic('dots')}</button>` : ''}</div>`;
  const any = L.length || S.list.extra.length;
  return `<div class="head yellow"><h1>Shopping</h1>${any ? sq(navigator.share ? 'Send this list' : 'Copy this list', 'share', 'sendList') : ''}</div>
    ${L.length ? `<div class="dishes">${L.map((r) => pic(cover(r))).filter(Boolean).slice(0, 3).join('')}<span>${esc(L.map(title).join(', '))}</span></div>` : ''}
    <div class="wrap">
    ${have.length ? `<div class="home green"><h2>You have</h2><p>These are in <button class="link" data-act="toPantry" style="min-height:0;padding:0">your pantry</button>, so they're not on the list. Tap one to buy it anyway.</p>${chips(have)}</div>` : ''}
    ${basics.length ? `<div class="home"><p><b>Basics.</b> Most kitchens have these. Tap one if you're out.</p>${chips(basics)}</div>` : ''}
    <div class="lists">${Kitchen.ORDER.map((a) => { const g = buy.filter((i) => i.aisle === a); return g.length ? `<section class="group"><h2>${a}</h2>${g.map(item).join('')}</section>` : ''; }).join('')}</div>
    <div id="bought">${boughtBtn()}</div>
    ${buy.length ? `<p class="movehint">In the wrong section? Tap ${ic('dots')} to move it.</p>` : ''}
    ${any ? '' : '<p style="font-size:17px;padding:20px 0 4px">Pick the recipes you want to make, and everything you need gets added up here.</p>'}
    <form class="row" data-form="extra" style="margin:18px 0"><input id="extra" type="text" placeholder="Add something else" aria-label="Add something else" autocomplete="off" enterkeyhint="done"><button class="sq" aria-label="Add">${ic('plus')}</button></form>
    <div class="acts" style="margin-top:0"><button class="btn blue" data-act="pick">${L.length ? 'Change recipes' : 'Pick recipes'}</button>${any ? '<button class="btn" data-act="clearList">Clear the list</button>' : ''}</div></div>`;
}

/* ---------- add and edit ---------- */
const lines = (s, numbered) => s.split(/\r?\n/).map((l) => l.replace(/\t/g, ' ').trim().replace(/^[-*•·]\s+/, '').replace(numbered ? /^(step\s*)?\d+[.):]\s+/i : /^$/, '').trim()).filter(Boolean);
function formPage(id) {
  if (!formState || formState.id !== (id || null)) {
    const r = id && recipes.get(id), d = S.draft && S.draft.id === (id || null) ? S.draft.v : null;
    formState = { id: id || null, photo: null, removed: false, dirty: !!d, v: d || { version: r?.version || '', name: r?.name || '', section: r?.section || 'Dinner', tags: [...(r?.tags || [])], serves: r?.serves || '', time: r?.time || '', ingredients: [...(r?.ingredients || [])], steps: [...(r?.steps || [])], note: r?.note || '' } };
    for (const k of ['ingredients', 'steps']) { const v = formState.v; if (typeof v[k] === 'string') v[k] = lines(v[k]); if (!v[k].length) v[k] = k === 'steps' ? ['', ''] : ['', '', '']; }
    if (d) setTimeout(toast, 50, 'Your unfinished recipe is still here.');
  }
  formState.v.version ??= ''; formState.v.tags ??= [];
  const F = formState, v = F.v, many = id && versions(recipes.get(id)).length > 1, src = F.photo ? thumbs.get(F.photo.id) : !F.removed && id && photoUrl(cover(recipes.get(id)));
  const f = (k, label, ph, rows, hint) => `<label class="f"><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}${rows ? `<textarea name="${k}" rows="${rows}" placeholder="${ph}">${esc(v[k])}</textarea>` : `<input type="text" name="${k}" value="${esc(v[k])}" placeholder="${ph}" autocomplete="off" maxlength="120">`}</label>`;
  return `<div class="head pink"><h1>${id ? 'Edit recipe' : 'New recipe'}</h1>${sq('Close', 'x', 'closeForm')}</div>
    <div class="pic yellow">${src ? `<img src="${src}" alt="Recipe photo">` : ''}<div class="two">${photoButtons('form')}</div></div>
    ${id ? '' : `<form class="row paste" data-form="link"><input id="link" type="text" placeholder="Got a shared link? Paste it" aria-label="Paste a shared recipe link" autocomplete="off" autocapitalize="none"><button class="chip" style="background:#000;color:#fff;min-height:50px">Open</button></form>`}
    <form class="stack" data-form="recipe" novalidate><div id="formErr" class="err" role="alert" hidden></div>
    ${f('name', 'Name', 'Grandma\'s chili')}
    ${many ? f('version', 'Version', 'Non-alcoholic', 0, 'The name and section are shared by every version. Everything else is just for this one.') : ''}
    <fieldset><legend>Section</legend><div class="wrapchips">${Object.entries(SECTIONS).map(([s, c]) => `<button type="button" class="chip ${c}" data-act="section" data-v="${s}" aria-pressed="${s === v.section}">${s}</button>`).join('')}</div></fieldset>
    <fieldset><legend>Tags</legend><p class="hint">Pick any that fit, or add your own.</p><div class="wrapchips" id="tagPick">${tagPick()}</div><div class="row" style="margin-top:10px"><input id="newTag" type="text" placeholder="New tag" aria-label="New tag" maxlength="30" autocomplete="off" enterkeyhint="done"><button type="button" class="sq" data-act="tagAdd" aria-label="Add tag">${ic('plus')}</button></div></fieldset>
    <div class="two">${f('serves', 'Serves', '4')}${f('time', 'Time', '30 min')}</div>
    ${rowList('ingredients', 'Ingredients', 'Add ingredient')}
    ${rowList('steps', 'Steps', 'Add step')}
    ${f('note', 'Next time', 'More garlic', 2)}
    <button class="btn red">Save recipe</button>${id ? '<button type="button" class="link" data-act="delete">' + (many ? 'Delete this version' : 'Delete recipe') + '</button>' : ''}</form>`;
}
const HINTS = { ingredients: [['1 lb', 'ground beef'], ['2', 'onions, chopped'], ['1 can', 'tomatoes']], steps: ['Brown the beef for 8 minutes', 'Add the onions'] };
const dropBtn = () => `<button type="button" data-act="rowDrop">${ic('x')}</button>`;
const optBtn = (on) => `<button type="button" class="chip" data-act="rowOpt" aria-pressed="${!!on}">${on ? ic('check') : ''}Optional</button>`;
function rowHtml(k, line) {
  if (k === 'steps') { const { text, edits, optional } = Kitchen.step(line); return `<div class="item" data-edits="${edits}"${optional ? ' data-opt="1"' : ''}><div class="body"><textarea rows="1" data-row="steps" enterkeyhint="next">${esc(text)}</textarea><div class="tset"></div></div>${dropBtn()}</div>`; }
  const { amount, name, optional } = Kitchen.split(line);
  return `<div class="item"${optional ? ' data-opt="1"' : ''}><input class="amt" type="text" data-amt data-guess value="${esc(amount)}" autocomplete="off" autocapitalize="none" enterkeyhint="next"><textarea rows="1" data-row="ingredients" data-guess autocapitalize="none" enterkeyhint="next">${esc(name)}</textarea>${dropBtn()}<div class="optbar">${optBtn(optional)}</div><div class="guesses"></div><p class="why" hidden>${AMT_HELP}</p></div>`;
}
const rowList = (k, title, add) => `<fieldset><legend>${title}</legend>${k === 'ingredients' ? '<p class="hint">Tap an ingredient to mark it optional.</p><div class="cols" aria-hidden="true"><span>Amount</span><span>Ingredient</span></div>' : '<p class="hint">Type a time, like "8 minutes", and the timer is added for you.</p>'}<div class="rows ${k}" data-rows="${k}">${formState.v[k].map((t) => rowHtml(k, t)).join('')}</div><button type="button" class="btn slim" data-act="rowAdd" data-v="${k}">${ic('plus')}${add}</button></fieldset>`;
const grow = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
const rowText = (el) => $('textarea', el), rowAmt = (el) => $('[data-amt]', el), rowEmpty = (el) => !rowText(el).value.trim() && !rowAmt(el)?.value.trim();
const rowLine = (el) => { const t = rowText(el).value.replace(/\t/g, ' '), a = rowAmt(el); return a ? (rowEmpty(el) ? '' : a.value.replace(/\t/g, ' ') + '\t' + t + (el.dataset.opt ? '\toptional' : '')) : Kitchen.joinStep(t, el.dataset.edits ? el.dataset.edits.split(',') : [], el.dataset.opt); };
const rowFocus = (el) => { const a = rowAmt(el); (a && !rowText(el).value ? a : rowText(el)).focus(); };
function setOpt(el, on) { if (on) el.dataset.opt = 1; else delete el.dataset.opt; const b = $('.optbar', el); if (b) b.innerHTML = optBtn(on); }
// "1 lb steak" typed into the ingredient box alone: move the amount over, once, so she can still overrule it.
function rowSplit(el) {
  const a = rowAmt(el), t = rowText(el); if (!a || a.value.trim() || el.dataset.split) return;
  const x = Kitchen.split(t.value.replace(/\t/g, ' ')); if (x.optional) setOpt(el, true); if (x.amount || x.optional) { el.dataset.split = 1; a.value = x.amount; t.value = x.name; }
}
// Keep numbering, hints, timers and the saved draft in step with the rows on screen.
function syncRows(box, typed = true) {
  const k = box.dataset.rows, all = [...box.children], none = all.every(rowEmpty), what = k === 'steps' ? 'Step' : 'Ingredient';
  all.forEach((el, i) => {
    const t = rowText(el), a = rowAmt(el), hint = none ? HINTS[k][i] || '' : '';
    t.placeholder = a ? hint[1] || '' : hint; t.setAttribute('aria-label', `${what} ${i + 1}`);
    if (a) { a.placeholder = hint[0] || ''; a.setAttribute('aria-label', `Amount for ingredient ${i + 1}`); }
    else {
      const html = Kitchen.step(rowLine(el)).timers.map((s) => `<button type="button" class="chip yellow" data-act="stepTimerOff" data-secs="${s}" aria-label="Remove the ${spell(s)} timer">${ic('clock')}${spell(s)}${ic('x')}</button>`).join('') + `<button type="button" class="chip" data-act="timerSheet">${ic('plus')}Timer</button>${optBtn(el.dataset.opt)}`, set = $('.tset', el);
      if (set.dataset.html !== html) { set.innerHTML = html; set.dataset.html = html; }
    }
    $('[data-act=rowDrop]', el).setAttribute('aria-label', `Remove ${what.toLowerCase()} ${i + 1}`); grow(t);
  });
  if (typed) { formState.v[k] = all.map(rowLine); formState.dirty = true; saveDraft(); }
}
function rowInput(t, how) {
  const box = t.closest('.rows'), k = box.dataset.rows, el = t.closest('.item');
  if (t.dataset.row && t.value.includes('\n')) {
    // Enter starts the next row. A pasted list becomes one row per item.
    const enter = /^insert(LineBreak|Paragraph|Text)$/.test(how || ''), parts = enter ? t.value.split('\n') : lines(t.value, k === 'steps');
    if (!parts.some((p) => p.trim())) t.value = '';
    else {
      t.value = parts[0].trim(); rowSplit(el); let at = el;
      for (const p of parts.slice(1)) { at.insertAdjacentHTML('afterend', rowHtml(k, p.trim())); at = at.nextElementSibling; }
      rowFocus(at); if (enter) rowText(at).setSelectionRange(0, 0);
      const blank = enter && rowEmpty(at) && at.nextElementSibling; if (blank && rowEmpty(blank) && !blank.dataset.edits) blank.remove(); // use up a spare empty row
    }
  }
  syncRows(box);
}
function editTimer(el, secs, on) {
  const { text, edits } = Kitchen.step(rowLine(el)), rest = edits.filter((n) => Math.abs(n) !== secs), found = Kitchen.times(text).includes(secs);
  if (on !== found) rest.push(on ? secs : -secs);
  el.dataset.edits = rest; syncRows(el.parentNode);
}
let draftTimer;
const tagPick = () => { const on = formState.v.tags; return joinTags(TAGS, usedTags(), on).map((t) => `<button type="button" class="chip" data-act="tagSet" data-v="${esc(t)}" aria-pressed="${on.some((x) => lowTag(x) === lowTag(t))}">${esc(t)}</button>`).join(''); };
function setTags(L) { formState.v.tags = L; formState.dirty = true; $('#tagPick').innerHTML = tagPick(); saveDraft(); }
function formInput(el) {
  if (!formState || !(el.name in formState.v)) return;
  formState.v[el.name] = el.value; formState.dirty = true; saveDraft();
}
// If the phone closes the app, say while the camera is open, the typing is still there afterwards.
function saveDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(() => { if (formState) { S.draft = { id: formState.id, v: structuredClone(formState.v) }; saveState(); } }, 300); }
function endForm() { clearTimeout(draftTimer); if (formState?.photo && !recipes.get(formState.id)?.photo?.includes(formState.photo.id)) dropThumb(formState.photo.id); formState = null; delete S.draft; }
async function submitRecipe(btn) {
  const F = formState, v = F.v, name = v.name.trim(), err = $('#formErr');
  if (!name) { err.textContent = 'Give the recipe a name first.'; err.hidden = false; $('[name=name]').focus(); return; }
  const old = F.id && recipes.get(F.id), others = old ? versions(old).filter((o) => o !== old) : [], label = v.version.trim();
  if (others.length && !label) { err.textContent = 'Give this version a name.'; err.hidden = false; $('[name=version]').focus(); return; }
  if (others.some((o) => sameLabel(o.version, label))) { err.textContent = `There is already a version called ${label}.`; err.hidden = false; $('[name=version]').focus(); return; }
  const odd = [...document.querySelectorAll('[data-rows=ingredients] .item')].filter((el) => !checkAmt(rowAmt(el), el));
  if (odd.length) { err.textContent = odd.length > 1 ? `${odd.length} amounts need fixing.` : 'One amount needs fixing.'; err.hidden = false; rowAmt(odd[0]).focus(); return; }
  err.hidden = true;
  btn.disabled = true;
  if ($('#newTag').value.trim()) ACT.tagAdd(); // typed but not added yet
  const r = { ...(old || { id: uid(), fav: false, photo: null, made: [], created: Date.now() }), name, section: v.section, tags: [...v.tags], serves: v.serves.trim(), time: v.time.trim(), ingredients: v.ingredients.map((l) => { const x = Kitchen.split(l); return Kitchen.join(Kitchen.measure(x.amount) ?? x.amount, x.name, x.optional); }).filter(Boolean), steps: v.steps.map((l) => { const { text, edits, optional } = Kitchen.step(l), t = lines(text, true)[0]; return t ? Kitchen.joinStep(t, edits, optional) : ''; }).filter(Boolean), note: v.note.trim() };
  if (F.photo) r.photo = F.photo.id;
  if (others.length) r.version = label;
  let into = [];
  if (!old) {
    const j = await askJoin(r); if (!j) { btn.disabled = false; return; }
    if (j.base) { const { old: V, added } = joinAs(j.base, [r]); Object.assign(r, added[0]); into = V; }
  }
  clearTimeout(draftTimer); const draft = S.draft; delete S.draft;
  try { await saveRecipe(r, F.photo ? [F.photo] : [], into.length ? into : others.filter((o) => o.name !== name || o.section !== r.section).map((o) => ({ ...o, name, section: r.section }))); } catch (e) { S.draft = draft; btn.disabled = false; return failed(e); }
  delete ui.ticks[r.id + 'I']; delete ui.ticks[r.id + 'S'];
  formState = null; toast('Saved');
  if (old) back(); else { history.replaceState(history.state, '', '#/r/' + r.id); render(); }
}

/* ---------- versions ---------- */
const sameLabel = (a, b) => (a || '').trim().toLowerCase() === b.trim().toLowerCase();
function versionSheet(r) {
  const V = versions(r), first = V.length < 2; let n = V.length + 1; while (V.some((v) => sameLabel(v.version, 'v' + n))) n++;
  sheet(`<h2>Add a version</h2><p style="margin-bottom:14px">It starts as a copy of ${first ? 'this recipe' : esc(r.version || 'this one')}, so you only change what's different.</p><form class="stack" data-form="version" style="padding:0">
    ${first ? `<label class="f"><span>Call this one</span><input type="text" name="now" value="${esc(r.version || 'v1')}" maxlength="40" autocomplete="off"></label>` : ''}
    <label class="f"><span>Call the new one</span><input type="text" name="label" value="v${n}" placeholder="Non-alcoholic" maxlength="40" autocomplete="off"></label>
    <button class="btn red">Add version</button><button type="button" class="link" data-act="closeSheet">Cancel</button></form>`);
}
async function addVersion(f) {
  const r = current(), V = versions(r), now = f.elements.now?.value.trim(), label = f.elements.label.value.trim();
  if (!label || now === '') return toast('Give each version a name.');
  if (V.some((v) => sameLabel(v === r && now ? now : v.version, label))) return toast('Two versions can\'t have the same name.');
  // Photos and cooking dates stay with the version they belong to.
  const next = { ...structuredClone(r), id: uid(), group: r.group || r.id, version: label, main: false, fav: false, photo: null, made: [], created: Math.max(Date.now(), ...V.map((v) => v.created + 1)) };
  try { await saveRecipe(next, [], now ? [{ ...r, group: next.group, version: now }] : []); } catch (e) { return failed(e); }
  closeSheet(); history.replaceState(history.state, '', '#/r/' + next.id); go('edit/' + next.id);
}

/* ---------- keeping look-alikes together ---------- */
// Asks a question with any number of answers. Gives back the value picked, or null.
const choose = (title, body, answers) => new Promise((ok) => {
  sheet(`<h2>${esc(title)}</h2>${body}<div class="stack" style="margin-top:18px">${answers.map(([v, label, c]) => `<button class="${c || 'btn'}" value="${v}">${esc(label)}</button>`).join('')}</div>`);
  const d = $('#dlg'); let v = null; d.querySelectorAll('button').forEach((b) => { b.onclick = () => { v = b.value || null; d.close(); }; });
  const closed = () => { if (d.open) return; d.removeEventListener('close', closed); ok(v); }; d.addEventListener('close', closed);
});
// The same ingredients and steps, whatever else differs. Capitals, spacing and full stops don't count.
const flat = (t) => t.toLowerCase().replace(/[.,;:!]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();
const gist = (r) => JSON.stringify([r.ingredients.map((l) => { const x = Kitchen.split(l); return [flat(Kitchen.measure(x.amount) ?? x.amount), flat(x.name), !!x.optional].join('|'); }), r.steps.map((l) => { const x = Kitchen.step(l); return [flat(x.text), x.timers.join(), !!x.optional].join('|'); })]);
const sameRecipe = (a, b) => a.id === b.id && !a.ingredients.length && !a.steps.length ? gist(a) === gist(b) : a.ingredients.length + a.steps.length > 0 && gist(a) === gist(b);
const groupKey = (r) => r.group || r.id, pairKey = (a, b) => [groupKey(a), groupKey(b)].sort().join(' ');
// Her other recipes that look like this one, best match first. One entry per recipe, not per version.
function findAlike(r, skip = false) {
  const best = new Map();
  for (const x of recipes.values()) { if (groupKey(x) === groupKey(r) || (skip && S.apart.includes(pairKey(x, r)))) continue; const n = Kitchen.alike(r, x); if (n > (best.get(groupKey(x))?.n || 0)) best.set(groupKey(x), { n, x }); }
  return [...best.values()].sort((a, b) => b.n - a.n).map(({ x }) => mainOf(versions(x)));
}
// Works out how recipes join another one as versions, without changing anything yet.
function joinAs(base, news) {
  const V = versions(base), group = groupKey(base), keep = mainOf(V), used = V.map((v) => v.version || 'v1');
  const label = (n) => {
    const own = [n.version, n.name.trim().toLowerCase() !== base.name.trim().toLowerCase() && n.name.slice(0, 40)].filter(Boolean).find((l) => !used.some((u) => sameLabel(u, l)));
    let l = own, i = 2; while (!l) { if (!used.some((u) => sameLabel(u, 'v' + i))) l = 'v' + i; i++; }
    used.push(l); return l;
  };
  // Says outright which one opens first, so an older recipe joining can't take over.
  const old = V.map((v) => ({ ...v, group, version: v.version || 'v1', main: v === keep })); let at = Math.max(...V.map((v) => v.created));
  return { old, added: news.map((n) => ({ ...n, group, version: label(n), main: false, name: base.name, section: base.section, created: at = Math.max(at + 1, n.created) })) };
}
// Two copies of one recipe become one, with the cooking days, photos and notes of both.
function combine(a, b) {
  const made = new Map(a.made.map((m) => [m.id, m])); for (const m of b.made) { const mine = made.get(m.id); made.set(m.id, mine ? { ...mine, photo: mine.photo || m.photo } : m); }
  const note = !b.note || a.note.includes(b.note) ? a.note : a.note && !b.note.includes(a.note) ? a.note + '\n' + b.note : b.note;
  const tags = joinTags(a.tags || [], b.tags || []);
  return { ...a, ...(tags.length && { tags }), note, fav: a.fav || b.fav, photo: a.photo || b.photo, serves: a.serves || b.serves, time: a.time || b.time, made: [...made.values()].sort((x, y) => y.date.localeCompare(x.date)) };
}
// Folding b into a would hide a photo if both have their own main one.
const canFold = (a, b) => sameRecipe(a, b) && !isStarterPhoto(b.id) && !(a.photo && b.photo && a.photo !== b.photo && !b.made.some((m) => m.photo === b.photo));
function mergePlan(a, b) {
  const V = versions(a), fold = new Map(), news = [], kept = new Map(V.map((v) => [v.id, v]));
  for (const n of versions(b)) { const v = [...kept.values()].find((x) => canFold(x, n)); if (v) { kept.set(v.id, combine(v, n)); fold.set(n.id, v.id); } else news.push(n); }
  const { old, added } = news.length ? joinAs(a, news) : { old: V, added: [] };
  return { put: [...old.map((o) => { const k = kept.get(o.id); return { ...k, group: o.group, version: o.version, main: o.main }; }), ...added], fold };
}
async function mergeRecipes(a, b) {
  const { put, fold } = mergePlan(a, b), now = Date.now(), before = structuredClone(S), at = (id) => fold.get(id) || id;
  put.forEach((r) => { r.updated = now; if (!r.group) delete r.group; });
  S.list.ids = [...new Set(S.list.ids.map(at))]; S.timers.forEach((t) => { t.recipe = at(t.recipe); });
  try { await write((t) => { put.forEach((r) => t.recipes.put(r)); fold.forEach((_, id) => t.recipes.delete(id)); changed(t); }); } catch (e) { S = before; failed(e); return false; }
  put.forEach((r) => recipes.set(r.id, r)); fold.forEach((_, id) => recipes.delete(id)); return true;
}
function mergeSheet(r) {
  const like = findAlike(r), seen = new Set([groupKey(r), ...like.map(groupKey)]), rest = sorted().filter((x) => !seen.has(groupKey(x)) && seen.add(groupKey(x))).map((x) => mainOf(versions(x))).sort((a, b) => a.name.localeCompare(b.name));
  const part = (name, L) => (L.length ? `<h3>${name}</h3><div class="places">${L.map((x) => `<button class="line" data-act="mergePick" data-id="${esc(x.id)}"><span>${esc(x.name)}</span>${versions(x).length > 1 ? `<em>${versions(x).length} versions</em>` : ''}</button>`).join('')}</div>` : '');
  sheet(`<h2>Merge ${esc(r.name)} with</h2><p>They become versions of one recipe. Nothing is lost.</p>${part('Looks similar', like)}${part(like.length ? 'Everything else' : 'Your recipes', rest) || (like.length ? '' : '<p style="margin-top:14px">There are no other recipes to merge with yet.</p>')}<button class="btn" data-act="closeSheet" style="margin-top:18px">Cancel</button>`);
}
async function mergeAsk(a, b) {
  const { put, fold } = mergePlan(a, b), names = put.map((x) => x.version).filter(Boolean);
  const text = `<p>${put.length > 1 ? `${esc(a.name)} will have ${put.length} versions: ${esc(names.join(', '))}. You can rename them any time.` : 'These are the same recipe, so you will have one.'}${fold.size && put.length > 1 ? ' Exact copies are combined.' : ''} Photos, notes and cooking dates are kept.</p>`;
  if (!await choose(`Merge into ${a.name}?`, text, [['1', 'Merge them', 'btn red'], ['', 'Cancel']])) return;
  if (await mergeRecipes(a, b)) { toast('Merged'); render(true); }
}
// For a recipe on its way in. Gives back { base } to join, {} to stay separate, or null to stop.
async function askJoin(r) {
  const base = findAlike(r)[0]; if (!base) return {};
  const v = await choose(`You already have ${base.name}`, `<p>${r.name.trim().toLowerCase() === base.name.trim().toLowerCase() ? 'Add this one' : `Add ${esc(r.name)}`} as another version of it, so they stay together?</p>`, [['join', 'Add as a version', 'btn red'], ['own', 'Keep it separate'], ['', 'Cancel', 'link']]);
  return v === 'join' ? { base } : v ? {} : null;
}
// Goes through look-alikes one pair at a time. Pairs she keeps apart are not asked about again.
async function reviewAlike(list) {
  let asked = 0, joined = 0;
  for (const id of list) for (;;) {
    const r = recipes.get(id), b = r && findAlike(r, true)[0]; if (!b) break;
    asked++; const [a, z] = b.created <= r.created ? [b, r] : [r, b], line = (x) => `<li><b>${esc(x.name)}</b>, ${x.ingredients.length} ingredients${versions(x).length > 1 ? `, ${versions(x).length} versions` : ''}${x.made.length ? `, made ${x.made.length} time${x.made.length > 1 ? 's' : ''}` : ''}</li>`;
    const v = await choose('Are these the same dish?', `<ul class="how">${line(a)}${line(z)}</ul><p style="margin-top:12px">Merging keeps both as versions of ${esc(a.name)}.</p>`, [['join', 'Merge as versions', 'btn red'], ['own', 'Keep them separate'], ['', 'Stop', 'link']]);
    if (!v) return { asked, joined };
    if (v === 'join') { if (!await mergeRecipes(a, z)) return { asked, joined }; joined++; } else { S.apart.push(pairKey(a, z)); saveState(); }
  }
  return { asked, joined };
}

/* ---------- I made this ---------- */
let madeState = null;
function madeSheet(r) {
  madeState ??= { date: today(), note: r.note, photo: null };
  sheet(`<h2>I made this</h2><form class="stack" data-form="made">${madeState.photo ? `<img src="${thumbs.get(madeState.photo.id)}" alt="Your photo">` : ''}<div class="two">${photoButtons('made')}</div>
    <label class="f"><span>Date</span><input type="date" name="date" value="${madeState.date}" max="${today()}" required></label>
    <label class="f"><span>Next time</span><textarea name="note" rows="2" placeholder="More garlic">${esc(madeState.note)}</textarea></label>
    <button class="btn red">Save</button><button type="button" class="link" data-act="closeSheet">Cancel</button></form>`);
}
async function saveMade() {
  const old = recipes.get(route[1]), m = madeState; madeState = null;
  if (!old || !m) return;
  const made = [...old.made, { id: uid(), date: m.date || today(), photo: m.photo?.id || null }].sort((a, b) => b.date.localeCompare(a.date));
  try { await saveRecipe({ ...old, made, note: m.note.trim() }, m.photo ? [m.photo] : []); } catch (e) { madeState = m; return failed(e); }
  closeSheet(); toast('Added'); render(true);
}
async function logSheet(r, id) {
  const m = r.made.find((x) => x.id === id); if (!m) return;
  const p = m.photo && await ask(store('photos').get(m.photo)).catch(() => null), url = p && URL.createObjectURL(new Blob([p.full], { type: p.type }));
  sheet(`<h2>${asDate(m.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</h2><div class="stack">${url ? `<img src="${url}" alt="What you made">` : '<p>No photo from this day.</p>'}
    ${url && r.photo !== m.photo ? `<button class="btn yellow" data-act="useCover" data-id="${esc(id)}">Use as the main photo</button>` : ''}${m.photo ? `<button class="btn" data-act="unphoto" data-id="${esc(id)}">Remove photo</button>` : ''}<button class="btn" data-act="closeSheet">Close</button><button class="link" data-act="unmake" data-id="${esc(id)}">Remove this day</button></div>`);
  if (url) $('#dlg').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
}

/* ---------- timers ---------- */
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0'); return (h ? h + ':' + p(m) : m) + ':' + p(s % 60); };
const spell = (s) => (s < 60 ? s + ' sec' : [Math.floor(s / 3600) && Math.floor(s / 3600) + ' hr', Math.floor(s / 60) % 60 && Math.floor(s / 60) % 60 + ' min', s % 60 && s % 60 + ' sec'].filter(Boolean).join(' '));
const stepTimers = (r, line, i) => { const T = Kitchen.step(line).timers; return T.length ? `<div class="steptimes">${T.map((s) => `<button class="chip yellow" data-act="timerStart" data-secs="${s}" data-step="${i}" data-label="${esc(title(r))}, step ${i + 1}">${ic('clock')}Start ${spell(s)}</button>`).join('')}</div>` : ''; };
const chipTimer = (b) => S.timers.find((t) => t.recipe === route[1] && t.step === +b.dataset.step && t.secs === +b.dataset.secs);
const pauseTimer = (t) => { if (t.left != null) { t.end = Date.now() + t.left; t.left = null; } else t.left = Math.max(0, t.end - Date.now()); };
const timer = (b) => S.timers.find((t) => t.id === b.dataset.id), isDone = (t) => t.left == null && t.end <= Date.now();
let ticking = null, audio = null, awake = null, lastBeep = 0;
let pickFor = null; // the step being edited, or null to start a timer now
function pickTime(secs) { const el = pickFor; closeSheet(); if (el) editTimer(el, secs, true); else startTimer(secs, current() ? title(current()) : 'Timer', route[1]); }
function timerSheet(el) {
  pickFor = el;
  sheet(`<h2>${el ? `Timer for step ${[...el.parentNode.children].indexOf(el) + 1}` : 'Set a timer'}</h2><div class="wrapchips">${[1, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 480].map((m) => `<button class="chip yellow" data-act="timerPick" data-secs="${m * 60}">${spell(m * 60)}</button>`).join('')}</div>
    <form class="row" data-form="timer" style="margin:14px 0"><input name="h" type="text" inputmode="decimal" placeholder="Hours" aria-label="Hours" autocomplete="off"><input name="m" type="text" inputmode="decimal" placeholder="Minutes" aria-label="Minutes" autocomplete="off"><button class="chip" style="background:#000;color:#fff;min-height:50px">${el ? 'Add' : 'Start'}</button></form>
    ${el ? '<p style="font-size:15px">It shows up as a Start button in this step when you cook.</p>' : `<p style="font-size:15px">${RINGS[ringMode()].note}</p><button class="btn" data-act="ringSheet" style="margin-top:14px">${ic('clock')}How timers ring</button>`}<button class="link" style="width:100%" data-act="closeSheet">Cancel</button>`);
}
/* How timers ring. 'app' beeps while the app is on screen. 'sound' plays a silent track that ends in the alarm, like a music app,
   so it can carry on with the phone locked. 'clock' hands the time to the iPhone's own timer through a Shortcut she makes once. */
const RINGS = {
  app: { name: 'In the app', note: 'Beeps while this app is open on screen. Phones silence it once the screen locks.' },
  sound: { name: 'Background sound (trial)', note: 'Meant to ring with the phone locked, for timers up to 2 hours. It can stop music that is playing.' },
  clock: { name: "iPhone's Clock", note: "Uses the iPhone's own timer, so it rings with the phone locked. Pause or stop it in Clock." },
};
const ringMode = () => (S.ring === 'clock' && !isApple ? 'app' : RINGS[S.ring] ? S.ring : 'app');
const SHORTCUT = 'Recipe Timer';
function openUrl(u) { location.href = u; }
function ringSheet() {
  const m = ringMode();
  sheet(`<h2>How timers ring</h2><div class="places" role="group" aria-label="How timers ring">${Object.entries(RINGS).filter(([k]) => k !== 'clock' || isApple).map(([k, x]) => `<button class="line ${k === m ? 'on' : ''}" data-act="ringSet" data-v="${k}" aria-pressed="${k === m}"><span>${x.name}</span>${k === m ? ic('check') : ''}</button>`).join('')}</div>
    <p style="font-size:15px;margin-top:14px">${RINGS[m].note}</p>${m === 'clock' ? `<p style="font-size:15px;margin-top:12px"><b>Set this up once:</b></p><ol class="how"><li>Open the Shortcuts app and tap +.</li><li>Add the action called Start Timer.</li><li>Tap its number and choose Shortcut Input. Leave it on minutes.</li><li>Name the shortcut <b>${SHORTCUT}</b>, exactly like that.</li></ol>` : ''}
    <div class="stack" style="margin-top:16px"><button class="btn yellow" data-act="ringTest">Test with 1 minute</button><button class="btn" data-act="closeSheet">Done</button></div>${m === 'app' ? '' : '<p style="font-size:15px;margin-top:14px">Start the test, lock the phone, and see if it rings.</p>'}`);
}
// One sound file: silence until each timer ends, then a minute of beeps. Nothing in the app has to be awake for it to ring.
const SOUND_MAX = 7200, RATE = 8000, RING = 60;
function alarmFile(ends) {
  const n = Math.ceil((Math.max(...ends) + RING) * RATE), data = new Uint8Array(44 + n + (n % 2)).fill(128), v = new DataView(data.buffer);
  const word = (at, t) => { for (let i = 0; i < 4; i++) data[at + i] = t.charCodeAt(i); };
  word(0, 'RIFF'); v.setUint32(4, data.length - 8, true); word(8, 'WAVE'); word(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); word(36, 'data'); v.setUint32(40, n, true);
  for (const end of ends) for (let s = 0; s < RING; s += 1.5) for (const at of [0, 0.22, 0.44]) {
    const from = Math.round((end + s + at) * RATE); if (from < 0) continue;
    for (let i = 0; i < 0.16 * RATE && from + i < n; i++) data[44 + from + i] = 128 + (Math.floor((i * 880 * 2) / RATE) % 2 ? 60 : -60);
  }
  return new Blob([data], { type: 'audio/wav' });
}
let track = null, trackUrl = null;
const trackOn = () => !!track && !track.paused && !track.ended;
const trackEnds = () => S.timers.filter((t) => t.left == null).map((t) => (t.end - Date.now()) / 1000).filter((s) => s > -RING && s <= SOUND_MAX);
// Rebuilt whenever a timer changes. Has to run inside a tap, or the phone refuses to play it.
function syncTrack() {
  const ends = ringMode() === 'sound' ? trackEnds() : [];
  if (!ends.length && !track) return;
  track ??= new Audio(); track.pause(); if (trackUrl) { URL.revokeObjectURL(trackUrl); trackUrl = null; }
  if (!ends.length) { track.removeAttribute('src'); track.load(); return; }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    trackUrl = URL.createObjectURL(alarmFile(ends)); track.src = trackUrl; track.play().catch((e) => { if (e.name !== 'AbortError') console.warn(e); });
    if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: `Timer rings at ${new Date(Date.now() + Math.min(...ends.map((s) => Math.max(0, s))) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, artist: "What's cooking" });
  } catch (e) { console.error(e); }
}
document.addEventListener('click', () => { if (ringMode() === 'sound' && !trackOn() && trackEnds().length) syncTrack(); });
function startTimer(secs, label, recipe, step) {
  if (ringMode() === 'clock') { openUrl(`shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${Math.max(1, Math.round(secs / 60))}`); return toast("Sent to your iPhone's Clock"); }
  S.timers.push({ id: uid(), label, secs, step, recipe: recipe || '', end: Date.now() + secs * 1000, left: null });
  wakeAudio(); toast(ringMode() === 'sound' && secs <= SOUND_MAX ? 'Timer started. It should ring even if you lock the phone.' : secs >= 3600 ? 'Timer started. It keeps counting if you leave, but only beeps with the app open.' : 'Timer started. Keep the app open to hear it.'); timersChanged();
}
function timersChanged() { saveState(); drawTimers(); syncTrack(); }
function drawTimers() {
  const box = $('#timers'), T = S.timers;
  box.innerHTML = T.map((t) => `<div class="timer" data-id="${esc(t.id)}"><a href="#/${recipes.has(t.recipe) ? 'r/' + esc(t.recipe) : ''}"><b></b><span>${t.left == null && t.end - Date.now() >= 1800000 ? `Ends ${new Date(t.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, ` : ''}${esc(t.label)}</span></a>
    <button data-act="timerPause" data-id="${esc(t.id)}" class="run" aria-label="${t.left != null ? 'Carry on' : 'Pause'}">${ic(t.left != null ? 'play' : 'pause')}</button><button data-act="timerMore" data-id="${esc(t.id)}" aria-label="Add a minute">+1</button><button data-act="timerStop" data-id="${esc(t.id)}" aria-label="Stop timer">${ic('x')}</button></div>`).join('');
  document.documentElement.style.setProperty('--timers', box.offsetHeight + 'px');
  clearInterval(ticking); ticking = T.length ? setInterval(tickTimers, 250) : null;
  tickTimers(); keepAwake();
}
function tickTimers() {
  let ring = false;
  for (const t of S.timers) {
    const el = $(`.timer[data-id="${t.id}"]`), done = isDone(t); if (!el) continue;
    const late = Date.now() - t.end, text = done ? (late > 60000 ? `Done ${spell(Math.floor(late / 60000) * 60)} ago` : 'Done') : clock(t.left ?? t.end - Date.now());
    const b = $('b', el); if (b.textContent !== text) b.textContent = text;
    if (done !== el.classList.contains('done')) { el.classList.toggle('done', done); if (done) { t.rang ??= Date.now(); el.setAttribute('role', 'alert'); keepAwake(); } }
    if (!done) t.rang = undefined; else if (Date.now() - t.rang < 60000) ring = true;
  }
  // The button inside the step counts down too.
  for (const b of document.querySelectorAll('[data-act=timerStart]')) {
    const t = chipTimer(b), s = !t ? 'idle' : isDone(t) ? 'done' : t.left != null ? 'paused' : 'on', html = { idle: () => ic('clock') + 'Start ' + spell(+b.dataset.secs), done: () => ic('check') + 'Done', paused: () => ic('play') + clock(t.left), on: () => ic('pause') + clock(t.end - Date.now()) }[s]();
    if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; b.dataset.s = s; }
  }
  if (ring && Date.now() - lastBeep > 1500) { lastBeep = Date.now(); beep(); }
}
// Sound is only allowed after a tap, so it is switched on by the tap that starts the timer.
function wakeAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; audio ??= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume().catch(() => {}); } catch (e) { console.error(e); }
}
function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (trackOn() || !audio || audio.state !== 'running') return;
  for (const at of [0, 0.22, 0.44]) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = 'square'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.18);
  }
}
async function keepAwake() {
  const need = S.timers.some((t) => t.left == null && !isDone(t)) && !document.hidden;
  if (need && !awake && navigator.wakeLock) { awake = 'asking'; try { const w = await navigator.wakeLock.request('screen'); awake = w; w.addEventListener('release', () => { if (awake === w) awake = null; }); } catch { awake = null; } } else if (!need && awake?.release) { awake.release().catch(() => {}); awake = null; }
}
document.addEventListener('pointerup', () => { if (S.timers.length) wakeAudio(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.timers.length) { tickTimers(); keepAwake(); } });

/* ---------- walk-through ---------- */
// One saved value says whether this is a first visit. The ? button runs the walk-through again at any time.
const TOURED = 'recipes-toured';
const firstTime = () => { try { return !localStorage.getItem(TOURED); } catch { return false; } };
let tour = null, tourTick = null;
function tourSteps() {
  const r = recipes.get(SAMPLE) || home1(), at = r && 'r/' + r.id, I = () => { ui.side = 'I'; }, St = () => { ui.side = 'S'; };
  return [
    { at: '', title: 'Welcome', text: `Here's a quick look around. You can tap and try things as we go.${isApple && !installed ? ' Add this to your Home Screen before you start saving recipes: tap Share, then Add to Home Screen.' : ''}` },
    { at: '', on: '#q', title: 'Find a recipe', text: 'Search by name or by anything in it, like "banana". The colored buttons below show one section at a time.' },
    ...(r ? [
      { at, on: '.vers', or: '[data-act=versionSheet]', title: 'Versions', text: 'Keep different takes on one recipe, like v1 and v2. The star marks the default, which opens first. Tap + to add another.' },
      { at, pre: I, on: '.seg', title: 'Ingredients', text: 'Tick them off as you go. Anything marked Optional can be left out.' },
      { at, pre: St, on: '.steptimes', or: '.seg', title: 'Timers', text: 'Steps with a time get a Start button. Several can run at once. Keep the app open to hear them.' },
      { at, pre: I, on: '[data-act=made]', title: 'I made this', text: 'Save the date, a photo and what to change next time. Each day you cook it is kept here.' },
      { at, on: '.tools', title: isPhone && navigator.share ? 'Share, favorite and edit' : 'Favorite and edit', text: `${isPhone && navigator.share ? 'Send the recipe as a link, tap' : 'Tap'} the heart to keep it in Favorites, or the pencil to change anything.` },
    ] : []),
    { at: 'have', pre: () => { ui.make = false; }, on: '[data-form=have]', title: 'Your pantry', text: 'Add what you have at home. Then tap Can make to see which recipes it covers.' },
    { at: 'list', on: '[data-act=pick]', title: 'Shopping list', text: 'Pick recipes, and what you need is added up by store section. Tap the dots by an item to move it.' },
    { at: 'add', on: '.rows.ingredients', title: 'Add your own', text: 'Put the amount on the left and the ingredient on the right. Suggestions pop up as you type, and you can paste in a whole list.' },
    { at: '', on: '[data-act=backup]', title: 'Back up', text: 'Recipes live only on this device. Save a copy to your files here. You get a reminder once a month.' },
    { at: '', on: '[data-act=tour]', title: "That's it", text: 'Tap the question mark whenever you want to see this again.' },
  ];
}
const home1 = () => sorted()[0];
function startTour() { tour = { i: 0, steps: tourSteps() }; document.body.insertAdjacentHTML('beforeend', '<div id="spot" hidden></div><section id="tour" role="dialog" aria-label="Walk-through"></section>'); showTour(); tourTick = setInterval(placeTour, 120); }
function showTour() {
  const s = tour.steps[tour.i], n = tour.steps.length; s.pre?.(); tour.moved = false;
  history.replaceState(history.state, '', '#/' + s.at); here = location.hash; render();
  $('#tour').innerHTML = `<h2>${esc(s.title)}</h2><p>${esc(s.text)}</p><div class="row"><small>${tour.i + 1} of ${n}</small>${tour.i ? '<button class="chip" data-act="tourBack">Back</button>' : '<button class="chip" data-act="tourEnd">Skip</button>'}<button class="chip go" data-act="tourNext">${tour.i === n - 1 ? 'Done' : tour.i ? 'Next' : 'Show me'}</button></div>${tour.i && tour.i < n - 1 ? `<button class="shut" data-act="tourEnd" aria-label="End the walk-through">${ic('x')}</button>` : ''}`;
  placeTour(); $('#tour .go').focus({ preventScroll: true });
}
// Keeps the highlight on its target while she scrolls or tries things. Nothing is blocked.
function placeTour() {
  const s = tour.steps[tour.i], el = s.on && ($(s.on, $('#view')) || (s.or && $(s.or, $('#view')))), spot = $('#spot'), card = $('#tour');
  if (el && !tour.moved) { tour.moved = true; scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - 110)); }
  const b = el?.getBoundingClientRect(); spot.hidden = !b;
  if (!b) { card.classList.remove('up'); return; }
  const top = Math.max(4, b.top - 6), bottom = Math.min(innerHeight - 4, b.bottom + 6), left = Math.max(4, b.left - 6), right = Math.min(innerWidth - 4, b.right + 6);
  Object.assign(spot.style, { top: top + 'px', left: left + 'px', width: right - left + 'px', height: Math.max(0, bottom - top) + 'px' });
  // The card goes wherever it hides less of the highlight.
  card.classList.remove('up'); const hides = () => { const c = card.getBoundingClientRect(); return Math.max(0, Math.min(bottom, c.bottom) - Math.max(top, c.top)); };
  const low = hides(); if (low) { card.classList.add('up'); if (hides() >= low) card.classList.remove('up'); }
}
async function endTour() {
  clearInterval(tourTick); tour = null; $('#spot').remove(); $('#tour').remove();
  try { localStorage.setItem(TOURED, '1'); } catch (e) { console.error(e); }
  history.replaceState(history.state, '', '#/'); here = location.hash; render();
  await clearStarters();
}
// Earlier versions came with 26 recipes. Offer, once, to take out the ones she never touched.
const spareStarters = () => [...recipes.values()].filter((r) => r.id.startsWith('starter-') && r.group !== SAMPLE && !r.updated && !S.list.ids.includes(r.id) && !S.timers.some((t) => t.recipe === r.id));
async function clearStarters() {
  const spare = spareStarters(); if (!spare.length || S.tidied) return;
  S.tidied = true; const yes = await confirmSheet('Clear out the starter recipes?', `${spare.length} recipes came with the app and you haven't changed them. Anything you added, edited or cooked stays either way.`, `Remove ${spare.length} recipes`, 'Keep them');
  if (!yes) return saveState();
  try { await write((t) => { spare.forEach((r) => t.recipes.delete(r.id)); changed(t); }); } catch (e) { S.tidied = false; return failed(e); }
  spare.forEach((r) => recipes.delete(r.id)); toast('Removed'); render();
}

/* ---------- backup ---------- */
const backupDue = () => S.backup.changed > 0 && Date.now() - Math.max(S.backup.last || 0, S.backup.asked || 0) >= 30 * DAY;
function backupPage() {
  const L = [...thumbs.values()].slice(0, 6), n = [...recipes.values()].length, last = S.backup.last;
  const when = last ? `Your last backup was ${new Date(last).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.` : 'You have not backed up yet.';
  return `<div class="bk yellow">${L.length >= 3 ? `<div class="collage">${L.slice(0, L.length >= 6 ? 6 : 3).map((u) => `<img src="${u}" alt="">`).join('')}</div>` : ''}
    <h1>${ui.due ? 'Time to<br>back up' : 'Back up'}</h1><p>${when} Your ${n} recipe${n === 1 ? '' : 's'} and ${thumbs.size} photo${thumbs.size === 1 ? '' : 's'} are only on this device, so keep a copy in ${isApple ? 'Files' : 'a safe place'} once a month.</p>
    <div class="stack"><button class="btn" id="saveBackup" data-act="saveBackup" disabled>${ic('save')}<span>Getting it ready</span></button>
    <label class="btn">Restore from a backup<input class="sr" type="file" accept=".json,application/json" data-file="restore"></label>
    <button class="btn" data-act="findAlike">Find look-alike recipes</button>
    <button class="link" data-act="notNow">Not now</button></div></div>`;
}
const b64 = (buf) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => no(f.error); f.readAsDataURL(new Blob([buf])); });
const unb64 = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
// The file is made before the button is tapped, because iPhone only opens the share sheet straight from a tap.
async function prepareBackup() {
  backupFile = null; const n = ++seq, changes = S.backup.changed;
  try {
    const parts = [`{"app":"recipe-app","version":1,"saved":${JSON.stringify(new Date().toISOString())},"have":${JSON.stringify(S.have)},"list":${JSON.stringify(S.list)},"aisles":${JSON.stringify(S.aisles)},"mine":${JSON.stringify(S.mine)},"apart":${JSON.stringify(S.apart)},"recipes":${JSON.stringify([...recipes.values()])},"photos":[`];
    let first = true;
    for (const id of await ask(store('photos').getAllKeys())) {
      const p = await ask(store('photos').get(id)); if (!p) continue;
      parts.push(new Blob([(first ? '' : ',') + JSON.stringify({ id: p.id, type: p.type, full: await b64(p.full), thumb: await b64(p.thumb) })])); first = false;
      if (n !== seq) return;
    }
    parts.push(']}');
    if (n !== seq) return;
    backupFile = { file: new File(parts, `recipes-backup-${today()}.json`, { type: 'application/json' }), changes };
    const b = $('#saveBackup'); if (b) { b.disabled = false; $('span', b).textContent = isApple ? 'Save to Files' : 'Save backup file'; }
  } catch (e) { console.error(e); toast('The backup could not be made. Please try again.'); }
}
async function saveBackup() {
  if (!backupFile) return;
  const { file, changes } = backupFile;
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('That did not open. Please try again.'); return; }
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  S.backup.last = Date.now(); S.backup.changed = Math.max(0, S.backup.changed - changes); await saveState();
  ui.due = false; toast(isApple ? 'Backed up' : 'Backup saved to your downloads'); go('');
}

// Only take from a backup file what a recipe is supposed to contain.
function clean(data) {
  if (data?.app !== 'recipe-app' || !Array.isArray(data.recipes)) throw new Error('Not a recipe backup');
  const str = (v, n = 5000) => (typeof v === 'string' ? v.slice(0, n) : ''), num = (v) => (Number.isFinite(v) ? v : 0), okId = (v) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v), strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);
  const photos = new Map();
  for (const p of Array.isArray(data.photos) ? data.photos : []) if (okId(p?.id) && p.type === 'image/jpeg' && typeof p.full === 'string' && typeof p.thumb === 'string') photos.set(p.id, { id: p.id, type: p.type, full: unb64(p.full), thumb: unb64(p.thumb) });
  const photo = (id) => (photos.has(id) ? id : null);
  const list = data.recipes.filter((r) => okId(r?.id) && str(r.name).trim()).map((r) => ({
    id: r.id, ...(okId(r.group) && { group: r.group, version: str(r.version, 40), main: r.main === true }), name: str(r.name, 200), section: SECTIONS[r.section] ? r.section : 'Other', serves: str(r.serves, 120), time: str(r.time, 120), ...(strs(r.tags).length && { tags: strs(r.tags).slice(0, 40).map((t) => t.slice(0, 30)) }), ingredients: strs(r.ingredients), steps: strs(r.steps), note: str(r.note), fav: r.fav === true, photo: photo(r.photo),
    made: (Array.isArray(r.made) ? r.made : []).filter((m) => okId(m?.id) && /^\d{4}-\d\d-\d\d$/.test(m.date)).map((m) => ({ id: m.id, date: m.date, photo: photo(m.photo) })).sort((a, b) => b.date.localeCompare(a.date)), created: num(r.created), updated: num(r.updated) }));
  const L = data.list || {};
  return { photos, apart: strs(data.apart), aisles: Object.fromEntries(Object.entries(data.aisles || {}).filter(([k, v]) => k.length < 200 && Kitchen.ORDER.includes(v))), mine: Object.fromEntries(Object.values(data.mine || {}).filter((x) => str(x?.name, 40).trim() && GROUPS.includes(x.group)).map((x) => [Kitchen.keyOf(x.name), { name: str(x.name, 40), group: x.group }])), recipes: list, have: strs(data.have), list: { ids: strs(L.ids), got: Object.fromEntries(Object.entries(L.got || {}).filter(([, v]) => v === true)), out: Object.fromEntries(Object.entries(L.out || {}).filter(([, v]) => v === true)), extra: (Array.isArray(L.extra) ? L.extra : []).filter((x) => okId(x?.id) && str(x.text)).map((x) => ({ id: x.id, text: str(x.text, 200) })) } };
}
async function restore(file) {
  let d;
  try { d = clean(JSON.parse(await file.text())); } catch (e) { console.error(e); toast('That file is not a recipe backup.'); return; }
  if (!await confirmSheet('Add this backup?', `It has ${d.recipes.length} recipe${d.recipes.length === 1 ? '' : 's'} and ${d.photos.size} photo${d.photos.size === 1 ? '' : 's'}. They are added to what is here, and nothing on this device is replaced.`, 'Add it', 'Cancel')) return;
  const inFile = new Set(d.recipes.map((r) => r.id)), fresh = (r) => !r.updated && !r.made.length, now = Date.now();
  // put: what gets written. host: which recipe here a backup's group belongs with. at: where a backup recipe ended up.
  const put = new Map(), host = new Map(), at = new Map(), adds = [], clash = [], here = (id) => put.get(id) || recipes.get(id); let same = 0;
  for (const t of d.recipes) {
    const own = recipes.get(t.id), twin = own ? versions(own).find((v) => sameRecipe(v, t)) : [...recipes.values()].find((v) => canFold(v, t) && Kitchen.alike(v, t)), mine = own || twin;
    if (!mine) { adds.push(t); continue; }
    at.set(t.id, mine.id); if (t.group) host.set(t.group, mine.id);
    if (own && fresh(t)) { same++; continue; }
    if (own && fresh(own)) { put.set(own.id, { ...t, ...(own.group && { group: own.group, version: own.version, main: own.main }) }); continue; } // a starter nobody here has touched
    const both = combine(here(mine.id), { ...t, photo: twin || !own ? t.photo : null });
    if (JSON.stringify(both) !== JSON.stringify(here(mine.id))) put.set(mine.id, { ...both, updated: now }); else if (twin) same++;
    if (own && !twin) clash.push(t);
  }
  let kept = 0;
  if (clash.length) {
    const v = await choose(clash.length > 1 ? `${clash.length} recipes are different` : `${clash[0].name} is different`, `<p>${clash.length > 1 ? `${esc(clash.slice(0, 5).map((c) => c.name).join(', '))}${clash.length > 5 ? ' and more' : ''} are not the same here and in the backup.` : 'It is not the same here and in the backup.'} Keep both as versions, or only what is here?</p>`, [['both', 'Keep both as versions', 'btn red'], ['here', "Keep only what's here"], ['', 'Cancel', 'link']]);
    if (!v) return toast('Nothing was changed.');
    if (v === 'both') for (const t of clash) {
      const base = here(t.id), day = new Date(t.updated || now).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), days = new Set([...photoIds(base), ...t.made.map((m) => m.photo)]);
      const { old, added } = joinHere(base, [{ ...t, id: uid(), fav: false, made: [], photo: days.has(t.photo) ? null : t.photo, version: `Backup ${day}` }]); [...old, ...added].forEach((r) => put.set(r.id, { ...r, updated: now })); kept++;
    }
  }
  function joinHere(base, news) { // joinAs, but seeing what is already waiting to be written
    const was = new Map(recipes); put.forEach((r, id) => recipes.set(id, r)); try { return joinAs(recipes.get(base.id), news); } finally { recipes.clear(); was.forEach((r, id) => recipes.set(id, r)); }
  }
  for (const t of adds) {
    const h = t.group && (host.get(t.group) || [...recipes.values()].find((r) => r.group === t.group || r.id === t.group)?.id);
    if (h) { const { old, added } = joinHere(here(h), [t]); [...old, ...added].forEach((r) => put.set(r.id, r)); } else put.set(t.id, t);
  }
  // Starter recipes deleted before the backup stay deleted, unless they have been changed here.
  const drop = [...recipes.values()].filter((r) => r.id.startsWith('starter-') && !r.updated && !inFile.has(r.id) && !put.has(r.id));
  const photos = [...new Set([...put.values()].flatMap(photoIds))].filter((id) => !thumbs.has(id) && d.photos.has(id)).map((id) => d.photos.get(id)), before = structuredClone(S);
  d.have.forEach(addHave); S.aisles = { ...d.aisles, ...S.aisles }; S.mine = { ...d.mine, ...S.mine }; guessNames = null; S.apart = [...new Set([...S.apart, ...d.apart])];
  if (!S.list.ids.length && !S.list.extra.length) S.list = { ...d.list, ids: [...new Set(d.list.ids.map((id) => at.get(id) || id))] };
  try { await write((t) => { photos.forEach((p) => t.photos.put(p)); drop.forEach((r) => t.recipes.delete(r.id)); put.forEach((r) => t.recipes.put(r)); changed(t); }); } catch (e) { S = before; return failed(e); }
  drop.forEach((r) => recipes.delete(r.id)); photos.forEach(addThumb); put.forEach((r) => recipes.set(r.id, r));
  go(''); const n = adds.length, u = put.size - n - kept, said = [n && `${n} added`, kept && `${kept} kept as versions`, !n && !kept && u > 0 && 'Cooking dates, notes and photos combined'].filter(Boolean).join(', ') || 'Everything in that backup is already here';
  toast(said); if (n) { const { joined } = await reviewAlike(adds.map((r) => r.id)); if (joined) { toast(`${said}, ${joined} merged`); render(true); } }
}

/* ---------- taps ---------- */
const current = () => recipes.get(route[1]);
const update = async (r, photos) => { try { await saveRecipe(r, photos); render(true); return true; } catch (e) { failed(e); return false; } };
const setList = (ids) => { S.list.ids = ids.filter((id) => recipes.has(id)); saveState(); };
const ACT = {
  back, backup: () => { ui.due = false; go('backup'); }, pick: () => go('pick'), edit: () => go('edit/' + route[1]), closeSheet: () => { if (madeState?.photo) dropThumb(madeState.photo.id); madeState = null; closeSheet(); },
  cat: (b) => { ui.cat = b.dataset.v; document.querySelectorAll('.chips .chip').forEach((c) => c.setAttribute('aria-pressed', c === b)); $('#cards').innerHTML = cards(); },
  tipOff: () => { S.tipOff = true; saveState(); render(true); },
  side: (b) => { ui.side = b.dataset.v; render(true); },
  tick: (b) => { const s = ui.ticks[route[1] + ui.side] ??= new Set(), i = +b.dataset.i; s.has(i) ? s.delete(i) : s.add(i); b.classList.toggle('done', s.has(i)); b.setAttribute('aria-pressed', s.has(i)); },
  fav: () => update({ ...current(), fav: !current().fav }),
  shareRecipe: () => shareRecipe(current()),
  made: () => madeSheet(current()), log: (b) => logSheet(current(), b.dataset.id),
  useCover: async (b) => { const r = current(), m = r.made.find((x) => x.id === b.dataset.id); closeSheet(); await update({ ...r, photo: m.photo }); },
  unphoto: async (b) => {
    const r = current(), m = r.made.find((x) => x.id === b.dataset.id), main = r.photo === m.photo; closeSheet();
    if (await confirmSheet('Remove this photo?', `${short(m.date)} stays on this recipe without a photo.${main ? ' This is also the main photo, so it goes from there too.' : ''}`, 'Remove photo')) await update({ ...r, photo: main ? null : r.photo, made: r.made.map((x) => (x === m ? { ...x, photo: null } : x)) });
  },
  unmake: async (b) => { const r = current(), m = r.made.find((x) => x.id === b.dataset.id); closeSheet(); if (await confirmSheet('Remove this day?', `${short(m.date)} comes off this recipe${m.photo && m.photo !== r.photo ? ', along with its photo' : ''}.`, 'Remove')) await update({ ...r, made: r.made.filter((x) => x !== m) }); },
  shopThis: () => { if (!S.list.ids.includes(route[1])) setList([...S.list.ids, route[1]]); go('list'); },
  toPantry: () => { ui.make = false; go('have'); },
  pantrySide: (b) => { ui.make = !!b.dataset.v; render(); $('.seg [aria-pressed=true]').focus({ preventScroll: true }); },
  haveAdd: (b) => { ui.quick = true; addHave(b.dataset.v); saveState(); render(true); },
  haveDrop: (b) => { S.have.splice(+b.dataset.i, 1); saveState(); render(true); },
  own: () => ownSheet(),
  ownMove: async (b) => { const x = S.mine[b.dataset.k]; closeSheet(); const g = await askGroup(x.name, x.group, 'Cancel'); if (g) { keepOwn(x.name, g); render(true); } ownSheet(); },
  ownDrop: (b) => { delete S.mine[b.dataset.k]; delete S.aisles[b.dataset.k]; guessNames = null; saveState(); render(true); ownSheet(); },
  haveClear: async () => { if (await confirmSheet('Empty your pantry?', 'Everything in it is taken out. Recipes stay.', 'Empty it')) { S.have = []; saveState(); render(true); } },
  needShop: (b) => { const id = b.dataset.id, on = S.list.ids.includes(id); setList(on ? S.list.ids.filter((x) => x !== id) : [...S.list.ids, id]); toast(on ? 'Taken off your shopping list' : 'What you need is on your shopping list'); render(true); },
  pickOne: (b) => { const id = b.dataset.id; ui.pick.has(id) ? ui.pick.delete(id) : ui.pick.add(id); b.setAttribute('aria-pressed', ui.pick.has(id)); drawNav('pick'); },
  makeList: () => { setList([...ui.pick]); history.replaceState(history.state, '', '#/list'); render(); },
  got: (b) => { const k = b.dataset.k, on = !S.list.got[k]; if (on) S.list.got[k] = true; else delete S.list.got[k]; saveState(); b.classList.toggle('done', on); b.setAttribute('aria-pressed', on); $('#bought').innerHTML = boughtBtn(); },
  putAway: () => {
    const L = bought(), typed = new Set(L.map((i) => i.k)); if (!L.length) return;
    for (const i of L) { addHave(pantryName(i)); delete S.list.got[i.k]; delete S.list.out[i.k]; }
    S.list.extra = S.list.extra.filter((x) => !typed.has('+' + x.id));
    saveState(); render(true); toast(`${L.length} thing${L.length === 1 ? ' is' : 's are'} in your pantry`);
  },
  move: (b) => moveSheet(b.dataset.k),
  moveTo: (b) => { S.aisles[b.dataset.k] = b.dataset.v; saveState(); closeSheet(); render(true); toast(`${b.dataset.n.charAt(0).toUpperCase() + b.dataset.n.slice(1)}: ${b.dataset.v}`); },
  outOf: (b) => { S.list.out[b.dataset.k] = true; saveState(); render(true); },
  clearList: async () => { if (await confirmSheet('Clear the list?', 'Your recipes stay. Only the shopping list is emptied.', 'Clear the list')) { S.list = { ids: [], got: {}, out: {}, extra: [] }; saveState(); render(); } },
  sendList: async () => {
    const buy = toBuy(), left = Kitchen.ORDER.flatMap((a) => { const g = buy.filter((i) => i.aisle === a && !S.list.got[i.k]); return g.length ? [a, ...g.map((i) => '- ' + i.text + (i.optional ? ' (optional)' : '')), ''] : []; }).join('\n').trim();
    if (!left) return toast('Everything is ticked off.');
    if (navigator.share) { try { await navigator.share({ text: left }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(left); toast('List copied'); } catch { toast('The list could not be copied.'); }
  },
  useAmt: (b) => {
    const box = b.parentNode, el = box.closest('.item'), t = el ? rowAmt(el) : $('#addAmt'); t.value = b.dataset.v; box.innerHTML = '';
    checkAmt(t, el); if (el) syncRows(el.parentNode); (el ? rowText(el) : $('#addLine')).focus();
  },
  useGuess: (b) => {
    const box = b.parentNode, el = box.closest('.item'), n = b.dataset.v, t = el ? rowText(el) : $('#have, #addLine', box.previousElementSibling); box.innerHTML = '';
    if (t.id === 'have') { addHave(n); saveState(); return render(true); }
    const x = Kitchen.split(t.value), amt = el ? rowAmt(el) : $('#addAmt'); if (x.amount && !amt.value.trim()) amt.value = x.amount;
    t.value = n; t.focus(); t.setSelectionRange(n.length, n.length); if (el) syncRows(el.parentNode);
  },
  tour: () => startTour(), tourEnd: endTour, tourBack: () => { tour.i--; showTour(); }, tourNext: () => { if (tour.i === tour.steps.length - 1) return endTour(); tour.i++; showTour(); },
  rowOpt: (b) => { const el = b.closest('.item'); setOpt(el, !el.dataset.opt); syncRows(el.parentNode); },
  setMain: async () => {
    const r = current();
    try { await saveRecipe({ ...r, main: true }, [], versions(r).filter((v) => v !== r && v.main).map((v) => ({ ...v, main: false }))); } catch (e) { return failed(e); }
    toast(`${r.version} is now the default`); render(true);
  },
  versionSheet: () => versionSheet(current()),
  mergeSheet: () => mergeSheet(current()),
  mergePick: (b) => { const x = recipes.get(b.dataset.id); closeSheet(); mergeAsk(current(), x); },
  splitOff: async () => {
    const r = current(), left = versions(r).filter((v) => v !== r), name = title(r); if (!await confirmSheet('Make it its own recipe?', `It will be called ${name}. The other version${left.length > 1 ? 's stay' : ' stays'} where ${left.length > 1 ? 'they are' : 'it is'}.`, 'Split it off', 'Cancel')) return;
    // The group can be named after this recipe's own id, so the ones left behind may need a new one.
    const { group, version, main, ...own } = r, g = group === r.id ? left[0].id : group; S.apart.push([r.id, g].sort().join(' '));
    try { await saveRecipe({ ...own, name }, [], left.map((v) => ({ ...v, group: g, main: v === mainOf(left) }))); } catch (e) { return failed(e); }
    toast('Now its own recipe'); render(true);
  },
  findAlike: async () => { const firsts = new Map(sorted().map((r) => [groupKey(r), r.id])), { asked, joined } = await reviewAlike([...firsts.values()]); toast(joined ? `Merged ${joined}` : asked ? 'Nothing was merged' : 'No look-alikes found'); render(true); },
  version: (b) => { if (b.dataset.id !== route[1]) { history.replaceState(history.state, '', '#/r/' + b.dataset.id); render(true); } },
  rowAdd: (b) => { const box = $(`[data-rows=${b.dataset.v}]`), empty = [...box.children].find(rowEmpty); if (empty) return rowFocus(empty); box.insertAdjacentHTML('beforeend', rowHtml(b.dataset.v, '')); rowFocus(box.lastElementChild); syncRows(box); },
  rowDrop: (b) => { const el = b.closest('.item'), box = el.parentNode; if (box.children.length > 1) el.remove(); else el.outerHTML = rowHtml(box.dataset.rows, ''); syncRows(box); },
  stepTimerOff: (b) => editTimer(b.closest('.item'), +b.dataset.secs, false),
  timerStart: (b) => {
    const t = chipTimer(b); if (!t) return startTimer(+b.dataset.secs, b.dataset.label, route[1], +b.dataset.step);
    if (isDone(t)) S.timers = S.timers.filter((x) => x !== t); else pauseTimer(t);
    timersChanged();
  },
  timerSheet: (b) => timerSheet(b.closest('.item')),
  ringSheet: () => ringSheet(), ringSet: (b) => { S.ring = b.dataset.v; saveState(); syncTrack(); ringSheet(); }, ringTest: () => { closeSheet(); startTimer(60, 'Test', ''); },
  timerPick: (b) => pickTime(+b.dataset.secs),
  timerPause: (b) => { pauseTimer(timer(b)); timersChanged(); },
  timerMore: (b) => { const t = timer(b); if (t.left != null) t.left += 60000; else t.end = Math.max(t.end, Date.now()) + 60000; timersChanged(); },
  timerStop: (b) => { S.timers = S.timers.filter((t) => t.id !== b.dataset.id); timersChanged(); },
  tagSet: (b) => { const t = b.dataset.v, L = formState.v.tags, off = L.filter((x) => lowTag(x) !== lowTag(t)); setTags(off.length < L.length ? off : [...L, t]); $(`#tagPick [data-v="${CSS.escape(t)}"]`)?.focus(); },
  tagAdd: () => { const box = $('#newTag'), L = box.value.split(',').map(tidyTag).filter(Boolean); if (L.length) setTags(joinTags(formState.v.tags, L)); box.value = ''; box.focus(); },
  tagFilter: (b) => { const t = b.dataset.v, on = !ui.tags.includes(t); ui.tags = on ? [...ui.tags, t] : ui.tags.filter((x) => x !== t); b.setAttribute('aria-pressed', on); $('#cards').innerHTML = cards(); },
  tagGo: (b) => { ui.tags = usedTags().filter((t) => lowTag(t) === lowTag(b.dataset.v)); ui.cat = 'All'; ui.q = ''; go(''); },
  section: (b) => { formState.v.section = b.dataset.v; formState.dirty = true; b.parentNode.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', c === b)); saveDraft(); },
  closeForm: async () => { if (formState.dirty && !await confirmSheet('Leave without saving?', 'What you typed will be lost.', 'Leave', 'Keep editing')) return; endForm(); saveState(); back(); },
  delete: async () => {
    const r = current(), left = versions(r).filter((v) => v !== r); if (!await confirmSheet(left.length ? 'Delete this version?' : 'Delete this recipe?', `${title(r)}, its photos and the days you made it will be gone for good.${left.length ? ' The other versions stay.' : ''}`, 'Delete')) return;
    endForm();
    try { await write((t) => { t.recipes.delete(r.id); photoIds(r).forEach((id) => t.photos.delete(id)); S.list.ids = S.list.ids.filter((x) => x !== r.id); changed(t); }); } catch (e) { return failed(e); }
    photoIds(r).forEach(dropThumb); recipes.delete(r.id); toast('Deleted'); history.replaceState(null, '', left.length ? '#/r/' + mainOf(left).id : '#/'); render();
  },
  keep: async () => {
    const r = { ...shared.r, id: uid(), fav: false, photo: null, made: [], created: Date.now() }, open = (id) => { history.replaceState(history.state, '', '#/r/' + id); render(); };
    const mine = [...recipes.values()].find((x) => sameRecipe(x, r) && Kitchen.alike(x, r)); let into = [];
    if (mine) { const v = await choose('You already have this one', `<p>${esc(title(mine))} has the same ingredients and steps.</p>`, [['open', 'Open mine', 'btn red'], ['copy', 'Save another copy'], ['', 'Cancel', 'link']]); if (!v) return; if (v === 'open') return open(mine.id); } else {
      const j = await askJoin(r); if (!j) return;
      if (j.base) { const { old, added } = joinAs(j.base, [r]); Object.assign(r, added[0]); into = old; }
    }
    try { await saveRecipe(r, [], into); } catch (e) { return failed(e); }
    toast(into.length ? `Added to ${r.name} as ${r.version}` : 'Saved to your recipes'); open(r.id);
  },
  copyLink: async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch { toast('The link could not be copied.'); } },
  saveBackup, notNow: () => { S.backup.asked = Date.now(); saveState(); ui.due = false; go(''); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b); });
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  if (f.dataset.form === 'recipe') return submitRecipe($('button.red', f));
  if (f.dataset.form === 'made') return saveMade();
  if (f.dataset.form === 'version') return addVersion(f);
  if (f.dataset.form === 'addLine') {
    const old = current(), I = ui.side === 'I', k = I ? 'ingredients' : 'steps', text = $('#addLine').value, amt = I ? $('#addAmt').value.trim() : '';
    if (I && !checkAmt($('#addAmt'))) { toast(AMT_HELP); return $('#addAmt').focus(); }
    if (amt && !text.trim()) return $('#addLine').focus();
    const add = amt ? [Kitchen.join($('#addAmt').value, text)] : lines(text, !I).map((l) => { if (!I) return l; const x = Kitchen.split(l); return Kitchen.join(x.amount, x.name, x.optional); });
    if (add.length) update({ ...old, [k]: [...old[k], ...add] }).then(async (ok) => { if (ok && I) await askNew(add.map(nameOf)); if (ok) $(I ? '#addAmt' : '#addLine')?.focus({ preventScroll: true }); });
    return;
  }
  if (f.dataset.form === 'timer') {
    const secs = Math.round(Number(f.elements.h.value) * 3600 + Number(f.elements.m.value) * 60);
    return secs >= 1 && secs <= 86400 ? pickTime(secs) : toast('Type a time up to 24 hours.');
  }
  const input = $('input', f), v = input.value.trim(); if (!v) return;
  if (f.dataset.form === 'link') { const m = v.match(/#\/s\/([\w-]+)/); return m ? go('s/' + m[1]) : toast('That is not a shared recipe link.'); }
  if (f.dataset.form === 'have') {
    const names = v.toLowerCase().split(/[,\n]+/).map((s) => s.trim()).filter(Boolean); names.forEach(addHave); saveState(); render(true);
    return askNew(names.map(nameOf)).then((kept) => { if (kept) render(true); $('#have')?.focus({ preventScroll: true }); });
  }
  S.list.extra.push({ id: uid(), text: v });
  saveState(); render(true); $('#' + input.id).focus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'newTag') { e.preventDefault(); return ACT.tagAdd(); }
  const t = e.target, el = t.closest?.('.item');
  if (e.key === 'Enter' && t.dataset && isAmt(t)) {
    e.preventDefault(); const best = Kitchen.measure(t.value) === null && $('[data-act=useAmt]', guessBox(t)); // "2 tb" and Enter gives 2 tbsp
    return best ? ACT.useAmt(best) : (el ? rowText(el) : $('#addLine')).focus();
  }
  if (!el || !(t.dataset.row || 'amt' in t.dataset)) return;
  if (e.key !== 'Backspace' || t.value) return;
  if (!rowEmpty(el)) { if (t.dataset.row) { e.preventDefault(); rowAmt(el).focus(); } return; }
  const box = el.parentNode, prev = el.previousElementSibling; if (!prev) return;
  e.preventDefault(); const p = rowText(prev); p.focus(); p.setSelectionRange(p.value.length, p.value.length); el.remove(); syncRows(box);
});
// A list pasted into the small amount box still becomes rows.
document.addEventListener('paste', (e) => {
  const t = e.target, text = e.clipboardData?.getData('text') || ''; if (!t.dataset || !('amt' in t.dataset) || !/\n/.test(text.trim())) return;
  e.preventDefault(); const n = rowText(t.closest('.item')); n.value = text + (n.value ? '\n' + n.value : ''); rowInput(n, 'insertFromPaste');
});
document.addEventListener('focusout', (e) => {
  const a = e.target; if (a.dataset && isAmt(a) && a.isConnected && !e.relatedTarget?.closest('.guesses')) { const row = a.closest('.item'), was = a.value; checkAmt(a, row); if (row && formState && was !== a.value) syncRows(row.parentNode); }
  const el = e.target.dataset?.row === 'ingredients' && e.target.closest('.item'); if (el && el.isConnected && formState && !rowAmt(el).value) { const was = rowText(el).value; rowSplit(el); if (was !== rowText(el).value) syncRows(el.parentNode); } 
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { ui.q = t.value; $('#cards').innerHTML = cards(); }
  else if (t.dataset.row || 'amt' in t.dataset) { if ('amt' in t.dataset) { t.removeAttribute('aria-invalid'); $('.why', t.closest('.item')).hidden = true; } rowInput(t, e.inputType); }
  else if (t.closest('[data-form=recipe]')) formInput(t);
  else if (t.closest('[data-form=made]') && madeState && t.name) madeState[t.name] = t.value;
  if (t.isConnected && 'guess' in t.dataset) guess(t); else clearGuesses();
});
document.addEventListener('focusin', (e) => {
  // The row being typed in shows its Optional button, and keeps it until she types in another one.
  const row = e.target.matches('.item textarea, .item input') && e.target.closest('.item'); if (row) document.querySelectorAll('.item.on').forEach((x) => x !== row && x.classList.remove('on')); if (row) row.classList.add('on');
  guessNames = null; const t = e.target; const tidy = () => clearGuesses(t.closest('.guesses') || ('guess' in t.dataset ? guessBox(t) : null));
  if (pressed) afterPress = tidy; else tidy(); });
// Suggestions closing moves the page, so wait until the tap is over or it would miss what she tapped.
let pressed = false, afterPress = null;
document.addEventListener('pointerdown', () => { pressed = true; }, true);
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => setTimeout(() => { pressed = false; afterPress?.(); afterPress = null; }, 30), true);
document.addEventListener('change', async (e) => {
  const t = e.target, kind = t.dataset.file; if (!kind) return;
  if (kind === 'restore') { const f = t.files[0]; t.value = ''; if (f) restore(f); return; }
  const F = formState, M = madeState, r = current(), p = await pickPhoto(t); if (!p) return;
  if (kind === 'form' && F && F === formState) { if (F.photo) dropThumb(F.photo.id); addThumb(p); F.photo = p; F.dirty = true; render(true); }
  else if (kind === 'made' && M && M === madeState) { if (M.photo) dropThumb(M.photo.id); addThumb(p); M.photo = p; madeSheet(r); }
  else if (kind === 'cover' && r) await update({ ...recipes.get(r.id), photo: p.id }, [p]);
});
document.addEventListener('toggle', (e) => { if (e.target.id === 'quick') ui.quick = e.target.open; else if (e.target.dataset?.g) ui.groups[e.target.dataset.g] = e.target.open; }, true);
$('#dlg').addEventListener('cancel', () => { if (madeState?.photo) dropThumb(madeState.photo.id); madeState = null; });

let popped = false, here = location.hash;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
addEventListener('scroll', () => { ui.scroll[here] = scrollY; }, { passive: true });
addEventListener('popstate', () => { popped = history.state?.in === true || history.state?.top === true; });
addEventListener('hashchange', () => {
  closeSheet(); madeState = null;
  const wasBack = popped; popped = false;
  if (!wasBack) history.replaceState({ in: true }, '');
  render(wasBack ? 'back' : false); here = location.hash;
});

/* ---------- start ---------- */
(async () => {
  try {
    db = await openDb();
    const [R, saved] = await Promise.all([ask(store('recipes').getAll()), ask(store('kv').get('state'))]);
    if (saved) { S = { ...S, ...saved }; const was = S.have; S.have = []; was.forEach(addHave); }
    R.forEach((r) => recipes.set(r.id, r));
    await new Promise((ok, no) => { const c = store('photos').openCursor(); c.onsuccess = () => { if (!c.result) return ok(); const { id, type, thumb } = c.result.value; addThumb({ id, type, thumb }); c.result.continue(); }; c.onerror = () => no(c.error); });
    if (!S.started) {
      S.started = S.sample = S.tidied = true; S.backup.asked = Date.now(); // the first monthly reminder comes 30 days from now
      await write((t) => { STARTERS.forEach((r) => t.recipes.put(r)); saveState(t); });
      STARTERS.forEach((r) => recipes.set(r.id, r));
    } else if (!S.sample) {
      // Apps set up earlier get the newer banana bread, but only if theirs was never changed.
      S.sample = true; const was = recipes.get(SAMPLE), swap = was && !was.updated ? STARTERS.filter((r) => r.group === SAMPLE) : [];
      await write((t) => { swap.forEach((r) => t.recipes.put(r)); saveState(t); });
      swap.forEach((r) => recipes.set(r.id, r));
    }
  } catch (e) {
    console.error(e); $('#view').innerHTML = '<div class="empty stack"><h1 style="font-size:32px">Recipes could not open</h1><p>This browser is not letting the app store anything. Private browsing can cause that. Try a normal window.</p></div>'; return;
  }
  history.replaceState({ top: true }, '');
  if (backupDue() && /^#?\/?$/.test(location.hash)) { ui.due = true; history.replaceState({ top: true }, '', '#/backup'); }
  here = location.hash; render(); if (S.timers.length) drawTimers();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
// Phones keep the app open for days, so check again whenever it comes back into view.
document.addEventListener('visibilitychange', () => { if (!document.hidden && db && !tour && !$('#dlg').open && route[0] === '' && backupDue()) { ui.due = true; go('backup'); } });
