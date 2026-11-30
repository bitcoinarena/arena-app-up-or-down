// SPDX-License-Identifier: LicenseRef-Bitcoin-Arena-1.0
// Copyright (c) 2026 The Bitcoin Arena authors. See LICENSE.
// VERSION 27 (bitcoin-arena kanban #4044): version 26 in every term under a new game id - only the version and the parent differ; the
// signed manifest stands on version 26 and the app hosts it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MANIFEST_V26, GAME_ID_V26, GAME as V26 } from '../plugin/btc-updown-v26.js';
import { MANIFEST_V27, GAME_ID_V27, GAME } from '../plugin/btc-updown-v27.js';
import { manifestV27Body } from '../tools/sign-manifest-v27.mjs';
import { encodeManifestBody, manifestStands } from 'arena-sdk/manifest';
import { verifyEd25519 } from 'arena-sdk/ed25519';
import { toHex } from 'arena-sdk/hash';

test('#4044 version 27 is version 26 in every term but version and parent, signed by the same key, and stands on it', () => {
  const { version: a, parentManifestId: pa, signature: sa, ...rest27 } = MANIFEST_V27;
  const { version: b, parentManifestId: pb, signature: sb, ...rest26 } = MANIFEST_V26;
  void sa; void sb; void pb;
  assert.equal(a, 27); assert.equal(b, 26);
  assert.equal(toHex(pa), toHex(GAME_ID_V26));
  assert.deepEqual(rest27, rest26, 'every other term is version 26\'s');
  assert.notEqual(toHex(GAME_ID_V27), toHex(GAME_ID_V26));
  assert.equal(toHex(encodeManifestBody(MANIFEST_V27)), toHex(encodeManifestBody(manifestV27Body())), 'the signed bytes are the tool\'s body');
  const stands = manifestStands(MANIFEST_V27, { verify: verifyEd25519, parentOf: (id) => (toHex(id) === toHex(GAME_ID_V26) ? MANIFEST_V26 : null) });
  assert.ok(stands.ok, stands.why);
});

test('#4044 its registration is version 26\'s under the new id, and app.json hosts it', () => {
  const { manifest: m27, gameId: g27, ...r27 } = GAME;
  const { manifest: m26, gameId: g26, ...r26 } = V26;
  void m27; void m26; void g26;
  assert.deepEqual(r27, r26);
  assert.equal(toHex(g27), toHex(GAME_ID_V27));
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.ok(app.registrations.includes('plugin/btc-updown-v27.js'));
});
