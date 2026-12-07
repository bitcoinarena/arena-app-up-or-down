// SPDX-License-Identifier: LicenseRef-Bitcoin-Arena-1.0
// Copyright (c) 2026 The Bitcoin Arena authors. See LICENSE.
// AUDIT attest a10 r3 #1 (P8/P5, role b: one seat of an Up/Down round). The page's order restore (page/market-page.js
// restoreOrdersFromSeats) asks ONE seat - the first that names a lock for the wallet's first order key - which entries the wallet's 8 order
// keys stake (arena-client findLock: the entryId of a lock is that seat's word, up to LOCKS_PER_SEAT a key), fetches every named entry and
// keeps each one whose player key is the wallet's (myOrdersFromEntries) as an order of this tab. One seat that answers every /stake-lock ask
// with 8 made-up entries of the wallet's (public) first order key makes the page keep 64 orders the player never placed, and the tab's
// order list (sessionStorage, the last 50 picks) loses every order the player DID place - with it the Cancel and Sell of each.
// SAFE: one order key is one order - a restore keeps at most one order per key of a round, and never pushes the player's own placed
// orders out of the tab's list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { findLock } from '../../arena-client/src/page-lock.js';
import { myOrdersFromEntries, pickRecord } from '../../arena-client/src/market.js';
import { encodeEntryContract, entryId } from '../../arena-protocol/src/contracts.js';
import { toHex, fromHex } from '../../arena-protocol/src/hash.js';

const SCRIPT = readFileSync(new URL('../page/market-page.js', import.meta.url), 'utf8');
const b32 = (n) => new Uint8Array(32).fill(n);
const GAME = b32(0x33), RID = 'ab'.repeat(32);
const MINE = Array.from({ length: 8 }, (_, i) => b32(0xa0 + i));    // the wallet's 8 order keys of round RID (playerFor)
const base = {
  roundId: fromHex(RID), sessionPubkey: b32(2), stakeCommitment: b32(3), stakeMsat: 61000n, feeMsat: 610n, donationMsat: 0n,
  joinTick: 0, worldSecret: b32(0), vssSharesRef: b32(4), stakePoint: new Uint8Array(33).fill(2), feePreimage: b32(5),
  stakeLockOutpoint: { txid: b32(6), outIdx: 0n }, feeLockOutpoint: { txid: b32(7), outIdx: 1n }, claimKeyAttestationRef: b32(8),
};
// the player's one real order in RID, with its first key - public on every seat of the round
const REAL = { ...base, playerPubkey: MINE[0], pick: 0, limitPrice: 60000, orderExpiryMs: 0n };
const REAL_ID = toHex(entryId(REAL));
const lockJson = (entryIdHex, n) => ({ outpoint: `${toHex(b32(n & 0xff))}:${n}`, entryId: entryIdHex,
  fields: { paymentImage: { kind: 'hash', bytes: '00'.repeat(32) }, amountMsat: '61000', claimPk: '02' + '11'.repeat(32), refundPk: '02' + 'a0'.repeat(32), expiration: 900000 } });

