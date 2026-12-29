// Zustandsabfrage der Boxen: dauert sie länger als der Takt (Box nicht erreichbar), muss der Stand trotzdem ankommen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../www/app.js', import.meta.url), 'utf8');
const fn = /async function refresh\(force\) \{[\s\S]*?\n\}/.exec(src);
assert.ok(fn, 'refresh() nicht gefunden');
const app = new Function('api', `let cfg, state = [], dragging = false, inflight = 0, lastRefresh = 0, refSeq = 0, refRun = 0, drawnSig = '';
  const document = {hidden: false}, ui = {tab: 'bose'}, toast = () => {}, paint = () => {}, render = () => {};
  ${fn[0]}
  return {refresh, state: () => state};`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let calls = 0, fail = false;
const a = app(async () => { calls++; await sleep(100); if (fail) throw new Error('weg'); return {config: {}, speakers: ['Stand ' + calls]}; });
for (let i = 0; i < 6; i++) { a.refresh(); await sleep(40); }      // Takt schneller als die Antwort
assert.ok(a.state().length, 'Stand kommt nie an, wenn die Abfrage länger dauert als der Takt');
assert.ok(calls <= 3, 'Abfragen stauen sich: ' + calls);
await sleep(120);
fail = true; await a.refresh(); fail = false;                      // nach einem Fehler geht es weiter
const n = calls; await a.refresh();
assert.equal(calls, n + 1, 'nach einem Fehler wird nicht mehr abgefragt');
a.refresh(); const m = calls; await a.refresh(true);               // nach einem Befehl sofort neu abfragen
assert.equal(calls, m + 1); assert.deepEqual(a.state(), ['Stand ' + calls]);
console.log('Zustandsabfrage bestanden');
