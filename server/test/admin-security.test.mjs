import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb, removeRetiredIpChecks } from '../src/db.js';
import { createApi } from '../src/api.js';
import { recordUserIp, clientIp } from '../src/user-ips.js';

async function fixture() {
  const previous = { DB_PATH: process.env.DB_PATH, ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD };
  process.env.DB_PATH = ':memory:';
  process.env.ADMIN_EMAIL = 'admin@test.local';
  process.env.ADMIN_PASSWORD = 'AdminTest#12345';
  let db;
  try { db = await openDb(); }
  finally { for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : process.env[key] = value; }
  const api = createApi(db);
  const admin = db.prepare("SELECT * FROM users WHERE role='admin'").get();
  const member = (label) => {
    const id = Number(db.prepare('INSERT INTO users (email,password_hash,name,referral_code) VALUES (?,?,?,?)')
      .run(`${label}@test.local`, 'unused', label, label).lastInsertRowid);
    db.prepare('INSERT INTO balances (user_id) VALUES (?)').run(id);
    return db.prepare('SELECT * FROM users WHERE id=?').get(id);
  };
  const call = (method, pathname, user = admin, body, ip = '8.8.8.8') => {
    const url = new URL(pathname, 'http://localhost');
    const actual = url.pathname.split('/').filter(Boolean);
    const route = api.routes.find((r) => r.method === method && r.parts.length === actual.length
      && r.parts.every((part, i) => part.startsWith(':') || part === actual[i]));
    assert.ok(route, pathname);
    const params = Object.fromEntries(route.parts.flatMap((part, i) => part.startsWith(':') ? [[part.slice(1), actual[i]]] : []));
    return route.handler({ user, body, url, ip, origin: url.origin, req: { headers: {} }, cookies: {}, setCookie() {} }, params);
  };
  return { db, api, admin, member, call };
}

test('grouped payouts require administrator review, exact destinations, atomic balances and replay protection', async () => {
  const { db, member, call } = await fixture();
  try {
    const alice = member('Alice'); const bob = member('Bob');
    const insert = (user, method, account, amount, status = 'pending') => {
      const id = Number(db.prepare('INSERT INTO withdrawals (user_id,method,account,amount_cents,status) VALUES (?,?,?,?,?)')
        .run(user.id, method, account, amount, status).lastInsertRowid);
      if (['pending', 'approved'].includes(status)) db.prepare('UPDATE balances SET pending_cents=pending_cents+? WHERE user_id=?').run(amount, user.id);
      return id;
    };
    const a = insert(alice, 'paypal', 'shared@example.com', 12);
    const b = insert(bob, 'paypal', 'shared@example.com', 24, 'approved');
    insert(alice, 'paypal', 'shared@example.com', 33, 'paid');
    const otherMethod = insert(bob, 'wise', 'shared@example.com', 50);
    const caseSensitive = insert(bob, 'paypal', 'Shared@example.com', 60);
    insert(bob, 'paypal', 'shared@example.com.evil', 70);
    insert(bob, 'paypal', 'percent%value', 80);
    assert.throws(() => call('GET', '/api/admin/payout-accounts', null), { status: 401 });
    assert.throws(() => call('GET', '/api/admin/payout-accounts', alice), { status: 403 });
    const groups = call('GET', '/api/admin/payout-accounts?q=shared%40example.com').body.accounts;
    const group = groups.find((g) => g.method === 'paypal' && g.account === 'shared@example.com');
    assert.equal(group.requestCount, 3); assert.equal(group.memberCount, 2); assert.equal(group.unpaidCents, 36);
    assert.equal(call('GET', '/api/admin/payout-accounts?q=%25').body.accounts.length, 1);
    const detailPath = '/api/admin/payout-account?method=paypal&account=shared%40example.com';
    const detail = call('GET', detailPath).body;
    assert.deepEqual(detail.eligible.ids, [a, b]); assert.equal(detail.total, 3);
    const body = { ids: [a, b], method: 'paypal', account: 'shared@example.com', totalCents: 36, transferReference: 'transfer-001', confirmed: true };
    const paid = (overrides, user) => call('POST', '/api/admin/payout-batches/paid', user, { ...body, ...overrides });
    assert.throws(() => paid({}, alice), { status: 403 });
    assert.throws(() => paid({ confirmed: false }), { status: 400 });
    assert.throws(() => paid({ ids: [a, a] }), { status: 400 });
    assert.throws(() => paid({ totalCents: 35 }), { code: 'payouts_changed' });
    assert.throws(() => paid({ ids: [a, otherMethod], totalCents: 62 }), { code: 'payouts_changed' });
    assert.throws(() => paid({ ids: [a, caseSensitive], totalCents: 72 }), { code: 'payouts_changed' });
    assert.throws(() => paid({ transferReference: '' }), { status: 400 });
    db.prepare('UPDATE balances SET pending_cents=0 WHERE user_id=?').run(alice.id);
    assert.throws(() => paid({}), { code: 'balance_mismatch' });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payout_batches').get().n, 0);
    assert.equal(db.prepare('SELECT status FROM withdrawals WHERE id=?').get(a).status, 'pending');
    db.prepare('UPDATE balances SET pending_cents=12 WHERE user_id=?').run(alice.id);
    const beforeBob = db.prepare('SELECT pending_cents FROM balances WHERE user_id=?').get(bob.id).pending_cents;
    assert.equal(paid({}).body.count, 2);
    assert.equal(db.prepare('SELECT pending_cents FROM balances WHERE user_id=?').get(alice.id).pending_cents, 0);
    assert.equal(db.prepare('SELECT pending_cents FROM balances WHERE user_id=?').get(bob.id).pending_cents, beforeBob - 24);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payout_batch_items').get().n, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE type='withdrawal_paid'").get().n, 2);
    assert.throws(() => paid({}), { code: 'payouts_changed' });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payout_batches').get().n, 1);
    assert.equal(call('GET', detailPath).body.eligible.count, 0);
    assert.equal(db.prepare('SELECT status FROM withdrawals WHERE id=?').get(otherMethod).status, 'pending');
  } finally { db.close(); }
});

