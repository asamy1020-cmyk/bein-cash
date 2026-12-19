import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db.js';
import { createApi } from '../src/api.js';
import { createIpSecurity, clientIp } from '../src/ip-security.js';
import { hashPassword } from '../src/lib.js';

async function fixture(options = {}) {
  const previous = { DB_PATH: process.env.DB_PATH, ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD };
  process.env.DB_PATH = ':memory:';
  process.env.ADMIN_EMAIL = 'admin@test.local';
  process.env.ADMIN_PASSWORD = 'AdminTest#12345';
  let db;
  try { db = await openDb(); }
  finally { for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : process.env[key] = value; }
  const api = createApi(db, { ipSecurity: { apiKey: () => '', ...options } });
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
    createIpSecurity(db).record(alice.id, '8.8.8.8', { score: 15, vpn: false, proxy: false, tor: false, country: 'US', isp: 'Test', checkedAt: new Date().toISOString() }, true);
    assert.throws(() => call('GET', `/api/admin/users/${alice.id}/details`, bob), { status: 403 });
    const detail = call('GET', `/api/admin/users/${alice.id}/details`).body;
    assert.equal(detail.total, 52); assert.equal(detail.offers.length, 50); assert.equal(detail.hasMore, true);
    assert.equal(detail.security.registration_ip, '8.8.8.8'); assert.equal(detail.ips[0].risk_score, 15);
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

test('IPQS threshold is strictly greater than 20; VPN blocks registration and login; outages never invent risk or suspend', async () => {
  let score = 20, vpn = false, broken = false, requests = 0;
  const { db, api, member, call } = await fixture({ apiKey: () => 'test-key-never-real', fetchImpl: async (url) => {
    requests++;
    assert.equal(new URL(url).hostname, 'ipqualityscore.com');
    if (broken) throw new Error('secret provider URL must not be leaked');
    return { ok: true, json: async () => ({ success: true, fraud_score: score, vpn, proxy: false, tor: false, country_code: 'US', ISP: 'Test' }) };
  } });
  try {
    const register = (name, ip) => call('POST', '/api/auth/register', null, { name, email: `${name}@test.local`, password: 'UITest#12345' }, ip);
    assert.equal((await register('Safe', '8.8.8.8')).status, 201);
    score = 21;
    await assert.rejects(register('Risky', '1.1.1.1'), { status: 403, code: 'high_ip_risk' });
    const risky = db.prepare("SELECT * FROM users WHERE name='Risky'").get();
    assert.equal(risky.status, 'suspended');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(risky.id).n, 0);
    assert.equal(db.prepare('SELECT risk_score FROM user_ips WHERE user_id=?').get(risky.id).risk_score, 21);
    score = 0; vpn = true;
    await assert.rejects(register('VPN', '9.9.9.9'), { code: 'vpn_detected' });
    vpn = false; broken = true;
    await assert.rejects(register('Outage', '4.2.2.2'), { status: 503, code: 'ip_check_unavailable', message: 'IP security verification is unavailable. Please try again later.' });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE name='Outage'").get().n, 0);
    const existing = member('Existing');
    await assert.rejects(api.enforceMember({ user: existing, ip: '4.2.2.3' }), { status: 503 });
    assert.equal(db.prepare('SELECT status FROM users WHERE id=?').get(existing.id).status, 'active');
    broken = false;
    const hash = await hashPassword('UITest#12345');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, existing.id);
    await call('POST', '/api/auth/login', null, { email: existing.email, password: 'UITest#12345' }, '4.2.2.4');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(existing.id).n, 1);
    score = 99;
    await assert.rejects(api.enforceMember({ user: existing, ip: '4.2.2.5' }), { code: 'high_ip_risk' });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(existing.id).n, 0);
    await assert.rejects(call('POST', '/api/auth/login', null, { email: existing.email, password: 'UITest#12345' }), { code: 'high_ip_risk' });
    call('POST', `/api/admin/users/${existing.id}/status`, undefined, { status: 'active' });
    assert.equal(db.prepare('SELECT block_reason FROM user_security WHERE user_id=?').get(existing.id).block_reason, null);
    await api.enforceMember({ user: db.prepare("SELECT * FROM users WHERE role='admin'").get(), ip: '4.2.2.6' });
    assert.ok(requests > 0);
  } finally { db.close(); }
});

test('unconfigured IPQS stays inactive; cached checks deduplicate requests and trusted IP selection ignores spoofed headers', async () => {
  const { db, member, call } = await fixture();
  try {
    assert.equal(call('GET', '/api/admin/ip-security').body.enabled, false);
    assert.throws(() => call('PATCH', '/api/admin/ip-security', undefined, { enabled: true, blockVpn: true, threshold: 20 }), { code: 'ipqs_key_missing' });
    let count = 0;
    const protection = createIpSecurity(db, { apiKey: () => 'fixture-key', fetchImpl: async () => { count++; return { ok: true, json: async () => ({ success: true, fraud_score: 20, vpn: false, proxy: false, tor: false }) }; } });
    const results = await Promise.all([protection.assess('8.8.4.4'), protection.assess('8.8.4.4')]);
    await protection.assess('8.8.4.4');
    assert.equal(count, 1); assert.equal(results[0].reason, null);
    const user = member('Test'); protection.apply(user, '8.8.4.4', results[0]);
    assert.equal(db.prepare('SELECT status FROM users WHERE id=?').get(user.id).status, 'active');
    const req = { headers: { 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' }, socket: { remoteAddress: '::ffff:127.0.0.1' } };
    assert.equal(clientIp(req, false), '127.0.0.1'); assert.equal(clientIp(req, true), '1.1.1.1');
    req.headers['x-real-ip'] = '1.1.1.1, 9.9.9.9'; assert.equal(clientIp(req, true), 'unknown');
  } finally { db.close(); }
});
