/* Transport der Android-App: native HTTP-Anfragen (keine CORS-/Mixed-Content-Sperre), WebSocket der WebView, Spracheinstellung. */
(function () {
  'use strict';
  function plugin() {
    const C = window.Capacitor;
    if (!C) return null;
    if (C.Plugins && C.Plugins.CapacitorHttp) return opts => C.Plugins.CapacitorHttp.request(opts);
    if (typeof C.nativePromise === 'function') return opts => C.nativePromise('CapacitorHttp', 'request', opts);
    return null;
  }
  async function http(method, ip, port, path, body, timeout, extra) {
    const call = plugin();
    if (!call) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    const opts = {
      url: 'http://' + ip + ':' + port + path, method,
      headers: Object.assign(body ? {'Content-Type': /^\s*[{\[]/.test(body) ? 'application/json' : 'text/xml'} : {}, extra || {}),
      responseType: 'text', connectTimeout: timeout, readTimeout: timeout
    };
    if (body) opts.data = body;
    const res = await call(opts);
    if (res.status >= 400) throw new Error('HTTP ' + res.status);
    return typeof res.data === 'string' ? res.data : String(res.data == null ? '' : JSON.stringify(res.data));
  }
  // Öffentliche HTTPS-JSON-Abfrage (Update-Prüfung), nativ
  async function getJson(url) {
    const call = plugin();
    if (!call) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    const res = await call({url, method: 'GET', responseType: 'text', headers: {Accept: 'application/vnd.github+json'}, connectTimeout: 6000, readTimeout: 10000});
    if (res.status >= 400) throw new Error('HTTP ' + res.status);
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  }
  // Home-Assistant-REST (nativ, keine CORS-Sperre): base = http(s)://host:port, Token = Langzeit-Zugangstoken
  async function haApi(method, base, path, token, body) {
    const call = plugin();
    if (!call) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    // nur Schema + Host + Port: die eingetragene Adresse kann auf ein Dashboard zeigen (/lovelace/…)
    const origin = (String(base).match(/^https?:\/\/[^\/?#]+/i) || [''])[0];
    const opts = {url: origin + path, method, responseType: 'text', connectTimeout: 5000, readTimeout: 8000,
      headers: Object.assign({Authorization: 'Bearer ' + token}, body ? {'Content-Type': 'application/json'} : {})};
    if (body) opts.data = body;
    const res = await call(opts);
    if (res.status >= 400) throw new Error('Home Assistant: HTTP ' + res.status);
    const d = res.data;
    if (typeof d !== 'string') return d;
    if (/^\s*</.test(d)) throw new Error('Home Assistant: keine API-Antwort unter ' + origin + path);
    return d ? JSON.parse(d) : null;
  }
  // Rohe TCP-Zeile (nur Box-Neustart, Port 17000): läuft in einem Android-Thread, der Aufruf blockiert kurz
  async function tcp(ip, port, line, timeout) {
    if (!window.STTcp) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    const r = String(window.STTcp.send(ip, port, line, timeout || 3000));
    if (r !== 'ok') throw new Error(r.replace(/^ERR:\s*/, ''));
    return r;
  }
  // Google TV: Aufrufe an die Android-Brücke (window.STTv); Antwort "ok" oder "ERR:art[:text]"
  function tvCall(fn, ...args) {
    if (!window.STTv) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    return tvResult(fn, String(window.STTv[fn](...args)));
  }
  // Tasten und Text laufen im Hintergrund der App (der Reihe nach), die Antwort kommt über STTvDone zurück
  const tvWait = new Map();
  let tvId = 0;
  window.STTvDone = (id, r) => { const done = tvWait.get(id); tvWait.delete(id); if (done) done(String(r)); };
  async function tvRun(fn, ip, arg) {
    if (!window.STTv) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly'));
    const r = await new Promise(done => { const id = ++tvId; tvWait.set(id, done); window.STTv.call(id, fn, ip, String(arg == null ? '' : arg)); });
    return tvResult(fn, r);
  }
  function tvResult(fn, r) {
    if (r === 'ok' || r === 'nofield' || (fn === 'scan' && !r.startsWith('ERR:'))) return r;
    const m = /^ERR:(\w+)(?::([\s\S]*))?$/.exec(r) || [], T = (k, a) => window.STI18n.t(lang(), k, a);
    if (m[1] === 'net') throw new Error(T('err.tvNet'));
    if (m[1] === 'auth') throw new Error(T('err.tvAuth'));
    if (m[1] === 'ip') throw new Error(T('err.tvIp'));
    if (m[1] === 'bt') throw Object.assign(new Error(T({perm: 'err.btPerm', off: 'err.btOff', pair: 'err.btPair', conn: 'err.btConn', cut: 'err.btCut', reg: 'err.btReg', redo: 'err.btRedo'}[m[2]] || 'err.btNone')), {btCut: m[2] === 'cut'});
    if (m[1] === 'mic') throw new Error(T('err.tvMic'));
    if (m[1] === 'code') throw new Error(T('err.tvCode', m[2] || ''));
    throw new Error(T('err.tvOther', m[2] || r));
  }
  const tv = {
    pairStart: async ip => tvCall('pairStart', ip), pairFinish: async code => tvCall('pairFinish', code),
    connect: ip => tvRun('connect', ip), power: (ip, on) => tvRun('power', ip, on ? 1 : 0), wake: async mac => tvCall('wake', mac),
    // Zeilen "ip TAB name TAB mac" -> [{ip, name, mac}]
    scan: async prefix => tvCall('scan', prefix || '').split('\n').filter(Boolean).map(l => { const f = l.split('\t'); return {ip: f[0], name: f[1] || 'Google TV', mac: f[2] || ''}; }),
    info: () => { try { const f = String(window.STTv.lastInfo()).split('\t'); return {name: f[0] || '', mac: f[1] || ''}; } catch (e) { return {name: '', mac: ''}; } }, key: (ip, code) => tvRun('key', ip, code), text: (ip, txt) => tvRun('text', ip, txt), del: (ip, n, len) => tvRun('del', ip, n + ',' + len), 
    btPair: () => tvRun('btPair', ''), btConnect: () => tvRun('btConnect', ''), btType: keys => tvRun('btType', '', keys.join(',')),
    btState: () => { try { return String(window.STTv.btState()); } catch (e) { return ''; } }, imeLog: async () => String(window.STTv && window.STTv.imeLog ? window.STTv.imeLog() : ''), keyDown: (ip, code) => tvRun('keyDown', ip, code), keyUp: (ip, code) => tvRun('keyUp', ip, code), voice: async (ip, on) => tvCall('voice', ip, !!on), launch: async (ip, link) => tvCall('launch', ip, link)
  };
  // Home Assistant: natives WebView über dem Platzhalter des Reiters (window.STHa); Ort in CSS-Pixeln
  const ha = {
    show: (url, x, y, w, h, clean) => { if (!window.STHa) throw new Error(window.STI18n.t(lang(), 'err.nativeOnly')); const r = String(window.STHa.show(url, x, y, w, h, !!clean)); if (r !== 'ok') throw new Error(r); },
    hide: () => { try { if (window.STHa) window.STHa.hide(); } catch (e) { /* egal */ } },
    back: () => { try { return !!(window.STHa && window.STHa.back()); } catch (e) { return false; } }
  };
  let storage;
  try { window.localStorage.getItem('x'); storage = window.localStorage; }
  catch (e) { const mem = {}; storage = {getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; }}; }
  // Sprache: gespeicherte Wahl (auto/de/en); "auto" folgt der Systemsprache des Geräts
  const LANG_KEY = 'finglongerer.lang';
  const langPref = () => { try { const v = storage.getItem(LANG_KEY); return v === 'de' || v === 'en' ? v : 'auto'; } catch (e) { return 'auto'; } };
  const lang = () => window.STI18n.resolve(langPref(), (navigator.languages && navigator.languages[0]) || navigator.language);
  const setLangPref = v => { try { storage.setItem(LANG_KEY, v === 'de' || v === 'en' ? v : 'auto'); } catch (e) { /* egal */ } };
  // Fernseher (Google TV): Klasse "tv" für größere Oberfläche und sichtbaren Fokus; ?tv=1 zum Ansehen im Browser
  try { if ((window.STDevice && window.STDevice.isTv()) || /[?&]tv=1\b/.test(location.search)) document.documentElement.classList.add('tv'); } catch (e) { /* kein Fernseher */ }
  const tick = () => { try { if (window.STDevice && window.STDevice.tick) window.STDevice.tick(); } catch (e) { /* ohne Vibration */ } };
  window.STNative = {getJson, http, haApi, tcp, tv, ha, tick, WebSocket: window.WebSocket, storage, lang, langPref, setLangPref};
})();
