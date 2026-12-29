'use strict';
const core = STCore.createCore(STNative);
const $ = (s, el = document) => el.querySelector(s);
const t = (key, ...a) => STI18n.t(STNative.lang(), key, ...a);   // Sprache: Einstellung oder Systemsprache
// feste Texte der Seite (data-i18n="Schlüssel", data-i18n-ph = Platzhalter, data-i18n-title/-aria = Hinweis/Beschriftung)
function applyStatic() {
  document.documentElement.lang = STNative.lang();
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = t(e.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.i18nAria)); });
  document.querySelectorAll('#set-rows [data-f=name]').forEach(e => { e.placeholder = t('ph.name'); });
  document.querySelectorAll('#set-rows [data-f=max]').forEach(e => { e.placeholder = t('ph.max'); });
  if ($('#version').textContent) $('#version').textContent = t('set.version', window.APP_VERSION || '?');
}
applyStatic();
let cfg = {speakers: [], groups: []}, state = [], dragging = false, inflight = 0, lastRefresh = 0, refSeq = 0, refRun = 0, drawnSig = '';
const pending = {};            // Knopf-Schlüssel -> Ablaufzeit (Infinity solange der Befehl läuft)
// Virtuelle Balance (Gruppe ohne Stereopaar): gleiche Rechnung wie core.js doDuo; damit lassen sich Gesamtlautstärke und Balance
// aus den Boxen zurücklesen, ohne dass sie "wandern" (Zugewandte Seite wird bis zum Max etwas lauter, abgewandte leiser).
const duoCache = {};   // pro Gruppe: zuletzt gesendete Gesamtlautstärke und Balance
const duoVols = (M, B, cL, cR) => {
  const side = (toward, away, c) => Math.round(away ? M * (1 - away / 100) : Math.min(c, M * (1 + toward / 200)));
  return [side(Math.max(0, -B), Math.max(0, B), cL), side(Math.max(0, B), Math.max(0, -B), cR)];
};
function duoDerive(vl, vr, cL, cR) {
  const lo = Math.min(vl, vr), hi = Math.max(vl, vr);
  if (lo === hi) return {m: lo, b: 0};
  const hiCap = vl < vr ? cR : cL;
  let m, b;
  if (hi < hiCap) { const x = (hi - lo) / 1.5; m = lo + x; b = Math.round(100 * x / m / 5) * 5; }   // zugewandte Seite nicht begrenzt: genau umkehrbar
  else { m = hi; b = Math.round((1 - lo / hi) * 20) * 5; }                                          // begrenzt: nicht eindeutig, Näherung
  return {m: Math.round(m), b: vl < vr ? b : -b};
}
const balCache = {}, balRead = {}; // pro Gruppe: letzte bekannte Stereopaar-Balance / schon gelesen?
const newId = () => Math.random().toString(36).slice(2, 8);

// ---- gemerkter Zustand der Oberfläche: Reihenfolge, aufgeklappte Einträge
const UI_KEY = 'finglongerer.ui';
const ui = {order: [], open: {}, sort: false, tab: 'bose', tabs: {bose: true, tv: true, ha: true}, seq: null, urlTo: '', haPage: ''};
try { const r = STNative.storage.getItem(UI_KEY); if (r) { const o = JSON.parse(r); ui.order = Array.isArray(o.order) ? o.order : []; ui.open = o.open && typeof o.open === 'object' ? o.open : {}; ui.urlTo = typeof o.urlTo === 'string' ? o.urlTo : ''; ui.tab = ['tv', 'ha'].includes(o.tab) ? o.tab : 'bose'; if (o.tabs) ui.tabs = {bose: o.tabs.bose !== false, tv: o.tabs.tv !== false, ha: o.tabs.ha !== false}; if (o.seq) ui.seq = o.seq; ui.haPage = typeof o.haPage === 'string' ? o.haPage : ''; } } catch (e) { /* neu anfangen */ }
{ const first = Object.keys(ui.open).find(k => /^[gb]:/.test(k) && ui.open[k]);   // alte Stände: nur einen offen lassen
  Object.keys(ui.open).forEach(k => { if (/^[gb]:/.test(k) && k !== first) ui.open[k] = false; }); }
const saveUi = () => { try { STNative.storage.setItem(UI_KEY, JSON.stringify({order: ui.order, open: ui.open, tab: ui.tab, tabs: ui.tabs, seq: ui.seq, urlTo: ui.urlTo, haPage: ui.haPage})); } catch (e) { /* egal */ } };
const presetNames = {}, presetLoc = {}, presetRows = {}, presetRow2 = {};

async function api(path, body) {
  // Direkt an die Boxen (kein Server): Kernlogik aus core.js, Transport aus native.js
  const j = await core.route(path, body);
  if (j && j.ok === false) throw new Error(j.error || t('ui.error'));
  return j;
}
let toastTimer;
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', err ? 6000 : 3000);
}
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('data-')) e.setAttribute(k, v); else e[k] = v;
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}

// ---- Gruppen-Hilfen
const gIdx = g => g.members.map(id => cfg.speakers.findIndex(s => s.id === id)).filter(i => i >= 0);
const gState = g => gIdx(g).map(i => state[i]).filter(Boolean);

// ---- Zustandsanzeige der Knöpfe: orange = an, orange blinkend = wartet auf die Box
function pred(key) {
  if (key.startsWith('aux:')) { const s = state[+key.slice(4)]; return !!(s && s.online && s.source === 'AUX'); }
  if (key.startsWith('bt:')) { const s = state[+key.slice(3)]; return !!(s && s.online && s.source === 'BLUETOOTH'); }
  if (key.startsWith('off:')) { const s = state[+key.slice(4)]; return !!(s && s.online && s.standby); }
  if (key.startsWith('p:')) {       // p:<ekey>:<n> -> gewählte Sendertaste (Stand der ersten Box des Eintrags)
    const [, kind, id, n] = key.split(':'), loc = (presetLoc[kind + ':' + id] || {})[n];
    const g = kind === 'g' ? cfg.groups.find(x => x.id === id) : null;
    const sp = g ? gState(g)[0] : state[cfg.speakers.findIndex(x => x.id === id)];
    return !!(loc && sp && sp.online && sp.item === loc);
  }
  const [, gid, what] = key.split(':');
  const g = cfg.groups.find(x => x.id === gid); if (!g) return false;
  const S = gState(g);
  if (what === 'aux') return S.length > 0 && S.every(s => s.online && s.source === 'AUX');
  if (what === 'bt') return S.length > 0 && S.every(s => s.online && s.source === 'BLUETOOTH');
  if (what === 'off') return S.length > 0 && S.every(s => s.online && s.standby);
  if (what === 'on') return S.length > 0 && S.every(s => s.online && !s.standby);
  if (what === 'pair') return S.length === 2 && !!(S[0].group && S[0].group.paired);
  return false;
}
function paint() {
  const now = Date.now();
  for (const k of Object.keys(pending)) if (pred(k) || pending[k] < now) delete pending[k];
  document.querySelectorAll('[data-key]').forEach(b => {
    const k = b.dataset.key; if (!k) return;
    const on = pred(k), w = k in pending && !on;
    b.classList.toggle('lit', on && !w); b.classList.toggle('wait', w);
  });
}
async function act(path, body, btn, keys = []) {
  if (keys.some(k => k in pending)) return; // läuft schon
  inflight++; refSeq++; if (btn) btn.disabled = true;
  keys.forEach(k => { pending[k] = Infinity; }); paint();
  toast(t('ui.sending'));
  try {
    const j = await api(path, body); toast(j.message || t('ui.ok'));
    keys.forEach(k => { if (pending[k] === Infinity) pending[k] = Date.now() + 12000; });
  } catch (e) { toast(e.message, true); keys.forEach(k => { delete pending[k]; }); }
  finally { inflight--; if (btn) btn.disabled = false; await refresh(true); paint(); }
}

// ---- Anzeige: Gruppen und Einzelboxen gleichrangig
const SRC_NAMES = {LOCAL_INTERNET_RADIO: 'src.radio', INTERNET_RADIO: 'src.radio', STORED_MUSIC: 'src.library', PRODUCT: 'src.input', NOTIFICATION: 'src.notice',
  TUNEIN: 'TuneIn', BLUETOOTH: 'BT', AIRPLAY: 'AirPlay', SPOTIFY: 'Spotify', DEEZER: 'Deezer', QPLAY: 'QPlay', AUX: 'AUX'};
const srcName = x => SRC_NAMES[x] ? (SRC_NAMES[x].includes('.') ? t(SRC_NAMES[x]) : SRC_NAMES[x]) : (x ? x.charAt(0) + x.slice(1).toLowerCase().replace(/_/g, ' ') : t('badge.on'));
function sourceBadge(S) {
  if (!S.length || S.every(s => !s.online)) return [t('badge.unreachable'), 'err'];
  const off = S.filter(s => !s.online).length;
  if (off) return [t('badge.nUnreachable', off), 'err'];
  if (S.every(s => s.standby)) return [t('badge.standby'), ''];
  if (S.every(s => s.source === 'AUX')) return ['AUX', 'on'];
  if (S.every(s => s.source === 'BLUETOOTH')) return ['BT', 'on'];
  if (S.every(s => s.source === S[0].source)) return [srcName(S[0].source), 'on'];
  return [t('badge.mixed'), ''];
}
function balText(b) { return ''; }
function volText(m, cap) { return String(m); }

