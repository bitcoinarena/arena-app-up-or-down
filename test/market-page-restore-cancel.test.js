// SPDX-License-Identifier: LicenseRef-Bitcoin-Arena-1.0
// Copyright (c) 2026 The Bitcoin Arena authors. See LICENSE.
// A CANCEL MADE IN ANOTHER SESSION (bitcoin-arena kanban #3080, feedback #359): page/market-page.js's restoreOrdersFromSeats run here with a
// stand-in page and seats. An order its player cancelled in another tab or on another device must come back from the seats cancelled - and so
// without Cancel in the version 26 client - when the round's seats say so through GET /cancel?entry=<id>, on the rule the page's own cancel
// stands on (two hosts; one when all seats sit on one host). One seat's word is not enough, and seats without the read leave it as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SCRIPT = readFileSync(new URL('../page/market-page.js', import.meta.url), 'utf8');
const CLIENT = readFileSync(new URL('../client/index-v26.html', import.meta.url), 'utf8');
const ROUND = 'ab'.repeat(32), GAME = 'ef'.repeat(32);
const CANCELLED = 'c1'.repeat(32), OPEN = 'c2'.repeat(32);
const CLOSE_MS = Date.now() + 10 * 60000;

// the version 26 client's own rule for a Cancel button (index-v26.html openCards), lifted by its text
const canCancel = (() => {
  const from = CLIENT.indexOf('const canCancel = '), to = CLIENT.indexOf(';', from);
  assert.ok(from > 0 && to > from, 'index-v26.html holds canCancel');
  return new Function('o', 'l', CLIENT.slice(from, to) + '; return canCancel;');
})();

// seats: { origin: { cancels: Map entry -> { held, cancelled } } or { old: true } (no GET /cancel: 404) }; `locks`: the seat holding the locks
function page(seats, { locks = Object.keys(seats)[0] } = {}) {
  const store = new Map([['arena.player.seed', 'seed']]);
  const sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const asked = [];
  const json = (status, x) => ({ ok: status === 200, status, json: async () => x, arrayBuffer: async () => new ArrayBuffer(8), text: async () => 'no such door' });
  const fetch = async (url) => {
    const u = new URL(url), s = seats[u.origin];
    if (!s) throw new Error('down');
    if (u.pathname === '/market-rounds') return json(200, { rounds: [] });
    if (u.pathname === '/entry') return json(200, null);
    if (u.pathname === '/cancel') {
      const e = u.searchParams.get('entry');
      asked.push({ seat: u.origin, entry: e });
      if (s.old) return json(404, null);
      const c = (s.cancels && s.cancels.get(e)) || { held: false, cancelled: false };
      return json(200, { entry: e, round: ROUND, order: true, ...c });
    }
    return json(404, null);
  };
  const nodes = Object.keys(seats);
  const ARENACLIENT = {
    fromHex: (x) => x, toHex: (x) => x, tabSeed: () => 'seed',
    roundPays: () => true, marketForRound: () => ({ outcomes: ['Up', 'Down'] }),
    playerFor: (round, { order }) => ({ pubkey: 'key' + order }),
    // the seat holding the wallet's locks names both orders' entries under key0 and key1
    findLock: async ({ playerPubkey, nodes: at }) => (at[0] === locks ? ({ key0: [{ entryId: CANCELLED }], key1: [{ entryId: OPEN }] }[playerPubkey] || []) : []),
    myOrdersFromEntries: ({ entries }) => entries.map((e) => ({ entryIdHex: e.idHex, orderIndex: e.idHex === CANCELLED ? 0 : 1, pick: 0, limitPrice: 40000,
      orderExpiryMs: '0', stakeMsat: '100000' })),
    pickRecord: ({ roundIdHex, entryIdHex, pick, nodes: n }) => ({ roundIdHex, entryIdHex, pick, nodes: n, gameId: GAME, entryCloseMs: CLOSE_MS, confirmed: false }),
  };
  const ctx = { sessionStorage, fetch, ARENACLIENT, console: { log() {}, warn() {} }, setInterval: () => 0, setTimeout: () => 0, AbortSignal: { timeout: () => undefined },
    crypto: { getRandomValues: (a) => a }, URL, document: { getElementById: () => ({ insertAdjacentHTML() {} }) },
    ARENA_GAME: { market: {}, game: { id: GAME } }, ARENA_CURVE: {},
    ARENA_LOBBY_ROWS: [{ id: ROUND, contract: { gameId: GAME, entryCloseMs: CLOSE_MS }, free: false }], ARENA_ROW_NODES: () => nodes };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SCRIPT, ctx);
  const order = (e) => { const p = JSON.parse(store.get('arena.market.picks') || '[]').find((x) => x.entryIdHex === e); return p && p.order; };
  // as index.html's market.orders() hands an order to the client
  const shown = (e) => { const o = order(e); return { entry: e, cancelled: !!o.cancelled, entryCloseMs: CLOSE_MS, orderExpiryMs: Number(o.orderExpiryMs) }; };
  return { restore: () => ctx.restoreOrdersFromSeats(), order, shown, asked };
}
const said = (entries) => ({ cancels: new Map(entries.map(([e, c]) => [e, c])) });

