import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';

test('payout settings, completed-offer isolation, pagination, and migration persistence', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bein-completions-test-'));
  const saved = { DB_PATH: process.env.DB_PATH, ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD };
  process.env.DB_PATH = path.join(directory, 'test.db');
  process.env.ADMIN_EMAIL = 'admin@test.local';
  process.env.ADMIN_PASSWORD = 'TestOnly#12345';
  let db;
  try {
    db = await openDb();
    const admin = db.prepare("SELECT * FROM users WHERE role = 'admin'").get();
    const otherId = Number(db.prepare('INSERT INTO users (email,password_hash,name,referral_code) VALUES (?,?,?,?)')
      .run('other@test.local', 'unused', 'Other member', 'OTHERTEST').lastInsertRowid);
    const other = db.prepare('SELECT * FROM users WHERE id = ?').get(otherId);
    const offer = db.prepare('SELECT * FROM offers LIMIT 1').get();
    const completion = db.prepare('INSERT INTO completions (user_id,offer_id,status,reward_cents) VALUES (?,?,?,?)');
    completion.run(admin.id, offer.id, 'approved', 12);
    completion.run(admin.id, offer.id, 'pending', 70);
    completion.run(admin.id, offer.id, 'rejected', 90);
    completion.run(otherId, offer.id, 'approved', 999);
    db.prepare('INSERT INTO offerwall_providers (slug,name,callback_token) VALUES (?,?,?)').run('fixture', 'Fixture partner', 'test-only');
    const provider = db.prepare('SELECT id FROM offerwall_providers LIMIT 1').get();
    const conversion = db.prepare('INSERT INTO offerwall_conversions (provider_id,user_id,transaction_id,provider_reward,reward_cents,status,offer_name) VALUES (?,?,?,?,?,?,?)');
    conversion.run(provider.id, admin.id, 'credited', 34, 34, 'credited', 'Wall offer');
    conversion.run(provider.id, admin.id, 'reversed', 80, 80, 'reversed', 'Reversed offer');
    conversion.run(provider.id, otherId, 'other', 100, 100, 'credited', 'Private offer');
    let api = createApi(db);
    const call = (method, pathname, user, body) => {
      const url = new URL(pathname, 'http://localhost');
      const route = api.routes.find((route) => route.method === method && route.parts.join('/') === url.pathname.slice(1));
      assert.ok(route, `Missing route ${pathname}`);
      return route.handler({ user, body, url, origin: url.origin });
    };
    assert.throws(() => call('GET', '/api/completed-offers', null), { status: 401 });
    const result = call('GET', '/api/completed-offers?limit=1', admin).body;
    assert.equal(result.total, 2);
    assert.equal(result.earnedCents, 46);
    assert.equal(result.offers.length, 1);
    assert.equal(result.hasMore, true);
    const next = call('GET', '/api/completed-offers?limit=1&offset=1', admin).body;
    assert.equal(next.hasMore, false);
    assert.notEqual(next.offers[0].source, result.offers[0].source);
    assert.equal(call('GET', '/api/completed-offers?limit=invalid&offset=-1', admin).body.offers.length, 2);
    assert.equal(call('GET', '/api/completed-offers', other).body.earnedCents, 1099);
    assert.equal(call('GET', '/api/summary', admin).body.stats.completedOffers, 2);
    assert.throws(() => call('PATCH', '/api/admin/payout-settings', other, { minWithdrawalCents: 10 }), { status: 403 });
    for (const invalid of [0, -1, 10.5, '10', null, 100000001]) {
      assert.throws(() => call('PATCH', '/api/admin/payout-settings', admin, { minWithdrawalCents: invalid }), { status: 400 });
    }
    call('PATCH', '/api/admin/payout-settings', admin, { minWithdrawalCents: 15 });
    assert.equal(call('GET', '/api/withdrawal-methods', admin).body.methods[0].minCents, 15);
    db.prepare('UPDATE balances SET available_cents = 20 WHERE user_id = ?').run(admin.id);
    assert.throws(() => call('POST', '/api/withdrawals', admin, { method: 'paypal', account: 'test@example.com', amountCents: 10 }), { code: 'below_minimum' });
    call('PATCH', '/api/admin/payout-settings', admin, { minWithdrawalCents: 10, applyToAllMethods: true });
    assert.ok(call('GET', '/api/withdrawal-methods', admin).body.methods.every((method) => method.minCents === 10));
    assert.throws(() => call('POST', '/api/withdrawals', admin, { method: 'paypal', account: 'test@example.com', amountCents: 9 }), { code: 'below_minimum' });
    assert.equal(call('POST', '/api/withdrawals', admin, { method: 'paypal', account: 'test@example.com', amountCents: 10 }).body.withdrawal.amountCents, 10);
    assert.equal(db.prepare('SELECT available_cents FROM balances WHERE user_id = ?').get(admin.id).available_cents, 10);
    db.prepare("DELETE FROM settings WHERE key = 'payout_minimum_10c_v1'").run();
    db.prepare("UPDATE settings SET value = '500' WHERE key = 'min_withdrawal_cents'").run();
    db.prepare('UPDATE withdrawal_methods SET min_cents = 500').run();
    db.close(); db = await openDb(); api = createApi(db);
    assert.equal(call('GET', '/api/admin/payout-settings', admin).body.minWithdrawalCents, 10);
    assert.ok(call('GET', '/api/withdrawal-methods', admin).body.methods.every((method) => method.minCents === 10));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM withdrawals').get().n, 1);
    call('PATCH', '/api/admin/payout-settings', admin, { minWithdrawalCents: 25, applyToAllMethods: true });
    db.close(); db = await openDb(); api = createApi(db);
    assert.equal(call('GET', '/api/admin/payout-settings', admin).body.minWithdrawalCents, 25);
  } finally {
    db?.close();
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