test('member details stay private, include both offer sources and paginate; social URLs are validated and persisted', async () => {
  const { db, member, call } = await fixture();
  try {
    const alice = member('Alice'); const bob = member('Bob');
    const offer = db.prepare('SELECT id FROM offers LIMIT 1').get();
    const insert = db.prepare('INSERT INTO completions (user_id,offer_id,status,reward_cents) VALUES (?,?,?,?)');
    for (let n = 0; n < 51; n++) insert.run(alice.id, offer.id, n % 2 ? 'pending' : 'approved', 12);
    insert.run(bob.id, offer.id, 'rejected', 99);
    const provider = Number(db.prepare('INSERT INTO offerwall_providers (slug,name,callback_token) VALUES (?,?,?)').run('test', 'Partner', 'fixture').lastInsertRowid);
    db.prepare('INSERT INTO offerwall_conversions (provider_id,user_id,transaction_id,provider_reward,reward_cents,offer_name) VALUES (?,?,?,?,?,?)')
      .run(provider, alice.id, 'one', 8, 8, 'Partner offer');
    recordUserIp(db, alice.id, '8.8.8.8', true);
    assert.throws(() => call('GET', `/api/admin/users/${alice.id}/details`, bob), { status: 403 });
    const detail = call('GET', `/api/admin/users/${alice.id}/details`).body;
    assert.equal(detail.total, 52); assert.equal(detail.offers.length, 50); assert.equal(detail.hasMore, true);
    assert.equal(detail.registrationIp, '8.8.8.8'); assert.equal(detail.ips[0].ip, '8.8.8.8');
    assert.ok(!('password_hash' in detail.user));
    const next = call('GET', `/api/admin/users/${alice.id}/details?offset=50`).body;
    assert.equal(next.offers.length, 2); assert.equal(next.hasMore, false);
    assert.equal(call('GET', `/api/admin/users/${bob.id}/details`).body.total, 1);
    const links = Object.fromEntries(['facebook', 'telegram', 'youtube', 'whatsapp'].map((key) => [key, { url: '', enabled: false }]));
    const save = (value) => call('PATCH', '/api/admin/social-links', undefined, { links: value });
    assert.throws(() => save({ ...links, facebook: { url: 'javascript:alert(1)', enabled: true } }), { status: 400 });
    assert.throws(() => save({ ...links, facebook: { url: 'https://facebook.com.evil.test', enabled: true } }), { status: 400 });
    assert.throws(() => save({ ...links, facebook: { url: 'https://evil@facebook.com/x', enabled: true } }), { status: 400 });
    save({ ...links, facebook: { url: 'https://www.facebook.com/test', enabled: true }, telegram: { url: 'https://t.me/test', enabled: false } });
    const publicLinks = call('GET', '/api/social-links', null).body.links;
    assert.equal(publicLinks.length, 1); assert.equal(publicLinks[0].key, 'facebook');
    assert.equal(call('GET', '/api/admin/social-links').body.links.length, 4);
  } finally { db.close(); }
});

