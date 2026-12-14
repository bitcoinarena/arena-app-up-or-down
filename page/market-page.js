// SPDX-License-Identifier: LicenseRef-Bitcoin-Arena-1.0
// Copyright (c) 2026 The Bitcoin Arena authors. See LICENSE.
// UP/DOWN'S PART OF THE ARENA PAGE (kanban #521: every game whole under its plugin): the markets' page code - the pick the sheet chose,
// the tab's picks and hidden moves, the market outcomes read from the seats, the orders restored from them, the lobby's market lines and
// the pick sheet itself. It was lines of the page's main script; the page loads it as a classic script just before that script, so its
// top-level names are the page's names exactly as before (it uses none of the main script's own). Its markup, the pick sheet, is put
// where it stood (after #arena-lobby); its CSS is market-page.css beside this file.
document.getElementById('arena-lobby').insertAdjacentHTML('afterend', '<div id="arena-pick" role="dialog" aria-modal="true" aria-label="pick an outcome"><div class="sheet"></div></div>');
    // ---------------------------------------------------------------- markets (§0A.7a)
    // THE PICK THE SHEET CHOSE, read by the join it starts: { round, pick, gameId, confirmed, manifestHex }
    window.ARENA_PICK_CHOSEN = null;
    function pickFor(roundIdHex) { const c = window.ARENA_PICK_CHOSEN; return c && c.round === roundIdHex ? c : null; }
    // an unpinned market the player confirmed a second time on the sheet (§0A.6): only that game, only for that join
    function confirmedMarkets() { const c = window.ARENA_PICK_CHOSEN; return c && c.confirmed ? new Set([c.gameId]) : null; }
    // THE TAB'S PICKS, kept with the tab's seed (sessionStorage): what the lobby's market lines are made of
    const PICKS_KEY = 'arena.market.picks';
    function readPicks() { try { return JSON.parse(window.sessionStorage.getItem(PICKS_KEY) || '[]'); } catch { return []; } }
    function rememberPick(p) {
      try {
        const c = window.ARENA_PICK_CHOSEN;
        const all = readPicks().filter((x) => (p.order ? x.entryIdHex !== p.entryIdHex : x.roundIdHex !== p.roundIdHex));
        all.push(Object.assign({}, p, c && c.manifestHex ? { manifestHex: c.manifestHex } : {}));
        // PLACED PICKS ARE NEVER PUSHED OUT BY RESTORED ONES (bitcoin-arena kanban #4387, audit attest a10-3-1): one seat named 64 made-up
        // entries under the wallet's first order key and the last 50 picks were all of them - every order this tab placed, with its Cancel,
        // Sell and result line, was gone. Past 50, the oldest restored picks go first, then the oldest of the rest.
        while (all.length > 50) { const i = all.findIndex((x) => x.order && x.order.restored); all.splice(i >= 0 ? i : 0, 1); }
        window.sessionStorage.setItem(PICKS_KEY, JSON.stringify(all));
      } catch { /* kept for this page only */ }
    }
    // a pick's market: the one this page pins, or the manifest the player confirmed (kept with the pick)
    function marketOfPick(p) {
      // its round as the pick kept it: a template's round asks its own question and a scalar template's names its bounds
      const round = ARENACLIENT.roundOfPick ? ARENACLIENT.roundOfPick(p) : { gameId: ARENACLIENT.fromHex(p.gameId) };
      return ARENACLIENT.marketForRound(round, p.manifestHex ? { manifestBytes: ARENACLIENT.fromHex(p.manifestHex) } : {});
    }
    // THE OUTCOMES OF THE TAB'S PICKS, read from the seats every 10 s once a pick's entries have closed, each checked by this
    // page against the attestors it pinned (ARENACLIENT.checkAttestation) - a seat's word alone is shown unverified
    const MARKET_OUTCOMES = new Map();
    window.ARENA_MARKET_OUTCOMES = MARKET_OUTCOMES;
    // THE ROUNDS WHOSE OUTCOME THIS PAGE HAS ASKED THE SEATS FOR AT LEAST ONCE
    const OUTCOMES_READ = new Set();
    const BOOK_TRIES = 5;   // feedback #157: a book claim is asked for at most this often
    async function readMarketOutcomes() {
      for (const p of readPicks()) {
        if (Date.now() < Number(p.entryCloseMs)) continue;
        const had = MARKET_OUTCOMES.get(p.roundIdHex);
        // THE PICK'S ROW IN THE TABLE (measured live 18:05Z: a seat outside the round's committee answers ATTESTED with
        // an empty table marked refunded - and the first answer was kept, so a won and a lost order both read "your pick is not in
        // the signer nodes' table" and stayed "waiting for the result"): every seat asked at once, the answer holding this pick's
        // entry kept, else the fullest; a final, verified answer is kept for good only once it holds the row
        const hasRow = (o) => !!(o && o.table && Array.isArray(o.table.rows) && o.table.rows.some((x) => x.entryId === p.entryIdHex));
        if (had && had.state === 'ATTESTED' && had.final && had.check && had.check.verified && (hasRow(had) || !p.entryIdHex) && (had.agreedBy || 0) >= 2 && (!p.order || p.bookClaim || (p.bookTries || 0) >= BOOK_TRIES || !ARENACLIENT.bookClaimOf)) continue;
        const market = marketOfPick(p);
        // a market this page cannot read is asked no more - and its orders are not kept out of sight for it (quietOrders)
        if (!market) { OUTCOMES_READ.add(p.roundIdHex); continue; }
        const answers = (await Promise.all((p.nodes || []).map((n) => fetch(String(n).replace(/\/+$/, '') + '/outcome?round=' + p.roundIdHex, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null)))).filter(Boolean);
        OUTCOMES_READ.add(p.roundIdHex);
        const rowsOf = (o) => (o && o.table && Array.isArray(o.table.rows) ? o.table.rows.length : -1);
        // EVERY ANSWER THAT HOLDS THE ROW IS CHECKED, NOT ONLY THE FIRST SEAT'S (kanban #2922, feedback #224): checkMarketOutcome does not throw
        // on a bad answer, it says { verified: false } - and the first seat's answer alone was checked and kept, so one seat with an
        // unverifiable answer held the result and the book claim back for good while the others held a verifiable one. The answers with
        // the row first, in seat order, then the rest, fullest first; the first verified one is kept
        // THE TABLE THE MOST SEATS SERVE BYTE FOR BYTE (bitcoin-arena kanban #3019): the first answer holding the row was kept, and one seat listed
        // first served the real, public attestation (it verifies) with a table of the player's row alone - no losers, a losing pool of 0 - so the
        // verified winner read "nobody took the other side - refunded" and, since #3009, the order counted as refund-only. Each answer now carries how
        // many seats served its table byte for byte (agreedBy); a table at least two seats agree on is checked before any other, the most agreed
        // first, and an answer is kept for good only with that agreement - one seat's table is never preferred to one two or more seats serve
        const tableKey = (o) => (o && o.table && typeof o.table === 'object' ? JSON.stringify(o.table) : null);
        const served = new Map();
        for (const o of answers) { const k = tableKey(o); if (k !== null) served.set(k, (served.get(k) || 0) + 1); }
        for (const o of answers) { const k = tableKey(o); o.agreedBy = k === null ? 0 : served.get(k); }
        const agreed = (o) => (o.agreedBy >= 2 ? o.agreedBy : 0);
        const ranked = [...answers.filter(hasRow), ...answers.filter((o) => !hasRow(o)).sort((a, b) => rowsOf(b) - rowsOf(a))]
          .map((o, i) => ({ o, i })).sort((a, b) => (agreed(b.o) - agreed(a.o)) || (a.i - b.i)).map((x) => x.o);
        const best = ranked[0];
        // NO ROW ANYWHERE, ITS ROUND CLOSED: an order that matched nobody has no row - the table holds filled positions
        // only. Its position read from the round's books: 0 shares, 0 cost and no sell debt at two seats is an order that matched
        // nobody, its stake back whole. NOT ONE SEAT'S WORD, AND NOT FOR GOOD (feedback #239): the first seat whose book held the entry
        // made it "unfilled" for good; now two seats' empty positions are needed, and it is read again on every pass until a book claim settles it
        const anyRow = answers.some(hasRow);
        if (anyRow && p.unfilled && !p.bookClaim) rememberPick(Object.assign({}, p, { unfilled: false }));
        if (best && best.state === 'ATTESTED' && !anyRow && p.entryIdHex && !p.bookClaim && Date.now() > Number(p.entryCloseMs) + 5000) {
          const books = (await Promise.all((p.nodes || []).map((n) => fetch(String(n).replace(/\/+$/, '') + '/book?round=' + p.roundIdHex, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
            .then((r) => (r.ok ? r.json() : null)).catch(() => null)))).filter(Boolean);
          const empty = (x) => !!x && (x.shares || []).every((v) => String(v) === '0') && String(x.cost || '0') === '0' && String(x.sellDebt || '0') === '0';
          const unfilled = books.filter((b) => empty((b.positions || []).find((x) => x && x.entry === p.entryIdHex))).length >= 2;
          if (unfilled !== !!p.unfilled) rememberPick(Object.assign({}, p, { unfilled }));
        }
        let shown = null;
        for (const o of ranked.filter((x, i) => i === 0 || hasRow(x))) {
          try {
            // EVERY KIND CHECKED HERE: an outcome attestation, a scalar market's value attestation, or a market on a
            // game's source result - whose committee this page derives from the chain itself (clientCommittee), never the seats' list
            if (o.attestation || o.gameOutcome) o.check = ARENACLIENT.checkMarketOutcome ? await ARENACLIENT.checkMarketOutcome({ outcome: o, market,
              roundIdHex: p.roundIdHex, sourceRoundIdHex: p.sourceRoundIdHex || null, entryCloseMs: p.entryCloseMs,
              verifySchnorr: (sig, msg, key) => window.ARENA_CURVE.verify(sig, msg, key),
              // a market whose attestors are drawn per round (#630): the round's 7, derived here from the chain and census
              roundAttestors: ARENACLIENT.roundAttestors ? (rid) => ARENACLIENT.roundAttestors(rid, p.nodes || [], { curve: window.ARENA_CURVE }) : null,
              // a series source round (Tick Tock's): its series' template from the seats, believed once it hashes to the series id
              sourceSeries: (sid) => ARENACLIENT.fetchSeriesTemplate({ seriesIdHex: sid, nodes: p.nodes || [], fetcher: (u, o) => fetch(u, o),
                timeout: (ms) => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined) }),
              sourceCommittee: async (sourceHex, source) => {
                const got = await ARENACLIENT.clientCommittee(sourceHex, source, p.nodes || [], { curve: window.ARENA_CURVE, compare: false, roles: ['settlement'] });
                return got && got.ok ? got.committees.settlement.map((k) => ARENACLIENT.toHex(k)) : null;
              } }) : (o.attestation ? await ARENACLIENT.checkAttestation({ attestationHex: o.attestation, market, roundIdHex: p.roundIdHex }) : undefined);
            if (o.check && o.check.verified) {
              // never in place of a verified table more seats agreed on (#3019)
              const before = MARKET_OUTCOMES.get(p.roundIdHex);
              if (!(before && before.check && before.check.verified && agreed(before) > agreed(o))) MARKET_OUTCOMES.set(p.roundIdHex, o);
              shown = null; break;
            }
            if (!shown) shown = o;
          } catch { /* the next seat */ }
        }
        // none verified: the first answer is shown unverified - never in place of a verified one this page holds
        const held = MARKET_OUTCOMES.get(p.roundIdHex);
        if (shown && !(held && held.check && held.check.verified)) MARKET_OUTCOMES.set(p.roundIdHex, shown);
        // WHAT THE BOOK PAYS THIS ORDER (kanban #2902, feedback #140): an order book round is settled by its book, not by the
        // pari-mutuel table - with a sell the pick's side alone no longer says won or lost. Once the outcome is verified, the round's
        // book is read from its seats and settled here by the protocol's rule (ARENACLIENT.bookClaimOf: two seats' identical books)
        const got = MARKET_OUTCOMES.get(p.roundIdHex);
        // AT MOST BOOK_TRIES READS, A MINUTE APART (feedback #157): an order the seats' books cannot settle here (one seat's book, books that differ)
        // is asked again a few times, not every 10 s for good; an order that matched nobody - zero shares and cost in two seats' identical books - is
        // paid back whole by the book: its claim is its stake, and it is read no more
        if (p.order && p.entryIdHex && !p.bookClaim && ARENACLIENT.bookClaimOf && got && got.state === 'ATTESTED' && got.check && got.check.verified && Number.isInteger(got.outcome)
          && (p.bookTries || 0) < BOOK_TRIES && Date.now() - (p.bookTriedMs || 0) > 60000) {
          const books = (await Promise.all((p.nodes || []).map((n) => fetch(String(n).replace(/\/+$/, '') + '/book?round=' + p.roundIdHex, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
            .then((r) => (r.ok ? r.json() : null)).catch(() => null)))).filter(Boolean);
          const claim = ARENACLIENT.bookClaimOf({ books, outcome: got.outcome, entryIdHex: p.entryIdHex, stakeMsat: String(p.stakeMsat) });
          const posOf = (bk) => (bk && Array.isArray(bk.positions) ? bk.positions.find((x) => x && x.entry === p.entryIdHex) : null);
          const none = (x) => !!x && (x.shares || []).every((v) => String(v) === '0') && String(x.cost || '0') === '0' && String(x.sellDebt || '0') === '0';
          const nobody = !claim && books.filter((bk) => none(posOf(bk))).length >= 2;
          if (claim) rememberPick(Object.assign({}, p, { bookClaim: claim }));
          else if (nobody) rememberPick(Object.assign({}, p, { unfilled: true, bookClaim: { outMsat: String(p.stakeMsat), gainMsat: '0', unfilled: true } }));
          else rememberPick(Object.assign({}, p, { bookTries: (p.bookTries || 0) + 1, bookTriedMs: Date.now() }));
        }
      }
    }
    setInterval(() => { readMarketOutcomes().catch((e) => console.warn('[arena] market outcomes: ' + e.message)); }, 10000);
    // THE FIRST READ AT ONCE, not 10 s after load: the orders closed before the load wait out of sight for it (quietOrders)
    const PAGE_LOADED_MS = Date.now();
    setTimeout(() => { readMarketOutcomes().catch((e) => console.warn('[arena] market outcomes: ' + e.message)); }, 300);
    // MY ORDERS FROM THE SEATS (2026-10-17: "When I reload the page my open orders are gone and still no closed
    // orders"; "Have the open orders from the nodes not from local storage"): the tab's picks live in sessionStorage, which a reload,
    // a new tab or another device does not have. Every 15 s, in a market game, each paid round of it the lobby lists is read from its
    // own signer seats (its book's positions and resting buys); every entry not looked at yet is fetched (GET /entry) and kept when its
    // player key is one this wallet makes for that round (playerFor, order 0..7) - it is a pick of this wallet again, as the order
    // made it, so its result, My orders and the past orders follow. Its cancel key is not on the seats: a restored order is not
    // cancelled from here. The next order in that round takes the next key.
    const ORDER_KEYS = 8;
    const ENTRIES_SEEN = new Set();
    // THE ROUNDS THAT TOOK ORDERS LATELY, from the seats (GET /market-rounds, the last 24 h): asked once a minute, each round's
    // contract fetched once by its id (fetchRound: it hashes to the id) - an order of this wallet in a round that closed while no tab
    // of it was open is read back from there
    // ONE SEAT'S ANSWER IS NOT A WORK LIST (bitcoin-arena kanban #3368): every id of every seat's answer went into one set, and each was
    // fetched from every seat in turn, one after the other (30 s a seat) - one seat listing 3,000 made-up ids made the page send 12,000
    // GET /round to the others, kept a null for each for good, and held the order restore behind that loop. Now: at most the door's own 200
    // ids read from each seat's answer, the ids more seats list first, at most MARKET_ROUNDS_PER_PASS new contracts fetched a pass, 4 at a
    // time with a short read; an id no seat could hand is kept apart, bounded, so made-up ids never push the real contracts out
    const MARKET_ROUNDS = new Map();   // id -> contract read and checked (fetchRound: it hashes to the id)
    const MARKET_ROUNDS_UNREAD = new Set();   // ids no seat handed a contract for: not asked again while kept
    const MARKET_ROUNDS_MAX = 2000;           // as ROUNDS_KEPT_MAX, the oldest dropped first
    const MARKET_ROUNDS_PER_SEAT = 200;       // the door answers at most 200 (order-batch.js recentRounds)
    const MARKET_ROUNDS_PER_PASS = 24;
    const MARKET_ROUND_READ_MS = 8000;
    const keepBounded = (c, max) => { while (c.size > max) c.delete(c.keys().next().value); };
    let marketRoundsAt = 0, marketRoundsRead = null;
    async function recentMarketRounds(nodes) {
      if (Date.now() - marketRoundsAt < 60000) return;
      marketRoundsAt = Date.now();
      const since = Date.now() - 24 * 3600 * 1000;
      const said = await Promise.all(nodes.map((n) => fetch(String(n).replace(/\/+$/, '') + '/market-rounds?since=' + since, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)));
      // how many seats list each id, and where it first stood (each answer newest first)
      const seen = new Map();
      for (const x of said) {
        const ids = new Set((x && Array.isArray(x.rounds) ? x.rounds.slice(0, MARKET_ROUNDS_PER_SEAT) : []).map((r) => String(r && r.round)).filter((id) => /^[0-9a-f]{64}$/.test(id)));
        let at = 0;
        for (const id of ids) { const s = seen.get(id); if (s) { s.seats++; s.at = Math.min(s.at, at); } else seen.set(id, { seats: 1, at }); at++; }
      }
      const wanted = [...seen].filter(([id]) => !MARKET_ROUNDS.has(id) && !MARKET_ROUNDS_UNREAD.has(id))
        .sort((a, b) => (b[1].seats - a[1].seats) || (a[1].at - b[1].at)).slice(0, MARKET_ROUNDS_PER_PASS).map(([id]) => id);
      const fetcher = (u, o) => fetch(u, Object.assign({}, o, { signal: AbortSignal.timeout(MARKET_ROUND_READ_MS) }));
      await inBatches(wanted, 4, async (id) => {
        let contract = null;
        try { contract = (await ARENACLIENT.fetchRound(id, nodes, { fetcher })).contract || null; } catch { contract = null; }
        if (contract) { MARKET_ROUNDS.set(id, contract); keepBounded(MARKET_ROUNDS, MARKET_ROUNDS_MAX); }
        else { MARKET_ROUNDS_UNREAD.add(id); keepBounded(MARKET_ROUNDS_UNREAD, MARKET_ROUNDS_MAX); }
      });
    }
    window.ARENA_RESTORED_ORDERS = [];
    // A CLOSED ROUND IS READ ONCE (nothing new can enter it), AND AT MOST 4 ROUNDS AT ONCE (measured 2026-10-23 16:2xZ with 20
    // market bots: a new browser's first restore read every round of the last 24 h from all 14 seats and then every entry in each -
    // the bots' too - about 2,000 requests in 5 s, most failing with ERR_INSUFFICIENT_RESOURCES, the page's CPU high and the
    // seats asked for nothing)
    const ROUNDS_READ = new Set();
    async function inBatches(list, n, fn) { for (let i = 0; i < list.length; i += n) await Promise.all(list.slice(i, i + n).map(fn)); }
    // A CANCEL MADE IN ANOTHER SESSION (bitcoin-arena kanban #3080, feedback #359): an order read back from the seats came back open, with
    // Cancel, though its player had cancelled it in another tab or on another device - the cancel was kept only in that session's storage, and
    // POST /cancel was the only answer that said so. Each seat now answers GET /cancel?entry=<id> { held, cancelled }: it holds the player's
    // signed cancel, or a certified batch carried it. The order comes back cancelled on the rule the page's own cancel stands on (index.html
    // market.cancel, kanban #3880): two hosts of the round say so (one when all its seats sit on one host), one host one vote, `held` counting
    // as the POST's 202 "inNextBatch" does. A seat without the read (404, an older seat) or one that does not answer says nothing, so with
    // none the order comes back as before. The round's seats are asked 4 at a time, the one holding the wallet's locks first, until enough said so.
    const RESTORED_CANCEL_READ_MS = 5000;
    const cancelHostOf = (n) => { try { const u = new URL(String(n).trim()); if (u.hostname) return u.hostname.toLowerCase().replace(/\.+$/, ''); } catch { /* not a URL */ } return String(n).replace(/\/+$/, ''); };
    async function cancelledAtSeats(entryIdHex, nodes, first = null) {
      const list = [...new Set([first, ...(nodes || [])].filter(Boolean).map((n) => String(n).replace(/\/+$/, '')))];
      const need = Math.min(2, new Set(list.map(cancelHostOf)).size);
      const said = new Set();
      for (let i = 0; i < list.length && need > 0 && said.size < need; i += 4) {
        await Promise.all(list.slice(i, i + 4).map((n) => fetch(n + '/cancel?entry=' + entryIdHex, { cache: 'no-store', signal: AbortSignal.timeout(RESTORED_CANCEL_READ_MS) })
          .then((r) => (r.ok ? r.json() : null))
          .then((x) => { if (x && String(x.entry).toLowerCase() === entryIdHex && (x.cancelled === true || x.held === true)) said.add(cancelHostOf(n)); })
          .catch(() => { /* says nothing */ })));
      }
      return need > 0 && said.size >= need;
    }
    async function restoreOrdersFromSeats() {
      const G = window.ARENA_GAME;
      if (!G || !G.market || !ARENACLIENT.myOrdersFromEntries || !window.ARENA_CURVE) return;
      let seed = null;
      try { if (window.sessionStorage.getItem('arena.player.seed')) seed = ARENACLIENT.tabSeed({ storage: window.sessionStorage, random: (n) => crypto.getRandomValues(new Uint8Array(n)) }); } catch { seed = null; }
      if (!seed) return;                                  // no wallet in this tab yet: nothing is minted for this
      const known = new Set(readPicks().map((x) => x.entryIdHex));
      // the rounds the lobby lists, and those just closed that the seats still list (an order there has its result to show)
      const listed = [...(window.ARENA_LOBBY_ROWS || []), ...(window.ARENA_LOBBY_CLOSED || []).map((c) => ({ id: c.id, contract: c.contract, free: false }))];
      // the seats of this game's side (those of a round of it listed now), and the rounds that took orders on them lately
      const sideRow = listed.find((r) => r && r.contract && ARENACLIENT.toHex(r.contract.gameId) === String(G.game.id));
      const sideNodes = sideRow && window.ARENA_ROW_NODES ? window.ARENA_ROW_NODES(sideRow.id) : [];
      if (sideNodes.length) {
        // NOT IN FRONT OF THE RESTORE (#3368): the rounds this page knows are read now; a read of new ones that takes longer than 5 s goes
        // on beside it, and what it finds is read on the next pass
        if (!marketRoundsRead) marketRoundsRead = recentMarketRounds(sideNodes).catch(() => { /* the next minute */ }).finally(() => { marketRoundsRead = null; });
        await Promise.race([marketRoundsRead, new Promise((ok) => setTimeout(ok, 5000))]);
        const have = new Set(listed.map((r) => r && r.id));
        for (const [id, contract] of MARKET_ROUNDS) if (contract && !have.has(id)) listed.push({ id, contract, free: false, nodes: sideNodes });
      }
      const rows = listed.filter((r) => r && !r.free && r.contract && ARENACLIENT.roundPays && ARENACLIENT.roundPays(r.contract) !== false
        && ARENACLIENT.marketForRound && ARENACLIENT.marketForRound(r.contract) && ARENACLIENT.toHex(r.contract.gameId) === String(G.game.id));
      // THE ROUNDS SIDE BY SIDE, THEIR ENTRIES TOO (measured live 2026-10-17 ~21:10Z, UI 210: a wallet's 14 orders in 9
      // rounds appeared 15-35 s after the page loaded - every round's book, then every entry in it, each player's, was read after the
      // one before, each from the first seat that answered): every round at once, and a round's entries at once, each asked first of a
      // different seat of the round's
      // 12 ROUNDS A PASS, NEWEST FIRST (three hours of windows a pass; the older ones on the passes after): an order this browser
      // placed itself is in its collect records and Settings' Rescan anyway - this read is for orders placed on another device
      // THE ROUNDS AN ORDER CAN BE IN FIRST (kanban #592, measured live 2026-10-23 20:2xZ: a second tab of a wallet with 8 orders in the open
      // window restored none - the 12 rounds with the latest close were always the series' next 72 h, where nobody holds an order yet, and
      // the open window never came up): the open, joinable ones closing soonest first, then the closed ones newest first
      const now = Date.now(), closeOf = (r) => Number(r.contract.entryCloseMs);
      const open = rows.filter((r) => !ROUNDS_READ.has(r.id) && closeOf(r) >= now && r.joinable !== false).sort((a, b) => closeOf(a) - closeOf(b));
      const shut = rows.filter((r) => !ROUNDS_READ.has(r.id) && closeOf(r) < now).sort((a, b) => closeOf(b) - closeOf(a));
      const newest = [...open, ...shut].slice(0, 12);
      await inBatches(newest, 4, async (r) => {
        if (Number(r.contract.entryCloseMs) < Date.now() - 60000) ROUNDS_READ.add(r.id);
        const round = Object.assign({}, r.contract, { id: ARENACLIENT.fromHex(r.id) });
        const keys = new Map();
        for (let i = 0; i < ORDER_KEYS; i++) { try { keys.set(ARENACLIENT.toHex(ARENACLIENT.playerFor(round, { seed, curve: window.ARENA_CURVE, order: i }).pubkey), i); } catch { /* no key */ } }
        const nodes = r.nodes || (window.ARENA_ROW_NODES ? window.ARENA_ROW_NODES(r.id) : []);
        // THIS WALLET'S ORDERS BY ITS OWN KEYS, NOT EVERY ENTRY OF THE ROUND: a seat that holds the round's book (only its signer
        // seats do: three asked, the first that shows positions), then that seat asked which entries the locks of this wallet's
        // 8 order keys stake (GET /stake-lock, page-lock.js findLock); only those entries are read
        // A SEAT THAT HOLDS THIS WALLET'S LOCKS (kanban #592, measured live 2026-10-23 20:44Z: no seat showed a book with anything in it - new
        // orders wait in `pending` until a batch - while 7 of the round's 35 nodes held the order's lock): its first order key's lock asked of
        // every node, three at a time, until one names it
        let seat = null;
        const firstKey = ARENACLIENT.fromHex([...keys.keys()][0]);
        for (let j = 0; j < nodes.length && !seat; j += 3) {
          const got = await Promise.all(nodes.slice(j, j + 3).map((n) => ARENACLIENT.findLock({ roundId: round.id, playerPubkey: firstKey, nodes: [n] })
            .then((l) => (l && l.length ? n : null)).catch(() => null)));
          seat = got.find(Boolean) || null;
        }
        if (!seat) return;
        const ids = new Set();
        for (const pk of keys.keys()) {
          try {
            const locks = await ARENACLIENT.findLock({ roundId: round.id, playerPubkey: ARENACLIENT.fromHex(pk), nodes: [seat] });
            for (const l of locks) if (l.entryId && !known.has(l.entryId) && !ENTRIES_SEEN.has(r.id + l.entryId)) ids.add(l.entryId);
          } catch { /* the next key */ }
        }
        if (!ids.size) return;
        const entries = [];
        await Promise.all([...ids].map(async (id, k) => {
          for (let j = 0; j < nodes.length; j++) {
            const n = nodes[(k + j) % nodes.length];
            try { const res = await fetch(String(n).replace(/\/+$/, '') + '/entry?id=' + id, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
              if (res.ok) { entries.push({ idHex: id, bytes: new Uint8Array(await res.arrayBuffer()) }); break; } } catch { /* the next seat */ }
          }
          ENTRIES_SEEN.add(r.id + id);
        }));
        // ONE ORDER KEY IS ONE ORDER (kanban #4387): an order key this tab holds an order of in this round restores nothing, and of the
        // entries one seat names under one key only the first is taken
        const held = new Set(readPicks().filter((x) => x.roundIdHex === r.id && x.order).map((x) => Number(x.order.index)));
        const mine = ARENACLIENT.myOrdersFromEntries({ entries, keys }).filter((m) => !held.has(Number(m.orderIndex)) && held.add(Number(m.orderIndex)));
        for (const m of mine) {
          // one order after the other (kanban #3080): at most 4 reads of a round at once, as the rounds themselves
          const cancelled = await cancelledAtSeats(String(m.entryIdHex).toLowerCase(), nodes, seat).catch(() => false);
          rememberPick(Object.assign(ARENACLIENT.pickRecord({ roundIdHex: r.id, entryIdHex: m.entryIdHex, pick: m.pick, round, nodes, confirmed: false }),
            { stakeMsat: m.stakeMsat, order: { limitPrice: m.limitPrice, orderExpiryMs: m.orderExpiryMs, sessionKeyPkcs8: null, placedMs: Date.now(), index: m.orderIndex, restored: true,
              ...(cancelled ? { cancelled: true } : {}) } }));
          window.ARENA_RESTORED_ORDERS.push({ round: r.id, entry: m.entryIdHex, pick: m.pick, index: m.orderIndex });
          try { const k = 'arena.order.next.' + r.id; if ((Number(window.sessionStorage.getItem(k)) || 0) <= m.orderIndex) window.sessionStorage.setItem(k, String(m.orderIndex + 1)); } catch { /* this tab's only */ }
        }
        if (mine.length) { console.log('[arena] restored ' + mine.length + ' order(s) of round ' + r.id.slice(0, 16) + ' from its seats'); readMarketOutcomes().catch(() => {}); }
      });
    }
    // EVERY ORDER NAMED UNDER THE PLAYER (2026-10-17: "The leaderboard is still empty" - measured: each order of a
    // market joins under its own round key and was named under nobody, so the season listed every order as a stranger and the
    // player under none): each order of this wallet - placed here or read back from the seats - gets the signed name record of its
    // own key (nameRecordFor with its order number) at its round's seats, once a seat keeps it
    async function nameOrders() {
      if (!window.ARENA_CURVE || !ARENACLIENT.nameRecordFor || !ARENACLIENT.postName) return;
      try { if (!window.sessionStorage.getItem('arena.player.seed')) return; } catch { return; }
      for (const p of readPicks().filter((x) => x.order && !x.named && x.entryIdHex)) {
        try {
          const signed = ARENACLIENT.nameRecordFor({ id: ARENACLIENT.fromHex(p.roundIdHex) }, { storage: window.sessionStorage,
            random: (n) => crypto.getRandomValues(new Uint8Array(n)), curve: window.ARENA_CURVE, order: Number(p.order.index) || 0 });
          const said = await ARENACLIENT.postName(signed, p.nodes || [], { fetcher: (u, o) => fetch(u, Object.assign({}, o, { signal: AbortSignal.timeout(8000) })) });
          if (said.some((x) => x.status === 201 || x.status === 200)) rememberPick(Object.assign({}, p, { named: true }));
        } catch (e) { console.warn('[arena] naming an order: ' + e.message); }
      }
    }
    setInterval(() => { nameOrders().catch(() => {}); }, 30000);
    // ONE PASS AT A TIME (measured: a slow pass and the next one read the same rounds side by side)
    let restoring = null;
    const restoreOnce = () => { if (!restoring) restoring = restoreOrdersFromSeats().catch((e) => console.warn('[arena] orders from the seats: ' + e.message)).finally(() => { restoring = null; }); };
    setTimeout(restoreOnce, 4000);
    setInterval(restoreOnce, 60000);   // once a minute (kanban #594: every 15 s, with every round's book from every seat, it was most of the page's requests)
    // the lobby's market lines (Unity draws them under the round rows, as the collect lines)
    let QUIET_ORDERS = new Set();
    function marketViewLines(onlyThisGame = false) {
      if (!ARENACLIENT.marketLines) return [];
      // THE GAME SHOWN ONLY, in a lobby (2026-10-17: "Btc orders showing up in tick tock"): Tick Tock's lobby listed
      // Up/Down's orders - every market pick of the tab, whatever game is open
      const ids = onlyThisGame ? new Set((window.ARENA_GAME_IDS || [window.ARENA_GAME_ID]).filter(Boolean).map((x) => String(x).toLowerCase())) : null;
      // AN OLD ORDER READ BACK FROM THE SEATS WAITS FOR ITS RESULT OUT OF SIGHT (2026-10-17 23:42 local, phone, UI 211:
      // "I am seeing other users orders, I don't have any open orders. They disappear after a few secs" - measured: they were this
      // wallet's own closed orders of 20:15 and 19:15, read back from the seats in seconds since UI 211 and listed under My orders as
      // "waiting for the result" until the page had asked for their outcome, then moved to History): a restored order whose window
      // closed more than 10 minutes ago is not listed as "waiting" (or as not yet in the table) while its result is being read - for
      // at most a minute after it was read back, so an order whose result cannot be read still shows
      const picks = readPicks().filter((p) => !ids || ids.has(String(p.gameId || '').toLowerCase()))
        .map((p) => Object.assign({}, p, { market: marketOfPick(p) },
          // kanban #3009: whether a closed order's stake is credited yet (a refund row is in transit until it is) - the row says "refund in transit" until it is
          window.ARENA_STAKE_CREDITED && Number(p.entryCloseMs) < Date.now() ? { stakeBack: window.ARENA_STAKE_CREDITED(p.roundIdHex, Number(p.order && p.order.index) || 0) } : {}))
        .filter((p) => p.market);
      // AND AN ORDER WHOSE WINDOW CLOSED BEFORE THIS PAGE LOADED, until its outcome was asked once (quietOrders, 2026-10-20)
      try {
        const all = ARENACLIENT.marketLines({ picks, outcomes: MARKET_OUTCOMES, nowMs: Date.now() });
        const held = ARENACLIENT.quietOrders({ picks, lines: all, read: OUTCOMES_READ, loadedMs: PAGE_LOADED_MS, nowMs: Date.now() });
        QUIET_ORDERS = held;        // the client's order list (market.orders) leaves them out too
        return all.filter((l) => !held.has(l.entry));
      } catch (e) { return [{ kind: 'market', text: 'markets: ' + e.message }]; }
    }
    window.ARENA_MARKET_LINES = marketViewLines;
    // THE SHEET (decision B, plan 777): one button per outcome, the stake, the 5% fee and the 0-5% donation; Cancel ends the
    // join and makes nothing. An unpinned market's manifest is read from the round's seats (GET /game-manifest), shown with
    // its developer key and manifest id, and staked on only after the second confirmation.
    async function openPickSheet(contract, id, nodes, onPick) {
      let market = ARENACLIENT.marketForRound(contract);
      let manifestHex = null;
      if (!market) {
        for (const n of nodes || []) {
          try {
            const r = await fetch(String(n).replace(/\/+$/, '') + '/game-manifest?round=' + id, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
            if (!r.ok) continue;
            const bytes = new Uint8Array(await r.arrayBuffer());
            market = ARENACLIENT.marketForRound(contract, { manifestBytes: bytes });
            if (market) { manifestHex = ARENACLIENT.toHex(bytes); break; }
          } catch { /* the next seat */ }
        }
      }
      if (!market) throw new Error('that round is not a market this page can read');
      const sheet = ARENACLIENT.pickSheet({ market, contract });
      const el = document.getElementById('arena-pick');
      const box = el.querySelector('.sheet');
      // THE REACT SHEET (kanban #564, the owner 2026-10-21: "no fall backs"): window.ArenaMarket from arena-react.js, which the Arena page
      // loads as a classic script before this one - the pick, the second confirmation for an unlisted market (a box to tick before any
      // outcome) and Cancel; this page draws no sheet of its own
      const shut = () => { el.classList.remove('show'); if (box._react) { box._react.unmount(); box._react = null; } box.textContent = ''; };
      window.ArenaMarket.openSheet(box, { sheet, free: !ARENACLIENT.roundPays(contract),
        onPick: (index, confirmed) => {
          if (sheet.confirm && !confirmed) return;
          shut();
          window.ARENA_PICK_CHOSEN = { round: id, pick: index, label: sheet.outcomes[index].label, gameId: market.gameId, confirmed: !!market.needsConfirm, manifestHex };
          onPick(index);
        },
        onCancel: () => { shut(); window.ARENA_PICK_CHOSEN = null; console.log('[arena] pick sheet ' + id.slice(0, 16) + ': cancelled, nothing made'); } });
      el.classList.add('show');
      window.ARENA_PICK_SHEET = { round: id, market: market.name, outcomes: sheet.outcomes.map((x) => x.label), lines: sheet.lines, confirm: sheet.confirm };
      console.log('[arena] pick sheet ' + id.slice(0, 16) + ': ' + market.name + ' - ' + sheet.outcomes.map((x) => x.label).join(' / '));
    }