// ---- Laufender Titel und Player-Tasten (Daten der Master-Box)
const RADIO_SRC = new Set(['LOCAL_INTERNET_RADIO', 'INTERNET_RADIO', 'TUNEIN', 'RADIO_BROWSER']);
// Alles, was die Quelle meldet, in Zeilen (nichts abschneiden): Titel, Interpret, Album, Sender; dazu das Cover
function nowInfo(s) {
  if (!s || !s.online || s.standby || s.source === 'AUX') return null;
  const m = s.ma && s.ma.active && s.ma.title ? s.ma : s;       // spielt Music Assistant, gilt dessen Titel
  const lines = [m.title, m.artist, m.album, s.station].filter((v, i, a) => v && a.indexOf(v) === i);
  const art = m.art || s.art || '';
  return lines.length || art ? {lines, art} : null;
}
const ICON = {
  power: '<path d="M11 3h2v10h-2zM7.05 6.05l1.41 1.41A6 6 0 1 0 15.54 7.46l1.41-1.41A8 8 0 1 1 7.05 6.05z"/>',
  prev: '<path d="M6 6h2v12H6zM20 6v12L9.5 12z"/>', next: '<path d="M16 6h2v12h-2zM4 6l10.5 6L4 18z"/>',
  play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>'};
// Stereopaar: ein einziger Ein/Aus-Knopf (Symbol), grau = aus, orange = an
function pwrRow(g) {
  const b = el('button', {class: 'pwr', 'data-act': 'gpwr', 'data-key': 'g:' + g.id + ':on', title: t('ui.on')}); b.setAttribute('aria-label', t('ui.on'));
  b.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true">' + ICON.power + '</svg>';
  return el('div', {class: 'pwrrow'}, b);
}
function playerRow(s) {
  if (!s || !s.online || s.standby || s.source === 'AUX' || s.source === 'PRODUCT') return null;
  const mk = (a, icon, label) => {
    const b = el('button', {'data-act': a, title: label}); b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">' + ICON[icon] + '</svg>';
    return b;
  };
  const viaMa = !!(s.ma && s.ma.active);
  const playing = viaMa ? s.ma.state === 'playing' : s.play !== 'PAUSE_STATE' && s.play !== 'STOP_STATE', skip = viaMa || !RADIO_SRC.has(s.source);
  return el('div', {class: 'player' + (skip ? '' : ' single')},
    skip ? mk('prev', 'prev', t('player.prev')) : null, mk('pp', playing ? 'pause' : 'play', playing ? t('player.pause') : t('player.play')), skip ? mk('next', 'next', t('player.next')) : null);
}
// Umziehen: laufende Musik auf eine andere Box/Gruppe übergeben oder diese dazunehmen
const mvTo = {};
function moveBlock(ekey) {
  const d = el('details', {class: 'movebox'}, el('summary', {text: t('move.title')}));
  const sel = el('select', {'data-role': 'mvto'}), others = entries().filter(e => e.key !== ekey);
  others.forEach(e => sel.append(el('option', {value: e.key, text: e.g ? e.g.name : (cfg.speakers[e.i] || {}).name || '?'})));
  if (mvTo[ekey] && others.some(e => e.key === mvTo[ekey])) sel.value = mvTo[ekey];
  const ref = k => k.startsWith('g:') ? {gid: k.slice(2)} : {idx: cfg.speakers.findIndex(x => 'b:' + x.id === k)};
  const preWake = () => {      // Ziel-Box schon wecken, damit Umziehen nahtloser wird
    const cur = entries().find(e => e.key === ekey); if (!cur || !sel.value) return;
    api('/api/wake', {from: cur.g ? {gid: cur.g.id} : {idx: cur.i}, to: ref(sel.value)}).catch(() => { /* egal */ });
  };
  sel.addEventListener('change', () => { mvTo[ekey] = sel.value; sel.blur(); preWake(); });
  d.append(sel, el('div', {class: 'row2'}, el('button', {text: t('move.go'), 'data-act': 'mvgo'}), el('button', {text: t('move.add'), 'data-act': 'mvadd'})));
  d.open = !!ui.open['m:' + ekey];
  d.addEventListener('toggle', () => { if (!!ui.open['m:' + ekey] !== d.open) { ui.open['m:' + ekey] = d.open; saveUi(); if (d.open) preWake(); } });
  return others.length ? d : null;
}

function entries() {
  const all = cfg.groups.map(g => ({key: 'g:' + g.id, g})).concat(cfg.speakers.map((s, i) => ({key: 'b:' + s.id, i})));
  const byKey = new Map(all.map(e => [e.key, e])), out = [];
  ui.order.forEach(k => { if (byKey.has(k)) { out.push(byKey.get(k)); byKey.delete(k); } });
  byKey.forEach(e => out.push(e));
  return out;
}
const srcRow = (act, key) => el('div', {class: 'row3'},
  el('button', {text: 'AUX', 'data-act': act + 'aux', 'data-key': key('aux')}),
  el('button', {text: 'BT', 'data-act': act + 'bt', 'data-key': key('bt')}),
  el('button', {text: t('btn.off'), 'data-act': act + 'off', 'data-key': key('off')}));

async function loadPresetNames(ekey) {
  if (ekey in presetNames) return;
  presetNames[ekey] = {};
  const card = $('[data-ekey="' + ekey + '"]'); if (!card) return;
  const body = card.dataset.gid ? {gid: card.dataset.gid, action: 'presets'} : {idx: +card.dataset.i};
  try {
    const j = await api(card.dataset.gid ? '/api/group' : '/api/presets', body);
    const names = {}, locs = {}; (j.presets || []).forEach(p => { if (p.name) names[p.n] = p.name; if (p.item) locs[p.n] = p.item; });
    presetNames[ekey] = names; presetLoc[ekey] = locs; presetRows[ekey] = j.rows || 1; presetRow2[ekey] = j.row2 || null; paint();
    document.querySelectorAll('[data-ekey="' + ekey + '"] details.presets').forEach(d => addRow2(d, ekey));
    document.querySelectorAll('[data-ekey="' + ekey + '"] [data-act=preset]').forEach(b => {
      b.textContent = b.dataset.n + (names[b.dataset.n] ? ' · ' + names[b.dataset.n] : ''); });
  } catch (e) { /* ohne Namen */ }
}
// zweite Reihe (Taste doppelt gedrückt, Slots 7-12): nur wenn der STR-Agent sie meldet
function addRow2(d, ekey) {
  if (presetRows[ekey] !== 2 || d.querySelector('.row2box')) return;
  const r2 = presetRow2[ekey], used = r2 ? Object.keys(r2).map(Number).sort((a, b) => a - b) : [7, 8, 9, 10, 11, 12];
  if (!used.length) return;            // zweite Reihe ist leer: gar nicht anzeigen
  const box = el('details', {class: 'row2box'}, el('summary', {text: t('presets.more')}));
  const g2 = el('div', {class: 'pgrid'});
  used.forEach(n => g2.append(el('button', {text: n + (r2 && r2[n] ? ' · ' + r2[n] : ''), 'data-act': 'preset', 'data-n': n})));
  box.append(g2);
  box.open = !!ui.open['q:' + ekey];
  box.addEventListener('toggle', () => { if (!!ui.open['q:' + ekey] !== box.open) { ui.open['q:' + ekey] = box.open; saveUi(); } });
  d.append(box);
}
function presetBlock(ekey) {
  const d = el('details', {class: 'presets'}, el('summary', {text: t('presets.title')}));
  const names = presetNames[ekey] || {}, grid = el('div', {class: 'pgrid'});
  for (let n = 1; n <= 6; n++) grid.append(el('button', {text: n + (names[n] ? ' · ' + names[n] : ''), 'data-act': 'preset', 'data-n': n, 'data-key': 'p:' + ekey + ':' + n}));
  d.append(grid, el('p', {class: 'hint', text: t('presets.hint')})); addRow2(d, ekey);
  d.open = !!ui.open['p:' + ekey];
  d.addEventListener('toggle', () => {
    if (!!ui.open['p:' + ekey] === d.open) return;
    ui.open['p:' + ekey] = d.open; saveUi(); if (d.open) loadPresetNames(ekey);
  });
  if (d.open) setTimeout(() => loadPresetNames(ekey), 0);
  return d;
}

function groupBody(g, ekey) {
  const idx = gIdx(g), S = idx.map(i => state[i] || {name: '?', max: 70}), n = S.length;
  const cap = Math.min(...S.map(s => s.max));
  const vols = S.map(s => (typeof s.volume === 'number' ? s.volume : 0));
  const paired = n === 2 && !!(S[0].group && S[0].group.paired);
  let m = paired ? vols[0] : Math.max(...vols), duoB = 0;
  if (n === 2 && !paired) {
    const cL = S[0].max, cR = S[1].max, c = duoCache[g.id];
    if (c && duoVols(c.m, c.b, cL, cR).every((v, i) => Math.abs(v - vols[i]) <= 1)) { m = c.m; duoB = c.b; }   // Boxen stehen wie zuletzt gesendet: Regler behalten
    else { const d = duoDerive(vols[0], vols[1], cL, cR); m = d.m; duoB = d.b; }
  }
  if (volJob[g.id]) { m = duoCache[g.id].m; duoB = duoCache[g.id].b; }      // Befehl noch unterwegs: gewählter Stand gilt, nicht der alte der Boxen
  const sub = S.map(s => s.name).join(' · ');
  const kids = [
    el('div', {class: 'head'}, el('div', {class: 'sub', text: sub})),
    playerRow(S[0]),
    paired ? pwrRow(g) : srcRow('g', w => 'g:' + g.id + ':' + w),
    el('div', {class: 'vol'},
      el('button', {text: '−', 'data-act': 'gdown'}),
      el('input', {type: 'range', min: 0, max: cap, value: Math.min(m, cap), 'data-role': 'gvol'}),
      el('button', {text: '+', 'data-act': 'gup'}),
      el('span', {class: 'v', text: volText(m, cap)}))];
  if (n === 2) {
    let b = 0;
    if (!paired) { b = duoB; balRead[g.id] = false; }
    else b = balCache[g.id] || 0;
    kids.push(
      el('div', {class: 'vol bal'}, el('span', {class: 'side', text: 'L'}),
        el('input', {type: 'range', min: -100, max: 100, step: 5, value: b, 'data-role': 'gbal'}),
        el('span', {class: 'side', text: 'R'}),
        el('span', {class: 'v', text: balText(b)})),
      el('button', {class: 'pairbtn', text: t('grp.pair'), 'data-act': 'gpairtoggle', 'data-key': 'g:' + g.id + ':pair'}));   // ein Knopf: orange = Paar besteht, Druck löst es, sonst bildet er es
    if (paired && !balRead[g.id]) {
      balRead[g.id] = true;
      api('/api/group', {gid: g.id, action: 'read'}).then(j => {
        if (typeof j.balance !== 'number') return;
        balCache[g.id] = j.balance;
        const r = $('[data-gid="' + g.id + '"] [data-role=gbal]');
        if (r && !dragging) { r.value = j.balance; r.parentElement.querySelector('.v').textContent = balText(j.balance); }
      }).catch(() => { /* Balance bleibt wie sie ist */ });
    }
  }
  kids.push(presetBlock(ekey), moveBlock(ekey));
  return kids;
}
function boxBody(s, i, ekey) {
  const vol = typeof s.volume === 'number' ? s.volume : 0;
  const sub = s.error ? s.error : (s.group && s.group.paired
    ? t('box.pair') + (s.group.role ? ' (' + (s.group.role === 'LEFT' ? t('box.left') : s.group.role === 'RIGHT' ? t('box.right') : s.group.role) + ')' : '')
    : s.ip);
  return [
    el('div', {class: 'sub', text: sub}),
    playerRow(s),
    srcRow('', w => w + ':' + i),
    el('div', {class: 'vol'},
      el('button', {text: '−', 'data-act': 'down', 'data-i': i}),
      el('input', {type: 'range', min: 0, max: s.max, value: Math.min(vol, s.max), 'data-i': i, 'data-role': 'slider'}),
      el('button', {text: '+', 'data-act': 'up', 'data-i': i}),
      el('span', {class: 'v', text: typeof s.volume === 'number' ? String(s.volume) : '-'})),
    presetBlock(ekey), moveBlock(ekey)];
}
// Spielt eine Gruppe (mind. zwei Boxen, alle an, gleicher Inhalt), liegt Titel/Cover bei der Gruppe, nicht bei den Einzelboxen
function inPlayingGroup(i) {
  return cfg.groups.some(g => {
    const idx = gIdx(g); if (idx.length < 2 || !idx.includes(i)) return false;
    const S = idx.map(k => state[k]);
    if (!S.every(x => x && x.online && !x.standby && x.source !== 'AUX' && x.source !== 'BLUETOOTH')) return false;
    return !!S[0].item && S.every(x => x.item === S[0].item) || S.every(x => x.ma && x.ma.active) && new Set(S.map(x => x.ma.title)).size === 1;
  });
}
function entryCard(e, pos, total) {
  const open = !!ui.open[e.key];
  const S = e.g ? gState(e.g) : [state[e.i]].filter(Boolean);
  const name = e.g ? e.g.name : (cfg.speakers[e.i] || {}).name;
  const [btxt, bcls] = sourceBadge(S);
  const right = ui.sort
    ? el('div', {class: 'sortbtns'},
        el('button', {text: '▲', disabled: pos === 0, 'data-act': 'eup'}), el('button', {text: '▼', disabled: pos === total - 1, 'data-act': 'edown'}))
    : el('span', {class: 'chev', text: open ? '▴' : '▾'});
  const head = el('button', {class: 'etoggle', 'data-act': 'toggle', disabled: ui.sort},
    el('span', {class: 'ename', text: name}), el('span', {class: 'badge ' + bcls, text: btxt}), ui.sort ? null : right);
  const props = {class: 'card entry' + (ui.sort ? ' sorting' : ''), 'data-ekey': e.key};
  if (e.g) props['data-gid'] = e.g.id; else props['data-i'] = e.i;
  if (ui.sort) return el('div', props, el('div', {class: 'ehead'}, el('span', {class: 'ename', text: name}), el('span', {class: 'badge ' + bcls, text: btxt}), right));
  const note = !e.g && inPlayingGroup(e.i);       // Box ist Teil einer spielenden Gruppe: Titel und Cover zeigt die Gruppe
  if (note) head.querySelector('.ename').append(el('span', {class: 'gnote', text: ' ♪', title: t('ui.groupPlays')}));
  const card = el('div', props, head), np = note ? null : nowInfo(S[0]);
  if (np) {
    const box = el('div', {class: 'enp'});
    if (np.art) { const im = el('img', {src: np.art, alt: '', loading: 'lazy'}); im.referrerPolicy = 'no-referrer'; im.onerror = () => im.remove(); box.append(im); }
    box.append(el('div', {class: 'enl'}, ...np.lines.map((t, i) => el('div', {class: i ? 'l2' : 'l1', text: t}))));
    card.append(box);
  }
  if (open) card.append(el('div', {class: 'ebody'}, ...(e.g ? groupBody(e.g, e.key) : boxBody(state[e.i] || {name: '?', max: 70}, e.i, e.key))));
  return card;
}

function render() {
  if (dragging) return;
  const ae = document.activeElement; if (ae && ae.tagName === 'SELECT' && ae.dataset.role === 'mvto') return;   // Auswahl nicht wegzeichnen
  drawnSig = JSON.stringify([cfg, state]);
  const box = $('#groups'); box.textContent = '';
  const list = entries();
  if (!list.length) box.append(el('div', {class: 'card'}, el('p', {class: 'hint', text: t('ui.none')})));
  list.forEach((e, pos) => box.append(entryCard(e, pos, list.length)));
  $('#btn-sort').classList.toggle('lit', ui.sort);
  const ma = $('#ma-open'); ma.hidden = !cfg.ma; if (cfg.ma) ma.href = cfg.ma;
  fillUrlTargets();
  paint();
}

async function refresh(force) {
  // Läuft schon eine Abfrage, keine zweite starten: sie würde die erste entwerten, und bei langsamen Boxen käme nie ein Stand an
  if (!force && (document.hidden || inflight || refRun || dragging || ui.tab !== 'bose')) return;   // andere Reiter zeigen keine Boxen: nicht abfragen
  const seq = ++refSeq; refRun++;
  try {
    const j = await api('/api/state');
    if (seq !== refSeq) return;            // inzwischen wurde etwas gestellt oder neu abgefragt: dieser Stand ist überholt
    cfg = j.config; state = j.speakers; lastRefresh = Date.now();
    if (!force && JSON.stringify([cfg, state]) === drawnSig) paint(); else render();   // nichts geändert: nicht neu zeichnen
  } catch (e) { if (seq === refSeq) toast(e.message, true); }
  finally { refRun--; }
}

// ---- Bedienung
// Lautstärke/Balance einer Gruppe: immer nur ein Befehl unterwegs, währenddessen gilt der jeweils neueste Stand (sonst überholen sich die Befehle)
const volJob = {};      // Gruppe -> {next: noch zu sendender Stand}; vorhanden = es läuft ein Befehl
async function volRun(gid) {
  const job = volJob[gid]; let msg = '', err = null;
  inflight++;
  while (job.next) {
    const body = job.next; job.next = null;
    try { msg = (await api('/api/group', body)).message; err = null; } catch (e) { err = e; }
  }
  inflight--; delete volJob[gid];
  if (err) { delete duoCache[gid]; toast(err.message, true); } else toast(msg || t('ui.ok'));
  refresh(true);
}
function gSend(card, volOverride, balMoved) {
  const gid = card.dataset.gid;
  const vol = card.querySelector('[data-role=gvol]'), bal = card.querySelector('[data-role=gbal]');
  const balance = bal ? +bal.value : 0, paired = pred('g:' + gid + ':pair');
  if (balMoved) balCache[gid] = balance;
  const master = volOverride === undefined ? +vol.value : volOverride; duoCache[gid] = {m: master, b: balance};
  const job = volJob[gid], balOpen = job && job.next && job.next.balance != null;      // noch nicht gesendete Balance nicht verlieren
  const body = {gid, action: 'volume', master, balance: paired && !balMoved && !balOpen ? null : balance};
  refSeq++;
  if (job) { job.next = body; return; }
  volJob[gid] = {next: body}; volRun(gid);
}
// Langer Druck auf eine Sendertaste: speichert, was gerade läuft
let holdTimer = null, held = false;
const holdEnd = () => { clearTimeout(holdTimer); holdTimer = null; };
function holdStart(b) {
  held = false; holdEnd();
  holdTimer = setTimeout(() => {
    held = true; holdTimer = null;
    const ecard = b.closest('[data-ekey]'), n = +b.dataset.n, ekey = ecard.dataset.ekey;
    const label = String(n), old = (presetNames[ekey] || {})[n];
    if (!confirm(t('presets.confirm', label, old ? ' (' + old + ')' : ''))) return;
    act('/api/save', ecard.dataset.gid ? {gid: ecard.dataset.gid, n} : {idx: +ecard.dataset.i, n}, b)
      .then(() => { delete presetNames[ekey]; if (ui.open['p:' + ekey]) loadPresetNames(ekey); });
  }, 700);
}
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest('button[data-act=preset]'); if (!b) return;
  holdStart(b);
});
['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(n => document.addEventListener(n, holdEnd, true));
document.addEventListener('contextmenu', ev => { if (ev.target.closest('button[data-act=preset]')) ev.preventDefault(); });
// Fernbedienung (Google TV): OK kurz = Sendertaste, OK gehalten = speichern. Der Klick wird erst beim Loslassen ausgelöst.
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' || !document.documentElement.classList.contains('tv')) return;
  const b = ev.target.closest && ev.target.closest('button[data-act=preset]'); if (!b) return;
  ev.preventDefault();
  if (!ev.repeat) holdStart(b);
});
document.addEventListener('keyup', ev => {
  if (ev.key !== 'Enter' || !document.documentElement.classList.contains('tv')) return;
  const b = ev.target.closest && ev.target.closest('button[data-act=preset]'); if (!b) return;
  ev.preventDefault();
  if (holdTimer) { holdEnd(); held = false; b.click(); }
});
document.addEventListener('click', async ev => {
  if (held && ev.target.closest('button[data-act=preset]')) { held = false; return; }   // Klick nach langem Druck ignorieren
  const b = ev.target.closest('button[data-act]'); if (!b) return;
  const a = b.dataset.act, card = b.closest('[data-gid]'), gid = card && card.dataset.gid;
  const ecard = b.closest('[data-ekey]'), ekey = ecard && ecard.dataset.ekey;
  const idx = +(b.dataset.i !== undefined ? b.dataset.i : (ecard && ecard.dataset.i));
  if (a === 'toggle') {
    const was = !!ui.open[ekey];
    entries().forEach(e => { ui.open[e.key] = false; });      // immer nur ein Eintrag offen
    ui.open[ekey] = !was; saveUi(); dragging = false; render();
  }
  else if (a === 'eup' || a === 'edown') {
    const keys = entries().map(e => e.key), p = keys.indexOf(ekey), q = p + (a === 'eup' ? -1 : 1);
    if (q >= 0 && q < keys.length) { [keys[p], keys[q]] = [keys[q], keys[p]]; ui.order = keys; saveUi(); render(); }
  }
  else if (a === 'preset') {
    const n = +b.dataset.n;
    if (ecard.dataset.gid) act('/api/group', {gid: ecard.dataset.gid, action: 'preset', n}, b);
    else act('/api/preset', {idx: +ecard.dataset.i, n}, b);
  }
  else if (a === 'pp' || a === 'prev' || a === 'next') {
    const key = {pp: 'PLAY_PAUSE', prev: 'PREV_TRACK', next: 'NEXT_TRACK'}[a];
    act('/api/key', ecard.dataset.gid ? {gid: ecard.dataset.gid, key} : {idx: +ecard.dataset.i, key}, b).then(() => setTimeout(() => refresh(true), 1500));
  }
  else if (a === 'mvgo' || a === 'mvadd') {
    const to = $('[data-role=mvto]', ecard).value, ref = k => k.startsWith('g:') ? {gid: k.slice(2)} : {idx: cfg.speakers.findIndex(x => 'b:' + x.id === k)};
    if (!to) return;
    act('/api/move', {from: ecard.dataset.gid ? {gid: ecard.dataset.gid} : {idx: +ecard.dataset.i}, to: ref(to), mode: a === 'mvadd' ? 'add' : 'move'}, b);
  }
  else if (a === 'bt') act('/api/bt', {idx}, null, ['bt:' + idx]);
  else if (a === 'gbt') act('/api/group', {gid, action: 'bt'}, null, ['g:' + gid + ':bt']);
  else if (a === 'aux') act('/api/aux', {idx}, null, ['aux:' + idx]);
  else if (a === 'off') act('/api/off', {idx}, null, ['off:' + idx]);
  else if (a === 'up') act('/api/volume', {idx, delta: 3}, b);
  else if (a === 'down') act('/api/volume', {idx, delta: -3}, b);
  else if (a === 'gaux') act('/api/group', {gid, action: 'aux'}, null, ['g:' + gid + ':aux']);
  else if (a === 'goff') act('/api/group', {gid, action: 'off'}, null, ['g:' + gid + ':off']);
  else if (a === 'gpwr') { const on = pred('g:' + gid + ':on'); act('/api/group', {gid, action: on ? 'off' : 'on'}, null, on ? ['g:' + gid + ':off'] : ['g:' + gid + ':on']); }
  else if (a === 'gup' || a === 'gdown') {
    const v = card.querySelector('[data-role=gvol]');
    const nv = Math.max(0, Math.min(+v.max, +v.value + (a === 'gup' ? 3 : -3)));
    v.value = nv; const lbl = v.parentElement.querySelector('.v'); if (lbl) lbl.textContent = volText(v.value, v.max);   // Regler sofort nachführen, sonst rechnet der nächste Druck vom alten Stand
    gSend(card, nv);
  } else if (a === 'gpair') { balRead[gid] = false; act('/api/group', {gid, action: 'pair'}, null, ['g:' + gid + ':pair']); }
  else if (a === 'gpairtoggle') { balRead[gid] = false; const on = pred('g:' + gid + ':pair'); act('/api/group', {gid, action: on ? 'unpair' : 'pair'}, null, on ? [] : ['g:' + gid + ':pair']); }
});
document.addEventListener('pointerdown', ev => { if (ev.target.type === 'range') dragging = true; });
window.addEventListener('pointerup', () => { setTimeout(() => dragging = false, 50); });
document.addEventListener('input', ev => {
  const t = ev.target, role = t.dataset && t.dataset.role; if (!role) return;
  const v = t.parentElement.querySelector('.v');
  if (role === 'slider') v.textContent = t.value;
  else if (role === 'gvol') v.textContent = volText(t.value, t.max);
  else if (role === 'gbal') v.textContent = balText(+t.value);
});
// Doppeltipp auf den Balanceregler setzt ihn in die Mitte
let lastBalTap = 0;
document.addEventListener('pointerup', ev => {
  const t = ev.target; if (!t.dataset || t.dataset.role !== 'gbal') return;
  const now = Date.now();
  if (now - lastBalTap < 400) {
    lastBalTap = 0; t.value = 0; t.parentElement.querySelector('.v').textContent = balText(0);
    const card = t.closest('[data-gid]'); if (card) setTimeout(() => gSend(card, undefined, true), 60);
  } else lastBalTap = now;
});
document.addEventListener('change', ev => {
  const t = ev.target, role = t.dataset && t.dataset.role; if (!role) return;
  dragging = false;
  if (role === 'slider') act('/api/volume', {idx: +t.dataset.i, value: +t.value});
  else if (role === 'gvol' || role === 'gbal') gSend(t.closest('[data-gid]'), undefined, role === 'gbal');
});