test('registration and login record IP history without external lookups', async () => {
  const { db, api, call } = await fixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Account access must not depend on an external IP service'); };
  try {
    const credentials = { name: 'Member', email: 'member@test.local', password: 'UITest#12345' };
    const registration = await call('POST', '/api/auth/register', null, credentials, '8.8.8.8');
    assert.equal(registration.status, 201);
    const id = registration.body.user.id;
    assert.equal(registration.body.user.status, 'active');
    assert.equal(db.prepare('SELECT registration_ip FROM user_security WHERE user_id=?').get(id).registration_ip, '8.8.8.8');
    await call('POST', '/api/auth/login', null, credentials, '1.1.1.1');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM user_ips WHERE user_id=?').get(id).n, 2);
    assert.ok(!api.routes.some((route) => route.parts.join('/').includes('ip-security')));
    call('POST', `/api/admin/users/${id}/status`, undefined, { status: 'suspended' });
    await assert.rejects(call('POST', '/api/auth/login', null, credentials), { code: 'suspended' });
  } finally { globalThis.fetch = originalFetch; db.close(); }
});

test('retired IP check data is removed without losing addresses, payouts, or manual suspensions', async () => {
  const { db, member } = await fixture();
  try {
    const auto = member('Automatic'); const manual = member('Manual');
    recordUserIp(db, auto.id, '8.8.4.4', true);
    db.exec('ALTER TABLE user_ips ADD COLUMN risk_score INTEGER; ALTER TABLE user_ips ADD COLUMN vpn INTEGER; ALTER TABLE user_security ADD COLUMN block_reason TEXT; ALTER TABLE user_security ADD COLUMN blocked_at TEXT;');
    db.prepare('UPDATE user_security SET block_reason=?,blocked_at=? WHERE user_id=?').run('high_ip_risk', '2026-01-01T00:00:00Z', auto.id);
    db.prepare("UPDATE users SET status='suspended' WHERE id IN (?,?)").run(auto.id, manual.id);
    db.prepare('INSERT INTO settings (key,value) VALUES (?,?)').run('ipqs_enabled', 'true');
    db.prepare('INSERT INTO withdrawals (user_id,method,account,amount_cents) VALUES (?,?,?,?)').run(auto.id, 'paypal', 'test@example.com', 10);
    removeRetiredIpChecks(db); removeRetiredIpChecks(db);
    assert.equal(db.prepare('SELECT status FROM users WHERE id=?').get(auto.id).status, 'active');
    assert.equal(db.prepare('SELECT status FROM users WHERE id=?').get(manual.id).status, 'suspended');
    assert.equal(db.prepare('SELECT registration_ip FROM user_security WHERE user_id=?').get(auto.id).registration_ip, '8.8.4.4');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM withdrawals').get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'ipqs_%'").get().n, 0);
    assert.deepEqual(db.prepare('PRAGMA table_info(user_ips)').all().map((row) => row.name), ['user_id', 'ip', 'first_seen', 'last_seen']);
    const req = { headers: { 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' }, socket: { remoteAddress: '::ffff:127.0.0.1' } };
    assert.equal(clientIp(req, false), '127.0.0.1'); assert.equal(clientIp(req, true), '1.1.1.1');
    req.headers['x-real-ip'] = '1.1.1.1, 9.9.9.9'; assert.equal(clientIp(req, true), 'unknown');
  } finally { db.close(); }
});