test('#3080 an order cancelled in another session comes back cancelled, without Cancel; the other order stays open', async () => {
  const P = page({ 'http://seat1.example': said([[CANCELLED, { held: true, cancelled: true }]]), 'http://seat2.example': said([[CANCELLED, { held: true, cancelled: true }]]),
    'http://seat3.example': said([]) });
  await P.restore();
  assert.ok(P.order(CANCELLED) && P.order(CANCELLED).restored, 'the cancelled order is restored');
  assert.equal(P.order(CANCELLED).cancelled, true, 'two hosts said it is cancelled');
  assert.equal(canCancel(P.shown(CANCELLED), null), false, 'no Cancel for it');
  assert.equal(P.order(OPEN).cancelled, undefined, 'the order nobody cancelled is not marked');
  assert.equal(canCancel(P.shown(OPEN), null), true, 'and keeps its Cancel');
});

test('#3080 a cancel held for the next batch counts as POST /cancel\'s 202 "inNextBatch" does', async () => {
  const P = page({ 'http://seat1.example': said([[CANCELLED, { held: true, cancelled: false }]]), 'http://seat2.example': said([[CANCELLED, { held: true, cancelled: false }]]) });
  await P.restore();
  assert.equal(P.order(CANCELLED).cancelled, true);
});

test('#3080 one host\'s word is not enough: one seat saying cancelled, or two seats of one host among others', async () => {
  const one = page({ 'http://seat1.example': said([[CANCELLED, { held: true, cancelled: true }]]), 'http://seat2.example': said([]), 'http://seat3.example': said([]) });
  await one.restore();
  assert.equal(one.order(CANCELLED).cancelled, undefined);
  const host = page({ 'http://seat1.example:1': said([[CANCELLED, { held: true, cancelled: true }]]), 'http://seat1.example:2': said([[CANCELLED, { held: true, cancelled: true }]]),
    'http://seat2.example': said([]) });
  await host.restore();
  assert.equal(host.order(CANCELLED).cancelled, undefined, 'two seats on one host are one vote');
  // ... but a round whose seats all sit on one host: that host's word is the round's (as the page's own cancel counts it)
  const single = page({ 'http://seat1.example:1': said([[CANCELLED, { held: true, cancelled: true }]]), 'http://seat1.example:2': said([]) });
  await single.restore();
  assert.equal(single.order(CANCELLED).cancelled, true);
});

test('#3080 seats without the read (404) leave the restored order as before: open, with Cancel', async () => {
  const P = page({ 'http://seat1.example': { old: true }, 'http://seat2.example': { old: true }, 'http://seat3.example': { old: true } });
  await P.restore();
  assert.ok(P.order(CANCELLED), 'restored as before');
  assert.equal(P.order(CANCELLED).cancelled, undefined);
  assert.equal(canCancel(P.shown(CANCELLED), null), true);
});

test('#3080 bounded: the seat holding the locks first, 4 seats at a time, no more once two hosts said so', async () => {
  const seats = {};
  for (let i = 1; i <= 12; i++) seats[`http://seat${i}.example`] = said([]);
  seats['http://seat12.example'] = said([[CANCELLED, { held: true, cancelled: true }]]);
  seats['http://seat1.example'] = said([[CANCELLED, { held: true, cancelled: true }]]);
  const P = page(seats, { locks: 'http://seat12.example' });
  await P.restore();
  assert.equal(P.order(CANCELLED).cancelled, true);
  const forCancelled = P.asked.filter((a) => a.entry === CANCELLED);
  assert.equal(forCancelled[0].seat, 'http://seat12.example', 'the seat holding the locks is asked first');
  assert.equal(forCancelled.length, 4, 'one group of 4 seats was enough');
  assert.ok(P.asked.filter((a) => a.entry === OPEN).length <= 12, 'an order nobody cancelled: each seat asked once at most');
});