// ---- Einstellungen: Boxen, Auto-Suche, Gruppen
let editGroups = [];
const rowsOf = () => [...$('#set-rows').children];
const rowVal = (r, k) => $('[data-f=' + k + ']', r).value.trim();
function addRow(sp) {
  const row = el('div', {class: 'srow', 'data-id': sp.id || newId()},
    el('input', {placeholder: t('ph.name'), value: sp.name || '', maxLength: 40, 'data-f': 'name', oninput: renderGroupEditor}),
    el('input', {placeholder: '192.168.x.y', value: sp.ip || '', inputMode: 'decimal', 'data-f': 'ip'}),
    el('input', {placeholder: t('ph.max'), value: sp.max || 100, type: 'number', min: 10, max: 100, 'data-f': 'max'}),
    el('button', {type: 'button', text: '✕', onclick: () => {
      editGroups.forEach(g => { g.members = g.members.filter(id => id !== row.dataset.id); });
      row.remove(); renderGroupEditor(); }}),
    el('div', {class: 'soff'},
      el('label', {text: t('set.maxAux')}, el('input', {type: 'number', min: 10, max: 100, value: sp.maxAux || '', placeholder: '=', 'data-f': 'maxAux'})),
      el('label', {text: t('set.maxBt')}, el('input', {type: 'number', min: 10, max: 100, value: sp.maxBt || '', placeholder: '=', 'data-f': 'maxBt'}))));
  $('#set-rows').append(row);
  return row;
}
function renderGroupEditor() {
  const box = $('#grp-edit'); box.textContent = '';
  const rows = rowsOf().map(r => ({id: r.dataset.id, name: rowVal(r, 'name') || t('def.box')}));
  editGroups.forEach((g, gi) => {
    const members = el('div', {class: 'members inline'});
    rows.forEach(r => members.append(el('label', {},
      el('input', {type: 'checkbox', checked: g.members.includes(r.id), onchange: e => {
        g.members = e.target.checked ? g.members.concat(r.id) : g.members.filter(id => id !== r.id); }}),
      el('span', {text: r.name}))));
    const mem = g.members.filter(id => rows.some(r => r.id === id)), nm = id => (rows.find(r => r.id === id) || {}).name;
    const lr = mem.length === 2 ? el('div', {class: 'lr'},
      el('span', {text: t('grp.leftRight', nm(mem[0]), nm(mem[1]))}),
      el('button', {type: 'button', text: t('grp.swap'), onclick: () => { g.members = mem.slice().reverse(); renderGroupEditor(); }})) : null;
    box.append(el('div', {class: 'gedit'},
      el('div', {class: 'ghead'},
        el('input', {value: g.name, maxLength: 30, placeholder: t('ph.groupName'), oninput: e => { g.name = e.target.value; }}),
        el('button', {type: 'button', text: '✕', title: t('grp.delete'), onclick: () => { editGroups.splice(gi, 1); renderGroupEditor(); }})),
      members, lr));
  });
}
function takeFound(f) {
  const rows = rowsOf();
  if (rows.some(r => rowVal(r, 'ip') === f.ip)) return;
  const row = rows.find(r => rowVal(r, 'ip') === '' && rowVal(r, 'name').toLowerCase() === f.name.toLowerCase())
    || rows.find(r => rowVal(r, 'ip') === '' && rowVal(r, 'name') === '');
  if (row) { $('[data-f=ip]', row).value = f.ip; if (!rowVal(row, 'name')) $('[data-f=name]', row).value = f.name; }
  else addRow({name: f.name, ip: f.ip, max: 100});
  renderGroupEditor();
}
$('#btn-settings').onclick = () => {
  $('#set-rows').textContent = '';
  (cfg.speakers.length ? cfg.speakers : [{}]).forEach(addRow);
  editGroups = cfg.groups.map(g => ({id: g.id, name: g.name, members: g.members.slice()}));
  renderGroupEditor();
  $('#scan-res').textContent = ''; $('#dlg-err').textContent = ''; $('#ma-url').value = cfg.ma || ''; $('#ma-token').value = cfg.maToken || ''; $('#ma-res').textContent = ''; $('#diag-out').hidden = true;
  $('#version').textContent = t('set.version', window.APP_VERSION || '?'); $('#lang-sel').value = STNative.langPref();
  const rs = $('#reboot-sel'); rs.textContent = '';
  cfg.speakers.forEach((sp, i) => { if (sp.ip) rs.append(el('option', {value: i, text: sp.name})); });
  $('#reboot-go').disabled = !rs.options.length;
  if (!$('#scan-net').value.trim()) $('#scan-net').value = netPrefix();
  $('#tab-bose').checked = ui.tabs.bose; $('#tab-tv').checked = ui.tabs.tv; $('#tab-ha').checked = ui.tabs.ha; $('#ha-url').value = haLoad().url; $('#ha-clean').checked = haLoad().clean; $('#ha-token').value = haLoad().token; haFill(); plugOptions([]); seqFill(); updUrl = ''; $('#upd').textContent = t('upd.check'); $('#upd-res').textContent = ''; $('#tv-ip').value = tvLoad().ip; $('#bt-on').checked = btLoad().on; $('#bt-de').checked = btLoad().de; btSay(''); btStateShow(); tvMac = tvLoad().mac; $('#tv-code-row').hidden = true; $('#tv-res').textContent = ''; $('#tv-found').textContent = '';
  setStab(ui.tab); $('#dlg').showModal(); haSync();
};
$('#reboot-go').onclick = async e => {
  const b = e.currentTarget, rs = $('#reboot-sel'), i = +rs.value, sp = cfg.speakers[i];
  if (!sp || !confirm(t('set.rebootAsk', sp.name))) return;
  b.disabled = true; b.classList.add('wait');
  try { const j = await api('/api/reboot', {idx: i}); toast(j.message); }
  catch (ex) { $('#dlg-err').textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#set-add').onclick = () => { addRow({max: 100}); renderGroupEditor(); };
$('#grp-add').onclick = () => { editGroups.push({name: t('grp.defaultName', editGroups.length + 1), members: []}); renderGroupEditor(); };
$('#scan-go').onclick = async e => {
  const b = e.currentTarget, v = $('#scan-net').value.trim(), err = $('#dlg-err');
  b.disabled = true; b.classList.add('wait'); err.textContent = ''; $('#scan-res').textContent = '';
  try {
    const j = await api('/api/scan', v ? {prefixes: v.split(/[,\s]+/).filter(Boolean)} : {});
    const box = $('#scan-res'); box.className = 'found';
    const known = new Set(rowsOf().map(r => rowVal(r, 'ip')));
    if (!j.found.length) err.textContent = t('scan.none', j.prefixes.join(', '));
    j.found.forEach(f => box.append(el('button', {
      type: 'button', text: '+ ' + f.name + ' · ' + f.ip + (f.type ? ' · ' + f.type : '') + (known.has(f.ip) ? t('scan.known') : ''),
      disabled: known.has(f.ip), onclick: ev => { takeFound(f); ev.currentTarget.disabled = true; }})));
    if (j.found.filter(f => !known.has(f.ip)).length > 1)
      box.append(el('button', {type: 'button', text: t('scan.all'), onclick: () => {
        j.found.forEach(takeFound); [...box.querySelectorAll('button')].forEach(x => { x.disabled = true; }); }}));
  } catch (ex) { err.textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#ma-scan').onclick = async e => {
  const b = e.currentTarget, err = $('#dlg-err'), v = $('#scan-net').value.trim();
  b.disabled = true; b.classList.add('wait'); err.textContent = ''; $('#ma-res').textContent = '';
  try {
    const j = await api('/api/ma/scan', v ? {prefixes: v.split(/[,\s]+/).filter(Boolean)} : {});
    if (!j.found.length) err.textContent = t('scan.maNone', j.prefixes.join(', '));
    j.found.forEach(f => $('#ma-res').append(el('button', {type: 'button', text: t('scan.take', f.url + (f.version ? ' · ' + f.version : '')),
      onclick: () => { $('#ma-url').value = f.url; }})));
  } catch (ex) { err.textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#diag-go').onclick = async e => {
  const b = e.currentTarget, out = $('#diag-out'), err = $('#dlg-err');
  b.disabled = true; b.classList.add('wait'); err.textContent = '';
  try { const j = await api('/api/diag'); out.value = j.text; out.hidden = false; }
  catch (ex) { err.textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#diag-copy').onclick = async () => {
  const out = $('#diag-out'); if (out.hidden || !out.value) { toast(t('toast.copyFirst'), true); return; }
  try { await navigator.clipboard.writeText(out.value); toast(t('toast.copied')); }
  catch (e) { out.focus(); out.select(); try { document.execCommand('copy'); toast(t('toast.copied')); } catch (x) { toast(t('toast.copyManual'), true); } }
};
$('#ma-test').onclick = async e => {       // erst speichern (Adresse/Token), dann prüfen
  const b = e.currentTarget, err = $('#dlg-err'), res = $('#ma-res');
  b.disabled = true; b.classList.add('wait'); err.textContent = ''; res.textContent = '';
  try {
    const speakers = rowsOf().map(r => ({id: r.dataset.id, name: rowVal(r, 'name'), ip: rowVal(r, 'ip'), max: +rowVal(r, 'max') || 100, maxAux: +rowVal(r, 'maxAux') || 0, maxBt: +rowVal(r, 'maxBt') || 0}));
    await api('/api/config', {speakers, groups: editGroups, ma: $('#ma-url').value, maToken: $('#ma-token').value});
    const j = await api('/api/ma/test'); res.append(el('p', {class: 'hint', text: j.message}));
    j.lines.forEach(t => res.append(el('p', {class: 'hint', text: t})));
  } catch (ex) { err.textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#dlg-form').addEventListener('submit', async ev => {
  if (ev.submitter && ev.submitter.value !== 'ok') return; // Abbrechen: schließt einfach
  ev.preventDefault();
  const haUrl = $('#ha-url').value.trim();
  if (haUrl && !HA_RE.test(haUrl)) { $('#dlg-err').textContent = t('ha.badUrl'); return; }
  const haMore = haRowsRead();
  if (haMore.length && !haUrl) { $('#dlg-err').textContent = t('ha.needMain'); return; }
  const haBad = haMore.find(p => !STCore.haPageUrl(haUrl, p.url));
  if (haBad) { $('#dlg-err').textContent = t('ha.badPage', haBad.name || haBad.url || '?'); return; }
  haSave({url: haUrl, clean: $('#ha-clean').checked, token: $('#ha-token').value.trim(), name: $('#ha-name').value.trim(), pages: haMore});
  seqSave(); saveUi();
  const ent = $('#plug-ent').value;
  try { STNative.storage.setItem(PLUG_KEY, ENT_RE.test(ent) ? ent : ''); } catch (ex) { /* egal */ }
  plugState = ''; buildTv(); plugRefresh();
  const speakers = rowsOf().map(r => ({id: r.dataset.id, name: rowVal(r, 'name'), ip: rowVal(r, 'ip'), max: +rowVal(r, 'max') || 100, maxAux: +rowVal(r, 'maxAux') || 0, maxBt: +rowVal(r, 'maxBt') || 0}));
  try {
    await api('/api/config', {speakers, groups: editGroups, ma: $('#ma-url').value, maToken: $('#ma-token').value});
    $('#dlg').close(); toast(t('toast.saved')); refresh(true);
  } catch (e) { $('#dlg-err').textContent = e.message; }
});

// ---- Stream-URL: Adresse (auch aus „Teilen") an eine Box oder Gruppe schicken
function fillUrlTargets() {
  const sel = $('#url-to'), keep = sel.value || ui.urlTo;
  sel.textContent = '';
  entries().forEach(e => sel.append(el('option', {value: e.key, text: e.g ? e.g.name : (cfg.speakers[e.i] || {}).name || '?'})));
  if (keep && [...sel.options].some(o => o.value === keep)) sel.value = keep;
}
$('#url-go').onclick = e => {
  const text = $('#url-in').value.trim(), key = $('#url-to').value;
  if (!text) { toast(t('toast.needUrl'), true); return; }
  const en = entries().find(x => x.key === key); if (!en) { toast(t('toast.needTarget'), true); return; }
  ui.urlTo = key; saveUi();
  act('/api/url', en.g ? {gid: en.g.id, url: text} : {idx: en.i, url: text}, e.currentTarget);
};
window.STShareCheck = () => {            // Android „Teilen" -> Text steht in der Brücke bereit
  try {
    const txt = window.STShare && window.STShare.take && window.STShare.take();
    if (txt) { $('#url-in').value = txt; $('#urlbox').open = true; $('#urlbox').scrollIntoView(); toast(t('toast.linkTaken')); }
  } catch (x) { /* nicht in der App */ }
};
window.addEventListener('focus', () => window.STShareCheck());
document.addEventListener('visibilitychange', () => { if (!document.hidden) window.STShareCheck(); });
setTimeout(() => window.STShareCheck(), 800);
$('#lang-sel').onchange = e => {       // Sprache sofort umschalten (auto = Systemsprache)
  STNative.setLangPref(e.target.value); applyStatic(); renderGroupEditor(); render(); buildTv(); haSync();
};
$('#btn-sort').onclick = () => { ui.sort = !ui.sort; dragging = false; render(); };
document.addEventListener('visibilitychange', () => refresh());
refresh(true);
setInterval(() => { if (Object.keys(pending).length || Date.now() - lastRefresh >= 5000) refresh(); }, 1500);

// Zurück-Taste (Android/Fernbedienung): schließt zuerst Einstellungen, dann zuletzt aufgeklappte Bereiche; true = etwas wurde geschlossen
window.STBack = () => {
  const dlg = $('#dlg'); if (dlg && dlg.open) { dlg.close('cancel'); return true; }
  if (ui.tab === 'ha' && STNative.ha.back()) return true;   // Home Assistant: erst im Dashboard zurück
  const open = Array.from(document.querySelectorAll('details[open]'));
  if (open.length) { const d = open[open.length - 1]; d.open = false; d.dispatchEvent(new Event('toggle')); const sm = d.querySelector('summary'); if (sm) sm.focus(); return true; }
  return false;
};
// Fernseher: OK in einem Textfeld öffnet die Tastatur (auch die Handy-Tastatur der Google-TV-App), statt das Formular abzuschicken
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' || !document.documentElement.classList.contains('tv')) return;
  const el = ev.target; if (!el || el.tagName !== 'INPUT' || !/^(text|password|url|search|)$/.test(el.type)) return;
  ev.preventDefault(); el.focus();
  try { window.STDevice.showKeyboard(); } catch (e) { /* kein Fernseher */ }
});

// ---- Fernseher (Google TV), direkt angesprochen
const TV_KEY = 'finglongerer.tv';
const IP_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
const tvLoad = () => { try { const o = JSON.parse(STNative.storage.getItem(TV_KEY) || '{}'); return {ip: IP_RE.test(o.ip || '') ? o.ip : '', paired: !!o.paired, mac: /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(o.mac || '') ? o.mac : ''}; } catch (e) { return {ip: '', paired: false, mac: ''}; } };
const BT_KEY = 'finglongerer.bt';       // Bluetooth-Tastatur: on = benutzen, de = Fernseher hat die deutsche Tastenbelegung
const btLoad = () => { try { const o = JSON.parse(STNative.storage.getItem(BT_KEY) || '{}'); return {on: o.on === true, de: o.de === true}; } catch (e) { return {on: false, de: false}; } };
const btSave = o => { try { STNative.storage.setItem(BT_KEY, JSON.stringify(Object.assign(btLoad(), o))); } catch (e) { /* egal */ } };
const tvSave = o => { try { STNative.storage.setItem(TV_KEY, JSON.stringify(o)); } catch (e) { /* egal */ } };
let tvMac = '';
// Suchbereich (/24): eingetragen, sonst aus schon bekannten Geräten (Fernseher, Boxen), sonst leer = Netz des Handys
function netPrefix() {
  const v = $('#scan-net').value.trim(); if (v) return v;
  const ips = [tvLoad().ip, ...cfg.speakers.map(s => s.ip)].filter(ip => IP_RE.test(ip || ''));
  return ips.length ? ips[0].split('.').slice(0, 3).join('.') : '';
}
// Strom für Projektor und Stick: eine Steckdose in Home Assistant (switch.*), geschaltet über die REST-Schnittstelle
const PLUG_KEY = 'finglongerer.plug', ENT_RE = /^(switch|light|input_boolean)\.[a-z0-9_]+$/;
const plugEnt = () => { try { const v = String(STNative.storage.getItem(PLUG_KEY) || ''); return ENT_RE.test(v) ? v : ''; } catch (e) { return ''; } };
let plugState = '';          // 'on' | 'off' | '' (unbekannt)
async function haCall(method, path, body) {
  const h = haLoad(); if (!h.url || !h.token) throw new Error(t('plug.needHa'));
  return haReq(method, h.url, path, h.token, body ? JSON.stringify(body) : null);
}
const haReq = (method, url, path, token, body) => STNative.haApi(method, url, path, token, body)
  .catch(e => { throw /HTTP 40[13]\b/.test(e.message) ? new Error(t('plug.badToken')) : e; });
function plugShow() {   // "An" grün bei eingeschalteter, "Aus" rot bei ausgeschalteter Steckdose; der erreichte Zustand ist gesperrt
  document.querySelectorAll('[data-seq]').forEach(b => {
    const k = b.dataset.seq, hit = plugState === (k === 'on' ? 'on' : 'off');
    b.classList.toggle('hit', hit);
    b.disabled = hit && !seqRun;
  });
}
// Tasten "An" und "Aus": je zwei frei wählbare Aktionen nacheinander, dazwischen eine Pause (Einstellungen → Google TV).
// Ein zweiter Druck während der Pause bricht ab.
const ACTS = ['', 'plugOn', 'plugOff', 'tvOn', 'tvOff'];
const actName = a => a === 'plugOn' ? t('act.plugOn') : a === 'plugOff' ? t('act.plugOff') : a === 'tvOn' ? t('act.tvOn') : a === 'tvOff' ? t('act.tvOff') : t('act.none');
const SEQ_DEFAULT = {on: {a: 'plugOn', b: 'tvOn', wait: 5}, off: {a: 'tvOff', b: 'plugOff', wait: 10}};
const seqLoad = k => seqNorm(k, ui.seq && ui.seq[k] || {});
function seqNorm(k, o) {
  const d = SEQ_DEFAULT[k];
  const w = Number.isFinite(+o.wait) && o.wait !== '' && o.wait != null ? Math.min(120, Math.max(0, Math.round(+o.wait))) : d.wait;
  return {a: ACTS.includes(o.a) ? o.a : d.a, b: ACTS.includes(o.b) ? o.b : d.b, wait: w};
}
function seqFill() {
  for (const k of ['on', 'off']) {
    const q = seqLoad(k);
    for (const x of ['a', 'b']) { const sel = $('#seq-' + k + '-' + x); sel.textContent = ''; ACTS.forEach(a => sel.append(el('option', {value: a, text: actName(a)}))); sel.value = q[x]; }
    $('#seq-' + k + '-w').value = q.wait;
  }
}
function seqSave() {
  ui.seq = {};
  for (const k of ['on', 'off']) ui.seq[k] = seqNorm(k, {a: $('#seq-' + k + '-a').value, b: $('#seq-' + k + '-b').value, wait: $('#seq-' + k + '-w').value});
}
async function plugSwitch(on) {
  const ent = plugEnt(), dom = ent.split('.')[0];
  await haCall('POST', '/api/services/' + dom + '/' + (on ? 'turn_on' : 'turn_off'), {entity_id: ent});
  await new Promise(r => setTimeout(r, 600)); await plugRefresh();
}
async function tvPowerAct(on) {
  const c = tvLoad(); if (!(c.ip && c.paired)) throw new Error(t('seq.noTv'));
  let woke = false;
  if (on && c.mac) { try { await STNative.tv.wake(c.mac); woke = true; } catch (e) { /* weiter */ } }
  try { await STNative.tv.power(c.ip, on); } catch (e) { if (woke) { toast(t('tv.woke')); return; } throw e; }
}
async function seqAct(a) {
  if (a === 'plugOn' || a === 'plugOff') { if (!plugEnt()) return; await plugSwitch(a === 'plugOn'); }
  else if (a === 'tvOn' || a === 'tvOff') await tvPowerAct(a === 'tvOn');
}
let seqRun = null;
function seqCount(b, n) {
  b.classList.toggle('count', n != null);
  let sp = b.querySelector('.pcount'); if (!sp) { sp = el('span', {class: 'pcount'}); b.append(sp); }
  sp.textContent = n != null ? n + ' s' : '';
}
async function seqClick(b) {
  if (seqRun) { seqRun.cancel = true; clearTimeout(seqRun.timer); seqRun.wake && seqRun.wake(); toast(t('seq.cancel')); return; }
  const k = b.dataset.seq, q = seqLoad(k), run = {cancel: false}; seqRun = run;
  const step = async a => { try { await seqAct(a); } catch (e) { toast(e.message, true); } };
  try {
    b.classList.add('wait');
    await step(q.a);
    b.classList.remove('wait');
    if (q.a && q.b && q.wait > 0 && !run.cancel) {
      for (let n = q.wait; n > 0 && !run.cancel; n--) {
        seqCount(b, n);
        await new Promise(r => { run.wake = r; run.timer = setTimeout(r, 1000); });
      }
      seqCount(b, null);
    }
    if (q.b && !run.cancel) { b.classList.add('wait'); await step(q.b); }
  } finally { b.classList.remove('wait'); seqCount(b, null); seqRun = null; plugShow(); }
}
async function plugRefresh() {
  const ent = plugEnt(); if (!ent) return;
  try { const j = await haCall('GET', '/api/states/' + ent); plugState = j && (j.state === 'on' || j.state === 'off') ? j.state : ''; }
  catch (e) { plugState = ''; }
  plugShow();
}
// Zustand regelmäßig abfragen, solange die Google-Fernbedienung sichtbar ist
setInterval(() => { if (ui.tab === 'tv' && plugEnt() && !document.hidden && !$('#dlg').open) plugRefresh(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.tab === 'tv') plugRefresh(); });
const tvBusy = async (b, fn) => {
  b.disabled = true; b.classList.add('wait');
  try { await new Promise(r => setTimeout(r, 30)); await fn(); } finally { b.disabled = false; b.classList.remove('wait'); }
};
function seqBtn(k) {
  const lbl = k === 'on' ? t('seq.on') : t('tv.off');
  const b = el('button', {type: 'button', class: 'seq ' + k, 'data-seq': k, title: lbl, 'aria-label': lbl});
  b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/></svg>';
  b.append(el('span', {class: 'ptxt', text: lbl}));
  return b;
}
function buildTv() {
  const c = tvLoad(), body = $('#tvbody'); body.textContent = '';
  if (!(c.ip && c.paired)) {
    if (plugEnt()) body.append(el('div', {class: 'tvrow two'}, seqBtn('on'), seqBtn('off')));
    body.append(el('p', {class: 'hint', text: t('tv.notPaired')}), el('button', {type: 'button', text: t('tv.openSettings'), 'data-tvsettings': '1'}));
    plugShow(); return;
  }
  // Symbole als Linienzeichnung (Farbe folgt dem Text)
  const ICON = {
    power: '<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    back: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    play: '<path d="M4 5l8 7-8 7z"/><path d="M16 5v14M20 5v14"/>',
    prev: '<path d="M6 5v14M19 5l-10 7 10 7z"/>',
    next: '<path d="M18 5v14M5 5l10 7-10 7z"/>',
    kbd: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'
  };
  const icon = n => '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[n] + '</svg>';
  const k = (label, key, title, cls) => {
    const b = el('button', {type: 'button', title: title || '', 'aria-label': title || label, class: cls || '', 'data-tvkey': key});
    if (ICON[label]) b.innerHTML = icon(label); else b.textContent = label;
    return b;
  };
  const skip = (n, tip) => { const b = el('button', {type: 'button', title: tip, 'aria-label': tip, 'data-tvskip': n}); b.innerHTML = icon(n); return b; };
  const gap = () => el('span');
  // Tastatur: Taste öffnet die Handy-Tastatur über ein unsichtbares Feld; der Text erscheint in der Taste und live auf dem Fernseher
  const kb = el('button', {type: 'button', class: 'kbd', title: t('tv.kbd'), 'aria-label': t('tv.kbd'), 'data-tvkbd': '1'});
  kb.innerHTML = icon('kbd'); kb.append(el('span', {class: 'kbtxt', text: t('tv.kbd')}));
  const form = el('form', {class: 'tvq', autocomplete: 'off'},
    el('input', {type: 'text', id: 'tv-q', name: 'tvq', enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-hidden': 'true', tabindex: '-1'}));
  body.append(
    el('div', {class: 'tvrow'}, seqBtn('on'), seqBtn('off'), (() => { const m = el('button', {type: 'button', title: t('tv.searchTip'), 'aria-label': t('tv.searchTip'), 'data-tvvoice': '1'}); m.innerHTML = icon('mic'); return m; })()),
    el('div', {class: 'tvrow'}, skip('prev', t('tv.prev')), k('play', 85, t('tv.play')), skip('next', t('tv.next'))),
    el('div', {class: 'dpad'}, gap(), k('▲', 19), gap(), k('◀', 21), k('OK', 23, '', 'okb'), k('▶', 22), gap(), k('▼', 20), gap()),
    el('div', {class: 'tvrow'}, k('back', 4, t('tv.back')), k('home', 3, t('tv.home')), k('menu', 82, t('tv.menu'))),
    kb, form);
  plugShow();
}
// Bluetooth-Tastatur verbinden; mehrere Aufrufe zugleich teilen sich einen Versuch
let btTry = null;
const btUp = () => btTry || (btTry = STNative.tv.btConnect().finally(() => { btTry = null; }));
// Verbindung schon beim Öffnen des Reiters aufbauen, damit die erste Taste nicht darauf wartet; Fehler zeigt erst ein Tastendruck
const tvWarm = () => { const c = tvLoad(); if (ui.tab === 'tv' && c.ip && c.paired && !document.hidden) { STNative.tv.connect(c.ip).catch(() => { /* egal */ }); if (btLoad().on) btUp().catch(() => { /* Meldung kommt beim Tippen */ }); } };
document.addEventListener('visibilitychange', tvWarm);
const TABS = ['bose', 'tv', 'ha'];
function setTab(name) {
  ui.tab = TABS.includes(name) ? name : 'bose'; saveUi();
  $('#boseview').hidden = ui.tab !== 'bose'; $('#tvview').hidden = ui.tab !== 'tv'; $('#haview').hidden = ui.tab !== 'ha';
  $('#btn-sort').hidden = ui.tab !== 'bose';
  document.documentElement.classList.toggle('ha', ui.tab === 'ha');
  document.documentElement.classList.toggle('tvmode', ui.tab === 'tv');
  document.querySelectorAll('#tabs .tab').forEach(b => { const on = b.dataset.tab === ui.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  haSync(); tvWarm();
  if (ui.tab === 'bose' && lastRefresh && Date.now() - lastRefresh > 2000) refresh(true);      // in den anderen Reitern ruht die Abfrage
}
// Einstellungen: Reiter ein-/ausblenden; bei nur einem Reiter entfällt die Symbolreihe, mindestens einer bleibt
function applyTabs() {
  if (!TABS.some(n => ui.tabs[n])) ui.tabs.bose = true;
  if (!ui.tabs[ui.tab]) ui.tab = TABS.find(n => ui.tabs[n]);
  document.querySelectorAll('#tabs .tab').forEach(b => { b.hidden = !ui.tabs[b.dataset.tab]; });
  $('#tabs').hidden = TABS.filter(n => ui.tabs[n]).length < 2;
  TABS.forEach(n => { $('#tab-' + n).checked = ui.tabs[n]; });
  setTab(ui.tab);
}
TABS.forEach(n => $('#tab-' + n).addEventListener('change', e => { ui.tabs[n] = e.target.checked; applyTabs(); }));
$('#tabs').addEventListener('click', ev => { const b = ev.target.closest('.tab'); if (b) setTab(b.dataset.tab); });
// Text am Handy eintippen, Enter: wird in das Feld getippt, das auf dem Fernseher gerade Fokus hat, danach Enter
// Texteingabe: jede Änderung wird als ganzer Feldinhalt an das Eingabefeld des Fernsehers geschickt (wie die Google-TV-App).
// Am Fernseher muss das Feld offen sein (OK auf dem Suchfeld). Ob es das ist, meldet er nicht in jeder App (YouTube nicht).
const tvText = {live: true, sent: '', timer: 0, bt: null, chain: Promise.resolve()};
function kbShow() {
  const inp = $('#tv-q'), span = $('#tvbody .kbtxt'); if (!span) return;
  span.textContent = inp.value || t('tv.kbd'); $('#tvbody .kbd').classList.toggle('typing', document.activeElement === inp);
}
// Der Fernseher fügt den gesendeten Text an der Cursorstelle ein: nur das Neue senden, Weggefallenes am Ende löschen
// Der Weg (Bluetooth-Tastatur oder WLAN) wird beim Antippen der Tastatur festgelegt und gilt bis zum nächsten Antippen
const kbOpen = () => { tvText.bt = btLoad().on ? btUp().then(() => true, e => { toast(e.message, true); return false; }) : null; };
const tvSend = v => { tvText.chain = tvText.chain.then(async () => {
  if (!tvText.live) return;
  const ip = tvLoad().ip, prev = tvText.sent;
  let cp = 0; while (cp < prev.length && cp < v.length && prev[cp] === v[cp]) cp++;
  if (cp && /[\uD800-\uDBFF]/.test(prev[cp - 1])) cp--;      // Emoji nicht in der Mitte teilen
  const bt = await tvText.bt, de = btLoad().de;
  if (bt) {
    const keys = STCore.btKeys(prev.slice(cp), de).map(() => 42).concat(STCore.btKeys(v.slice(cp), de));      // 42 = Rücktaste (HID)
    if (keys.length) await STNative.tv.btType(keys);
    tvText.sent = v; return;
  }
  const no = r => { if (r === 'nofield') throw new Error(t('tv.noField')); };
  if (prev.length > cp) no(await STNative.tv.del(ip, prev.length - cp, prev.length));
  tvText.sent = v.slice(0, cp);
  const add = v.slice(cp);
  if (add) no(await STNative.tv.text(ip, add));
  tvText.sent = v;
}).catch(e => toast(e.message, true)); return tvText.chain; };
$('#tvbody').addEventListener('input', ev => {
  if (ev.target.id !== 'tv-q') return;
  const L = ev.target.value.length; try { if (ev.target.selectionStart !== L) ev.target.setSelectionRange(L, L); } catch (e) { /* egal */ }   // Schreibmarke immer ans Ende (sonst erscheint der Text rückwärts)
  kbShow(); clearTimeout(tvText.timer);
  const v = ev.target.value; tvText.timer = setTimeout(() => tvSend(v), 150);
});
$('#tvbody').addEventListener('focusin', ev => { if (ev.target.id === 'tv-q') { tvText.live = true; kbShow(); } });
$('#tvbody').addEventListener('focusout', ev => { if (ev.target.id === 'tv-q') setTimeout(kbShow, 0); });
$('#tvbody').addEventListener('submit', ev => {
  ev.preventDefault();
  const inp = $('#tv-q'), ip = tvLoad().ip, v = inp.value;
  clearTimeout(tvText.timer); inp.blur();
  (async () => {
    if (tvText.live) { await tvSend(v); }
    if (await tvText.bt) await STNative.tv.btType([40]); else await STNative.tv.key(ip, 66);      // Enter
    inp.value = ''; tvText.sent = ''; kbShow();
  })().catch(e => toast(e.message, true));
});
// Sprachsuche: Mikrofon des Handys wird an den Fernseher gestreamt; erster Druck startet, zweiter beendet (nach 20 s automatisch)
let voiceOn = false, voiceTimer = 0;
async function voiceStop() {
  clearTimeout(voiceTimer); voiceOn = false;
  document.querySelectorAll('[data-tvvoice]').forEach(x => x.classList.remove('rec'));
  try { await STNative.tv.voice(tvLoad().ip, false); } catch (e) { /* egal */ }
}
// Vor/Zurück: kurzer Druck = Titel springen, langer Druck = Vor-/Zurückspulen solange gehalten
const SKIP = {prev: [88, 89], next: [87, 90]};
let skipHold = null;
$('#tvbody').addEventListener('pointerdown', ev => {
  const b = ev.target.closest('[data-tvskip]'); if (!b) return;
  const ip = tvLoad().ip, keys = SKIP[b.dataset.tvskip];
  try { b.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
  const h = {ip, skip: keys[0], seek: keys[1], long: false};
  h.timer = setTimeout(() => { h.long = true; STNative.tv.keyDown(ip, h.seek).catch(e => toast(e.message, true)); }, 450);
  skipHold = h;
});
const skipEnd = ev => {
  if (!skipHold) return;
  const h = skipHold; skipHold = null; clearTimeout(h.timer);
  const p = h.long ? STNative.tv.keyUp(h.ip, h.seek) : ev.type === 'pointerup' ? STNative.tv.key(h.ip, h.skip) : Promise.resolve();
  p.catch(e => toast(e.message, true));
};
['pointerup', 'pointercancel'].forEach(n => $('#tvbody').addEventListener(n, skipEnd));
$('#tvbody').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.tvsettings) { $('#btn-settings').click(); return; }
  if (b.dataset.tvskip) return;      // läuft über Zeiger-Ereignisse (kurz/lang)
  if (b.dataset.tvkbd) { const inp = $('#tv-q'); inp.value = ''; tvText.sent = ''; tvText.live = true; inp.focus(); kbShow(); tvWarm(); kbOpen(); return; }
  const c = tvLoad();
  if (b.dataset.seq) { seqClick(b); return; }
  if (!(c.ip && c.paired)) return;
  if (b.dataset.tvkey) { STNative.tv.key(c.ip, +b.dataset.tvkey).catch(e => toast(e.message, true)); return; }      // ohne Sperre: schnelles Tippen darf nichts verschlucken
  tvBusy(b, async () => {
    if (b.dataset.tvvoice) {
      if (!voiceOn) { await STNative.tv.voice(c.ip, true); voiceOn = true; b.classList.add('rec'); toast(t('tv.voiceOff')); voiceTimer = setTimeout(voiceStop, 21000); }
      else await voiceStop();
    }
  }).catch(e => toast(e.message, true));
});
// Fernseher im Heimnetz suchen; Treffer zum Auswählen anzeigen. Gibt die Treffer zurück.
async function tvFind(b) {
  const err = $('#dlg-err'), box = $('#tv-found'); err.textContent = ''; box.textContent = '';
  let list = [];
  await tvBusy(b, async () => { list = await STNative.tv.scan(netPrefix()); });
  if (!list.length) { err.textContent = t('tv.none'); return list; }
  const take = f => { $('#tv-ip').value = f.ip; tvMac = f.mac; box.textContent = ''; };
  if (list.length === 1) { take(list[0]); return list; }
  box.append(el('p', {class: 'hint', text: t('tv.pick')}), ...list.map(f => el('button', {type: 'button', text: f.name + ' (' + f.ip + ')', onclick: () => take(f)})));
  return list;
}
// Steckdose wählen: switch-Entitäten aus Home Assistant laden (Adresse und Token aus dem Formular, auch ungespeichert)
function plugOptions(list) {
  const sel = $('#plug-ent'), cur = plugEnt(); sel.textContent = '';
  sel.append(el('option', {value: '', text: t('plug.none')}));
  const all = list.slice(); if (cur && !all.some(x => x.id === cur)) all.unshift({id: cur, name: cur});
  all.forEach(x => sel.append(el('option', {value: x.id, text: x.name === x.id ? x.id : x.name + ' (' + x.id + ')'})));
  sel.value = cur;
}
$('#plug-load').onclick = async e => {
  const b = e.currentTarget, err = $('#dlg-err'); err.textContent = '';
  const url = $('#ha-url').value.trim(), token = $('#ha-token').value.trim();
  if (!HA_RE.test(url) || !token) { err.textContent = t('plug.needHa'); return; }
  b.disabled = true; b.classList.add('wait');
  try {
    const all = await haReq('GET', url, '/api/states', token, null);
    const list = (Array.isArray(all) ? all : []).filter(x => /^switch\./.test(x.entity_id))
      .map(x => ({id: x.entity_id, name: (x.attributes && x.attributes.friendly_name) || x.entity_id})).sort((a, c) => a.name.localeCompare(c.name));
    plugOptions(list); toast(t('plug.loaded', list.length));
  } catch (ex) { err.textContent = ex.message; }
  finally { b.disabled = false; b.classList.remove('wait'); }
};
$('#tv-find').onclick = e => { tvFind(e.currentTarget).catch(ex => { $('#dlg-err').textContent = ex.message; }); };
// Ist keine IP eingetragen, wird automatisch gesucht (genau ein Treffer wird übernommen)
async function tvIpOrFind(b) {
  let ip = $('#tv-ip').value.trim();
  if (!ip) { await tvFind(b); ip = $('#tv-ip').value.trim(); }
  return ip;
}
$('#tv-pair').onclick = async e => {
  const b = e.currentTarget, err = $('#dlg-err'), res = $('#tv-res'); err.textContent = ''; res.textContent = '';
  try {
    const ip = await tvIpOrFind(b);
    if (!ip) return;
    if (!IP_RE.test(ip)) { err.textContent = t('tv.needIp'); return; }
    await tvBusy(b, async () => {
      await STNative.tv.pairStart(ip);
      const info = STNative.tv.info(); if (info.mac) tvMac = info.mac;
      tvSave({ip, paired: false, mac: tvMac}); buildTv();
      $('#tv-code-row').hidden = false; res.textContent = t('tv.codeShown'); $('#tv-code').value = ''; $('#tv-code').focus();
    });
  } catch (ex) { err.textContent = ex.message; }
};
$('#tv-code-go').onclick = e => {
  const code = $('#tv-code').value.trim().toLowerCase(), err = $('#dlg-err'), res = $('#tv-res'); err.textContent = '';
  if (!/^[0-9a-f]{6}$/.test(code)) { err.textContent = t('tv.needCode'); return; }
  tvBusy(e.currentTarget, async () => {
    await STNative.tv.pairFinish(code);
    tvSave({ip: tvLoad().ip, paired: true, mac: tvLoad().mac || tvMac}); buildTv();
    $('#tv-code-row').hidden = true; res.textContent = t('tv.paired');
  }).catch(ex => { err.textContent = ex.message; });
};
$('#tv-code').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#tv-code-go').click(); } });
$('#tv-test').onclick = async e => {
  const b = e.currentTarget, err = $('#dlg-err'), res = $('#tv-res'); err.textContent = ''; res.textContent = '';
  try {
    const ip = await tvIpOrFind(b);
    if (!ip) return;
    if (!IP_RE.test(ip)) { err.textContent = t('tv.needIp'); return; }
    await tvBusy(b, async () => {
      await STNative.tv.connect(ip);
      tvSave({ip, paired: true, mac: tvLoad().mac || tvMac}); buildTv(); res.textContent = t('tv.connected');
    });
  } catch (ex) { err.textContent = ex.message; }
};
// Einstellungen in Unterreitern (gleiche Symbole wie die Hauptreiter, immer alle drei)
function setStab(name) {
  const box = $('#stabs');
  if (!box.children.length) document.querySelectorAll('#tabs .tab').forEach(b => { const c = b.cloneNode(true); c.hidden = false; box.append(c); });
  box.querySelectorAll('.tab').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  document.querySelectorAll('.spane').forEach(p => { p.hidden = p.dataset.stab !== name; });
}
$('#stabs').addEventListener('click', ev => { const b = ev.target.closest('.tab'); if (b) setStab(b.dataset.tab); });
// ---- Einstellungen sichern: alle Werte der App (Boxen, Gruppen, Reiter, Fernseher, Steckdose, Home Assistant inkl. Token, Lautsprecher) als eine JSON-Datei
const BK_KEYS = ['config', 'ui', 'tv', 'plug', 'ha', 'lang'].map(k => 'finglongerer.' + k), BK_TVID = 'finglongerer.tvid';   // tvid: Kopplungs-Identität aus der Android-Brücke, nicht aus dem Speicher
function bkBuild() {
  const data = {};
  for (const k of BK_KEYS) { const v = STNative.storage.getItem(k); if (typeof v === 'string' && v) data[k] = v; }
  try { const id = window.STTv && window.STTv.identityExport ? String(window.STTv.identityExport()) : ''; if (id) data[BK_TVID] = id; } catch (e) { /* ohne Fernseher */ }
  return JSON.stringify({app: 'Finglongerer', version: window.APP_VERSION || '', exported: new Date().toISOString(), data}, null, 1);
}
function bkApply(text) {
  if (typeof text !== 'string' || text.length > 400000) throw new Error(t('err.bkBad'));
  let o; try { o = JSON.parse(text); } catch (e) { throw new Error(t('err.bkBad')); }
  if (!o || o.app !== 'Finglongerer' || !o.data || typeof o.data !== 'object') throw new Error(t('err.bkBad'));
  const take = {};
  for (const k of BK_KEYS) {                  // einzelne unbrauchbare Einträge werden übersprungen, der Rest wird übernommen
    const v = o.data[k]; if (typeof v !== 'string' || v.length > 200000) continue;
    if (k === 'finglongerer.lang') { if (!['auto', 'de', 'en'].includes(v)) continue; }
    else if (k === 'finglongerer.plug') { if (v && !ENT_RE.test(v)) continue; }       // Steckdose: reiner Text (switch.xyz), kein JSON
    else { try { JSON.parse(v); } catch (e) { continue; } }
    take[k] = v;
  }
  if (typeof o.data[BK_TVID] === 'string' && o.data[BK_TVID].length < 20000) { try { JSON.parse(o.data[BK_TVID]); take[BK_TVID] = o.data[BK_TVID]; } catch (e) { /* ignorieren */ } }
  if (!Object.keys(take).length) throw new Error(t('err.bkBad'));
  return take;
}
async function bkImport(text) {
  const take = bkApply(text);
  if (take['finglongerer.config']) await api('/api/config', JSON.parse(take['finglongerer.config']));   // prüft und bereinigt wie beim Speichern
  for (const k of Object.keys(take)) if (k !== 'finglongerer.config' && k !== BK_TVID) STNative.storage.setItem(k, take[k]);
  if (take[BK_TVID]) { try { if (String(window.STTv.identityImport(take[BK_TVID])) !== 'ok') toast(t('err.bkTv'), true); } catch (e) { toast(t('err.bkTv'), true); } }
  bkMsg(t('toast.bkDone')); setTimeout(() => location.reload(), 1200);
}
const bkMsg = msg => { $('#bk-res').textContent = msg; toast(msg); };
$('#bk-export').onclick = async () => {
  const text = bkBuild(), name = 'finglongerer-einstellungen-' + new Date().toISOString().slice(0, 10) + '.json';
  try {
    const r = window.STShare && window.STShare.save ? String(window.STShare.save(name, text)) : '';
    if (r === 'ok') { bkMsg(t('toast.bkSaved', name)); return; }
    if (r === 'share') { bkMsg(t('toast.bkShared')); return; }
    if (r === 'ERR') throw new Error(t('err.bkSave'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'application/json'})); a.download = name;   // Browser
    document.body.append(a); a.click(); a.remove(); bkMsg(t('toast.bkSaved', name));
  } catch (e) { toast(e.message, true); }
};
$('#bk-file').onclick = () => $('#bk-pick').click();
$('#bk-pick').onchange = async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
  try { await bkImport(await f.text()); } catch (x) { toast(x.message, true); }
};
// ---- Home Assistant: Dashboard im dritten Reiter. Ein natives WebView liegt über dem Platzhalter #habox (bleibt angemeldet, keine Frame-Sperre)
const HA_KEY = 'finglongerer.ha';
const HA_RE = /^https?:\/\/[^\s\/$.?#][^\s]*$/i;
const haLoad = () => { try { const o = JSON.parse(STNative.storage.getItem(HA_KEY) || '{}'); return {url: HA_RE.test(o.url || '') ? o.url : '', clean: o.clean !== false, token: typeof o.token === 'string' ? o.token : '', name: typeof o.name === 'string' ? o.name : '',
  pages: (Array.isArray(o.pages) ? o.pages : []).filter(p => p && typeof p.url === 'string').map(p => ({name: typeof p.name === 'string' ? p.name : '', url: p.url}))}; } catch (e) { return {url: '', clean: true, token: '', name: '', pages: []}; } };
const haSave = o => { try { STNative.storage.setItem(HA_KEY, JSON.stringify(o)); } catch (e) { /* egal */ } };
// Alle Seiten des Reiters: zuerst die Hauptadresse (key ''), dann die weiteren; gewählt ist ui.haPage
function haPages(h) {
  if (!h.url) return [];
  return [{key: '', name: h.name || t('ha.main'), url: h.url}].concat(h.pages.map((p, i) => ({key: p.url, name: p.name || t('ha.page', i + 2), url: STCore.haPageUrl(h.url, p.url)})).filter(p => p.url));
}
// Seitenleiste über dem Dashboard: nur bei mehr als einer Seite
function haBar(pages, cur) {
  const nav = $('#hapages'); nav.hidden = pages.length < 2; nav.textContent = '';
  if (nav.hidden) return;
  pages.forEach(p => {
    const b = el('button', {type: 'button', class: p === cur ? 'on' : '', text: p.name, onclick: () => { ui.haPage = p.key; saveUi(); haSync(); }});
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', p === cur); nav.append(b);
  });
  const on = nav.querySelector('.on'); nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
}
function haAddRow(p) {
  const row = el('div', {class: 'harow'},
    el('input', {placeholder: t('ph.name'), value: p.name || '', maxLength: 30, 'data-f': 'name'}),
    el('input', {placeholder: '/lovelace/2', value: p.url || '', inputMode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: false, 'data-f': 'url'}),
    el('button', {type: 'button', text: '✕', title: t('ha.del'), 'aria-label': t('ha.del'), onclick: () => { row.remove(); haNameRow(); }}));
  $('#ha-rows').append(row); haNameRow();
  return row;
}
const haNameRow = () => { $('#ha-name-row').hidden = !$('#ha-rows').children.length; };      // Name der ersten Seite zählt nur, wenn es mehrere gibt
const haRowsRead = () => [...$('#ha-rows').children].map(r => ({name: rowVal(r, 'name'), url: rowVal(r, 'url')})).filter(p => p.name || p.url);
function haFill() { const h = haLoad(); $('#ha-name').value = h.name; $('#ha-rows').textContent = ''; h.pages.forEach(haAddRow); haNameRow(); }
$('#ha-add').onclick = () => { $('[data-f=name]', haAddRow({})).focus(); };
function haSync() {
  const h = haLoad(), pages = haPages(h), cur = pages.find(p => p.key === ui.haPage) || pages[0], url = cur ? cur.url : '', on = ui.tab === 'ha' && ui.tabs.ha && !$('#dlg').open;
  $('#habox').hidden = !url; $('#hamsg').hidden = !!url; $('#hatext').textContent = t('ha.none'); haBar(pages, cur);
  if (!on || !url) { STNative.ha.hide(); return; }
  const box = $('#habox'); box.style.height = Math.max(200, Math.floor(window.innerHeight - box.getBoundingClientRect().top)) + 'px';
  const r = box.getBoundingClientRect();
  try { STNative.ha.show(url, r.left, r.top, r.width, r.height, h.clean); }
  catch (e) { $('#habox').hidden = true; $('#hamsg').hidden = false; $('#hatext').textContent = e.message; }
}
$('#ha-open').onclick = () => $('#btn-settings').click();
$('#dlg').addEventListener('close', haSync);
window.addEventListener('resize', haSync);
buildTv(); applyTabs();

// Gehaltene Taste wiederholt sich: erst langsam, dann schneller (Pfeiltasten am Fernseher, Lautstärke −/+ der Boxen)
const REP_SEL = '#tvbody [data-tvkey="19"], #tvbody [data-tvkey="20"], #tvbody [data-tvkey="21"], #tvbody [data-tvkey="22"], [data-act="up"], [data-act="down"], [data-act="gup"], [data-act="gdown"]';
const REP_STEPS = [400, 320, 260, 210, 170, 140, 120];
const VOL_STEP_MS = 240;      // Lautstärke höchstens etwa viermal je Sekunde ändern, damit es beim Halten nicht schlagartig laut wird
let repHold = null, repSwallow = null;
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest && ev.target.closest(REP_SEL); if (!b || b.disabled || ev.button > 0) return;
  const ek = b.closest('[data-ekey]'), h = {b, timer: 0, n: 0, busy: false, started: false}; repHold = h;
  const fire = () => {
    if (repHold !== h) return;
    if (b.dataset.tvkey) {
      if (!h.busy) { h.busy = true; STNative.tick(); STNative.tv.key(tvLoad().ip, +b.dataset.tvkey).catch(e => toast(e.message, true)).finally(() => { h.busy = false; }); }
    } else {   // Box-Lautstärke: Taste wird nach jeder Antwort neu gezeichnet bzw. kurz gesperrt – dann diesen Takt auslassen
      const cur = b.isConnected ? b : (ek ? document.querySelector('[data-ekey="' + ek.dataset.ekey + '"] [data-act="' + b.dataset.act + '"]') : null);
      if (!cur) { repHold = null; return; }
      if (!cur.disabled) cur.click();
    }
    h.timer = setTimeout(fire, Math.max(b.dataset.tvkey ? 0 : VOL_STEP_MS, REP_STEPS[Math.min(++h.n, REP_STEPS.length - 1)]));
  };
  h.timer = setTimeout(() => { h.started = true; fire(); }, 450);
}, true);
const repEnd = () => { const h = repHold; if (!h) return; repHold = null; clearTimeout(h.timer); if (h.started) { repSwallow = h.b; setTimeout(() => { repSwallow = null; }, 400); } };
['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, repEnd, true));
document.addEventListener('click', ev => {    // das Loslassen nach einer Wiederholung ist kein weiterer Druck
  if (repSwallow && ev.isTrusted && ev.target.closest && ev.target.closest(REP_SEL) === repSwallow) { ev.stopImmediatePropagation(); ev.preventDefault(); repSwallow = null; }
}, true);
document.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest(REP_SEL)) ev.preventDefault(); }, true);
// Lautstärketasten des Handys regeln die aufgeklappte Box bzw. Gruppe (nur bei geöffneter App; Schritt wie die −/+-Tasten)
const volCard = () => { const b = document.querySelector('#groups .card.entry .ebody'); return b ? b.closest('.card.entry') : null; };
const volActive = () => ui.tab === 'bose' && !ui.sort && !$('#dlg').open && !document.hidden && !!volCard();
let volSent = null;
function volSync() {
  const on = volActive(); if (on === volSent) return;
  volSent = on;
  try { if (window.STDevice && window.STDevice.volKeys) window.STDevice.volKeys(on); } catch (e) { /* kein Android */ }
}
let volLast = 0;
window.STVolKey = dir => {
  if (!volActive()) return;
  const now = Date.now(); if (now - volLast < VOL_STEP_MS - 20) return; volLast = now;
  const c = volCard(), g = !!c.dataset.gid;
  const b = c.querySelector('[data-act="' + (g ? (dir > 0 ? 'gup' : 'gdown') : (dir > 0 ? 'up' : 'down')) + '"]');
  if (b && !b.disabled) b.click();
};
setInterval(volSync, 700);
document.addEventListener('visibilitychange', volSync);
document.addEventListener('click', () => setTimeout(volSync, 50), true);
// Kurzes Antippen-Feedback für alle Tasten (nicht für Regler, Auswahl- und Eingabefelder)
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('button:not([data-tvskip])'); if (b && !b.disabled) STNative.tick(); }, true);
document.addEventListener('pointerdown', ev => { const b = ev.target.closest && ev.target.closest('button[data-tvskip]'); if (b && !b.disabled) STNative.tick(); }, true);
// Update-Prüfung: neuestes Release auf GitHub; bei neuerer Version führt die Taste direkt zum Download der APK.
// Läuft beim Start still im Hintergrund (Leiste oben) und von Hand in den Einstellungen.
const REPO = 'krichel89/Finglongerer';
const verNum = v => String(v).replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0);
const verNewer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function updFetch() {   // {ver, url}; url '' = keine APK; null = aktuell
  const j = await STNative.getJson('https://api.github.com/repos/' + REPO + '/releases/latest');
  const tag = String(j.tag_name || '');
  if (!tag || !verNewer(tag, window.APP_VERSION || '0')) return null;
  const apk = (j.assets || []).find(a => /\.apk$/i.test(a.name) && String(a.browser_download_url).startsWith('https://github.com/' + REPO + '/'));
  return {ver: tag.replace(/^v/i, ''), url: apk ? apk.browser_download_url : ''};
}
let updUrl = '';
// Handy als Bluetooth-Tastatur: koppeln (am Fernseher bestätigen), dann Probewort
const btSay = s => { $('#bt-res').textContent = s; };
let btTimer = 0;
const btStateShow = () => {
  const s = STNative.tv.btState();
  $('#bt-state').textContent = s === 'connected' ? t('bt.stOn') : s === 'redo' ? t('bt.stRedo') : s === 'known' ? t('bt.stKnown') : t('bt.stNone');
  return s === 'connected';
};
const btOk = () => { clearInterval(btTimer); btSave({on: true}); $('#bt-on').checked = true; btStateShow(); btSay(t('bt.paired')); };
// Bis zu drei Minuten warten, dass der Fernseher sich verbindet
function btWait() {
  clearInterval(btTimer);
  const end = Date.now() + 180000;
  btTimer = setInterval(() => {
    if (btStateShow()) btOk();
    else if (STNative.tv.btState() === 'redo') { clearInterval(btTimer); btSay(t('err.btRedo')); }
    else if (Date.now() > end) { clearInterval(btTimer); btSay(t('bt.timeout')); }
  }, 1000);
}
$('#bt-pair').addEventListener('click', ev => {
  clearInterval(btTimer); btSay('…');
  tvBusy(ev.currentTarget, () => STNative.tv.btPair()).then(() => { btSay(t('bt.pairing')); btWait(); }, e => btSay(e.message));
});
// Neu verbinden ohne neue Kopplung; lehnt der Fernseher ab, wartet die App auf seinen Versuch
$('#bt-con').addEventListener('click', ev => {
  clearInterval(btTimer); btSay(t('bt.con'));
  tvBusy(ev.currentTarget, btUp).then(btOk, e => { btSay(e.message); if (e.btCut) btWait(); else btStateShow(); });
});
$('#dlg').addEventListener('close', () => clearInterval(btTimer));
$('#bt-test').addEventListener('click', ev => {
  btSay(t('bt.run'));
  tvBusy(ev.currentTarget, () => STNative.tv.btType(STCore.btKeys('Zypern 5', btLoad().de))).then(() => btSay(t('bt.tested')), e => btSay(e.message));
});
$('#bt-on').addEventListener('change', e => btSave({on: e.target.checked}));
$('#bt-de').addEventListener('change', e => btSave({de: e.target.checked}));
$('#kbdiag').addEventListener('click', async () => {
  const out = $('#kbdiag-res'); out.hidden = false; out.value = '…';
  try { out.value = String(await STNative.tv.imeLog()); out.scrollTop = out.scrollHeight; } catch (e) { out.value = e.message; }
});
$('#upd').addEventListener('click', async () => {
  const b = $('#upd'), out = $('#upd-res');
  if (updUrl) { location.href = updUrl; return; }
  b.disabled = true; out.textContent = t('upd.checking');
  try {
    const u = await updFetch();
    if (!u) out.textContent = t('upd.current', window.APP_VERSION || '?');
    else if (!u.url) out.textContent = t('upd.noApk', u.ver);
    else { updUrl = u.url; b.textContent = t('upd.get', u.ver); out.textContent = t('upd.new', u.ver, window.APP_VERSION || '?'); }
  } catch (e) { out.textContent = t('upd.fail', e.message); }
  finally { b.disabled = false; }
});
$('#updgo').addEventListener('click', () => { if ($('#updgo').dataset.url) location.href = $('#updgo').dataset.url; });
setTimeout(async () => {   // beim Start: still prüfen, Fehler (offline usw.) bleiben unbemerkt
  try {
    const u = await updFetch();
    if (u && u.url) { const g = $('#updgo'); g.dataset.url = u.url; g.textContent = t('upd.bar', u.ver); $('#updbar').hidden = false; }
  } catch (e) { /* kein Netz */ }
}, 2500);
