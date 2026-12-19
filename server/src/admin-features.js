import { assert, money, nowIso, safeJson } from './lib.js';

const SOCIAL_HOSTS = {
  facebook: ['facebook.com', 'www.facebook.com', 'fb.com'],
  telegram: ['t.me', 'telegram.me'],
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
  whatsapp: ['wa.me', 'whatsapp.com', 'www.whatsapp.com', 'chat.whatsapp.com', 'api.whatsapp.com'],
};

export function registerAdminFeatures(db, { route, requireAdmin, audit, security }) {
  const setting = (key, fallback) => db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value ?? fallback;
  const putSetting = (key, value) => db.prepare(`INSERT INTO settings (key,value) VALUES (?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key, String(value));
  const socialLinks = () => {
    const saved = safeJson(setting('social_links', '{}'), {});
    return Object.keys(SOCIAL_HOSTS).map((key) => ({ key, url: saved[key]?.url || '', enabled: saved[key]?.enabled === true }));
  };
  const pagination = (ctx, size = 50) => {
    const offset = Number(ctx.url.searchParams.get('offset') || 0);
    assert(Number.isSafeInteger(offset) && offset >= 0, 400, 'Invalid page');
    return { offset, size };
  };
  const payoutOut = (row) => ({ id: row.id, userId: row.user_id, user: row.name, email: row.email,
    method: row.method, account: row.account, amountCents: row.amount_cents, amount: money(row.amount_cents),
    status: row.status, date: row.created_at, note: row.note });

  route('GET', '/api/social-links', () => ({ body: { links: socialLinks().filter((item) => item.enabled && item.url) } }));
  route('GET', '/api/admin/social-links', (ctx) => {
    requireAdmin(ctx);
    return { body: { links: socialLinks() } };
  });
  route('PATCH', '/api/admin/social-links', (ctx) => {
    const admin = requireAdmin(ctx);
    const input = ctx.body?.links;
    assert(input && typeof input === 'object' && !Array.isArray(input), 400, 'Invalid social links');
    const saved = {};
    for (const [key, hosts] of Object.entries(SOCIAL_HOSTS)) {
      const value = input[key];
      assert(value && typeof value.enabled === 'boolean' && typeof value.url === 'string', 400, 'Invalid social links');
      const text = value.url.trim();
      assert(text.length <= 2048 && (!value.enabled || text), 400, 'Enter a valid social link');
      if (text) {
        let url;
        try { url = new URL(text); } catch { /* handled below */ }
        assert(url && url.protocol === 'https:' && !url.username && !url.password && !url.port && hosts.includes(url.hostname),
          400, 'Use an HTTPS link for the selected social network');
      }
      saved[key] = { url: text, enabled: value.enabled };
    }
    putSetting('social_links', JSON.stringify(saved));
    audit(admin.id, 'social_links.update', 'settings:social_links');
    return { body: { links: socialLinks() } };
  });

  route('GET', '/api/admin/ip-security', (ctx) => {
    requireAdmin(ctx);
    return { body: security.configuration() };
  });
  route('PATCH', '/api/admin/ip-security', (ctx) => {
    const admin = requireAdmin(ctx);
    const { enabled, blockVpn, threshold } = ctx.body || {};
    assert(typeof enabled === 'boolean' && typeof blockVpn === 'boolean'
      && Number.isInteger(threshold) && threshold >= 0 && threshold <= 100, 400, 'Enter valid IP security settings');
    assert(!enabled || security.configuration().configured, 409, 'Add IPQS_API_KEY in Railway before enabling IP checks', 'ipqs_key_missing');
    db.exec('BEGIN IMMEDIATE');
    try {
      putSetting('ipqs_enabled', enabled);
      putSetting('ipqs_block_vpn', blockVpn);
      putSetting('ipqs_risk_threshold', threshold);
      audit(admin.id, 'security.settings', 'settings:ipqs', { enabled, blockVpn, threshold });
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return { body: security.configuration() };
  });

  route('GET', '/api/admin/payout-accounts', (ctx) => {
    requireAdmin(ctx);
    const { offset, size } = pagination(ctx);
    const q = String(ctx.url.searchParams.get('q') || '').trim().slice(0, 200);
    const method = String(ctx.url.searchParams.get('method') || '').slice(0, 50);
    // Search literal substrings, not SQL wildcards. Group exact case-sensitive destinations per method.
    const where = 'WHERE (? = \'\' OR instr(lower(w.account), lower(?)) > 0) AND (? = \'\' OR w.method = ?)';
    const args = [q, q, method, method];
    const grouped = `FROM withdrawals w ${where} GROUP BY w.method, trim(w.account) COLLATE BINARY`;
    const total = db.prepare(`SELECT COUNT(*) AS n FROM (SELECT 1 ${grouped})`).get(...args).n;
    const rows = db.prepare(`SELECT w.method, trim(w.account) AS account, COUNT(*) AS requestCount,
      SUM(w.amount_cents) AS totalCents, SUM(CASE WHEN w.status IN ('pending','approved') THEN 1 ELSE 0 END) AS unpaidCount,
      SUM(CASE WHEN w.status IN ('pending','approved') THEN w.amount_cents ELSE 0 END) AS unpaidCents,
      COUNT(DISTINCT w.user_id) AS memberCount, MAX(w.id) AS latestId ${grouped} ORDER BY latestId DESC LIMIT ? OFFSET ?`)
      .all(...args, size, offset);
    return { body: { accounts: rows, total, offset, hasMore: offset + rows.length < total } };
  });

  route('GET', '/api/admin/payout-account', (ctx) => {
    requireAdmin(ctx);
    const { offset, size } = pagination(ctx, 100);
    const method = String(ctx.url.searchParams.get('method') || '');
    const account = String(ctx.url.searchParams.get('account') || '').trim();
    assert(method && account && account.length <= 200, 400, 'Choose a payout account');
    const rows = db.prepare(`SELECT w.*,u.name,u.email FROM withdrawals w JOIN users u ON u.id=w.user_id
      WHERE w.method=? AND trim(w.account)=? COLLATE BINARY ORDER BY w.id DESC LIMIT ? OFFSET ?`).all(method, account, size, offset);
    const total = db.prepare('SELECT COUNT(*) AS n FROM withdrawals WHERE method=? AND trim(account)=? COLLATE BINARY').get(method, account).n;
    const eligible = db.prepare(`SELECT id,amount_cents FROM withdrawals WHERE method=? AND trim(account)=? COLLATE BINARY
      AND status IN ('pending','approved') ORDER BY id LIMIT 1000`).all(method, account);
    const eligibleCount = db.prepare(`SELECT COUNT(*) AS n FROM withdrawals WHERE method=? AND trim(account)=? COLLATE BINARY
      AND status IN ('pending','approved')`).get(method, account).n;
    return { body: { method, account, withdrawals: rows.map(payoutOut), total, offset, hasMore: offset + rows.length < total,
      eligible: { ids: eligible.map((row) => row.id), totalCents: eligible.reduce((sum, row) => sum + row.amount_cents, 0),
        count: eligible.length, remainingCount: eligibleCount - eligible.length } } };
  });

  route('POST', '/api/admin/payout-batches/paid', (ctx) => {
    const admin = requireAdmin(ctx);
    const { ids, method, account, totalCents, transferReference, confirmed } = ctx.body || {};
    assert(confirmed === true, 400, 'Confirm that the combined transfer has been sent');
    assert(Array.isArray(ids) && ids.length > 0 && ids.length <= 1000 && ids.every((id) => Number.isSafeInteger(id) && id > 0)
      && new Set(ids).size === ids.length, 400, 'Choose valid payout requests');
    assert(typeof method === 'string' && typeof account === 'string' && account.trim(), 400, 'Choose a payout account');
    assert(typeof transferReference === 'string' && transferReference.trim().length >= 3 && transferReference.length <= 200,
      400, 'Enter the transfer reference');
    assert(Number.isSafeInteger(totalCents) && totalCents > 0, 400, 'Invalid payout total');
    const stamp = nowIso();
    db.exec('BEGIN IMMEDIATE');
    try {
      const rows = db.prepare(`SELECT * FROM withdrawals WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
      assert(rows.length === ids.length && rows.every((row) => row.method === method && row.account.trim() === account.trim()
        && ['pending', 'approved'].includes(row.status)), 409, 'Payout requests changed. Refresh and review the account again.', 'payouts_changed');
      assert(rows.reduce((sum, row) => sum + row.amount_cents, 0) === totalCents, 409, 'Payout requests changed. Refresh and review the account again.', 'payouts_changed');
      const perUser = new Map();
      for (const row of rows) perUser.set(row.user_id, (perUser.get(row.user_id) || 0) + row.amount_cents);
      for (const [userId, amount] of perUser) {
        const balance = db.prepare('SELECT pending_cents FROM balances WHERE user_id=?').get(userId);
        assert(balance && balance.pending_cents >= amount, 409, 'A reserved balance needs review. No payouts were changed.', 'balance_mismatch');
      }
      const batchId = Number(db.prepare(`INSERT INTO payout_batches (admin_id,method,account,total_cents,transfer_reference,created_at)
        VALUES (?,?,?,?,?,?)`).run(admin.id, method, account.trim(), totalCents, transferReference.trim(), stamp).lastInsertRowid);
      for (const row of rows) {
        db.prepare("UPDATE withdrawals SET status='paid',reviewed_at=?,reviewed_by=?,note=? WHERE id=?")
          .run(stamp, admin.id, `Batch #${batchId}; transfer: ${transferReference.trim()}`, row.id);
        db.prepare('INSERT INTO payout_batch_items (withdrawal_id,batch_id) VALUES (?,?)').run(row.id, batchId);
        db.prepare(`INSERT INTO transactions (user_id,type,amount_cents,status,description,ref_type,ref_id)
          VALUES (?,'withdrawal_paid',?,'completed',?,'withdrawal',?)`).run(row.user_id, -row.amount_cents, `Payout #${row.id} paid (batch #${batchId})`, row.id);
      }
      for (const [userId, amount] of perUser) db.prepare('UPDATE balances SET pending_cents=pending_cents-?,updated_at=? WHERE user_id=?').run(amount, stamp, userId);
      audit(admin.id, 'withdrawal.batch_paid', `payout_batch:${batchId}`, { ids, method, account: account.trim(), totalCents, transferReference: transferReference.trim() });
      db.exec('COMMIT');
      return { body: { ok: true, batchId, count: rows.length, totalCents } };
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  });

  route('GET', '/api/admin/users/:id/details', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const id = Number(params.id);
    assert(Number.isSafeInteger(id) && id > 0, 400, 'User not found');
    const user = db.prepare('SELECT id,name,email,role,status,created_at FROM users WHERE id=?').get(id);
    assert(user, 404, 'User not found');
    const { offset, size } = pagination(ctx, 50);
    const query = `SELECT c.id,'offer' AS source,o.title,o.provider,c.status,c.reward_cents,c.created_at
      FROM completions c JOIN offers o ON o.id=c.offer_id WHERE c.user_id=?
      UNION ALL SELECT oc.id,'offerwall',COALESCE(oc.offer_name,'Offer completed'),p.name,oc.status,oc.reward_cents,oc.created_at
      FROM offerwall_conversions oc JOIN offerwall_providers p ON p.id=oc.provider_id WHERE oc.user_id=?`;
    const total = db.prepare(`SELECT COUNT(*) AS n FROM (${query})`).get(id, id).n;
    const offers = db.prepare(`SELECT * FROM (${query}) ORDER BY created_at DESC, source ASC,id DESC LIMIT ? OFFSET ?`).all(id, id, size, offset);
    const ips = db.prepare(`SELECT * FROM user_ips WHERE user_id=? ORDER BY last_seen DESC LIMIT 100`).all(id)
      .map(({ user_id, ...row }) => row);
    // Older accounts may only have IPs recorded by pre-existing sessions. Label unknown scores honestly.
    for (const row of db.prepare('SELECT ip,MIN(created_at) AS first_seen,MAX(created_at) AS last_seen FROM sessions WHERE user_id=? GROUP BY ip ORDER BY last_seen DESC LIMIT 100').all(id)) {
      if (row.ip && !ips.some((item) => item.ip === row.ip)) ips.push({ ...row, risk_score: null, checked_at: null });
    }
    audit(admin.id, 'user.details_viewed', `user:${id}`);
    return { body: { user, security: db.prepare('SELECT registration_ip,block_reason,blocked_at FROM user_security WHERE user_id=?').get(id) || {},
      ips, offers: offers.map((row) => ({ id: row.id, source: row.source, title: row.title, provider: row.provider,
        status: row.status, amount: money(row.reward_cents), date: row.created_at })), total, offset, hasMore: offset + offers.length < total } };
  });
}