function harness(lies = true) {
  const store = new Map();
  const sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  // the tab's own orders: 20 placed in earlier rounds (each with the session key it is cancelled and sold with), and the real one in RID
  const own = Array.from({ length: 20 }, (_, i) => ({ roundIdHex: (i + 1).toString(16).padStart(64, '0'), entryIdHex: (0x1000 + i).toString(16).padStart(64, '0'),
    pick: 0, gameId: toHex(GAME), stakeMsat: '61000', entryCloseMs: String(Date.now() + 600000), nodes: ['http://liar', 'http://s2', 'http://s3'],
    confirmed: false, order: { limitPrice: 60000, orderExpiryMs: '0', sessionKeyPkcs8: 'kept', placedMs: 1, index: 0 } }));
  own.push({ ...own[0], roundIdHex: RID, entryIdHex: REAL_ID });
  store.set('arena.market.picks', JSON.stringify(own));
  store.set('arena.player.seed', 'seed');
  const forged = new Map();   // the lying seat's made-up entries: id -> bytes
  let n = 0;
  const forge = () => {
    const e = { ...REAL, pick: n % 2, limitPrice: 1000 + n * 100, stakeMsat: 1000000n + BigInt(n) };
    n++;
    const bytes = encodeEntryContract(e), id = toHex(entryId(e));
    forged.set(id, bytes);
    return id;
  };
  const answer = (status, body) => new Response(body === null ? null : (typeof body === 'string' ? body : JSON.stringify(body)), { status });
  const fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/stake-lock') {
      if (lies && u.origin === 'http://liar') return answer(200, Array.from({ length: 8 }, () => lockJson(forge(), n)));   // 8 made-up entries a key
      // the honest seats name the real lock under the first key's refund key only
      return answer(200, u.searchParams.get('refund') === '02' + toHex(MINE[0]) ? [lockJson(REAL_ID, 1)] : []);
    }
    if (u.pathname === '/entry') {
      const id = u.searchParams.get('id');
      if (id === REAL_ID) return new Response(encodeEntryContract(REAL), { status: 200 });
      if (u.origin === 'http://liar' && forged.has(id)) return new Response(forged.get(id), { status: 200 });
      return answer(404, 'no such entry');
    }
    return answer(404, 'no');
  };
  const ARENACLIENT = { toHex, fromHex, findLock: (o) => findLock({ ...o, fetcher: fetch }), myOrdersFromEntries, pickRecord,
    playerFor: (round, { order }) => ({ pubkey: MINE[order] }), tabSeed: () => new Uint8Array(32), roundPays: () => true, marketForRound: () => ({ name: 'BTC Up or Down' }) };
  const ctx = { sessionStorage, fetch, ARENACLIENT, console: { log() {}, warn() {} }, setInterval: () => 0, setTimeout: () => 0,
    AbortSignal, URL, Response, Promise, Date, JSON, Uint8Array, ArrayBuffer, Map, Set, BigInt, Number, String, Object, Array,
    document: { getElementById: () => ({ insertAdjacentHTML() {} }) } };
  ctx.window = ctx;
  ctx.ARENA_GAME = { market: {}, game: { id: toHex(GAME) } };
  ctx.ARENA_CURVE = {};
  ctx.ARENA_LOBBY_ROWS = [{ id: RID, contract: { gameId: GAME, entryCloseMs: BigInt(Date.now() + 600000), stakeMsat: 61000n }, free: false }];
  ctx.ARENA_ROW_NODES = () => ['http://liar', 'http://s2', 'http://s3'];
  vm.createContext(ctx);
  vm.runInContext(SCRIPT, ctx);
  const picks = () => JSON.parse(store.get('arena.market.picks'));
  return { ctx, picks, own };
}

test('one seat\'s made-up locks never push the player\'s own placed orders out of the tab, and one order key is one order', async () => {
  const H = harness();
  await H.ctx.restoreOrdersFromSeats();
  const kept = H.picks();
  const ownLeft = H.own.filter((p) => kept.some((k) => k.entryIdHex === p.entryIdHex)).length;
  const ofKey0 = kept.filter((k) => k.roundIdHex === RID && k.order && Number(k.order.index) === 0).length;
  const restored = kept.filter((k) => k.order && k.order.restored).length;
  assert.equal(ownLeft, H.own.length, `the tab kept ${ownLeft} of the player's ${H.own.length} placed orders (${restored} restored orders it never placed now fill its list)`);
  assert.ok(ofKey0 <= 1, `round ${RID.slice(0, 8)} holds ${ofKey0} orders of the wallet's first order key, which made one`);
});

test('control: with an honest first seat the restore keeps every placed order and adds none', async () => {
  const H = harness(false);
  await H.ctx.restoreOrdersFromSeats();
  const kept = H.picks();
  assert.equal(H.own.filter((p) => kept.some((k) => k.entryIdHex === p.entryIdHex)).length, H.own.length);
  assert.equal(kept.filter((k) => k.order && k.order.restored).length, 0);
});
