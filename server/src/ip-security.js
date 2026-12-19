import { isIP } from 'node:net';
import { assert, HttpError, nowIso } from './lib.js';

export const riskMessages = {
  high_ip_risk: 'This account is suspended because the IP risk is high. Contact support.',
  vpn_detected: 'VPN, proxy, or Tor detected. This account is suspended. Contact support.',
};

export function clientIp(req, trustProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_ID) || process.env.TRUST_PROXY === 'true') {
  // Railway public HTTP ingress overwrites X-Real-IP. Never trust forwarding headers locally by default.
  const forwarded = trustProxy ? String(req.headers['x-real-ip'] || '').trim() : '';
  const address = forwarded || String(req.socket.remoteAddress || '');
  const ip = address.startsWith('::ffff:') ? address.slice(7) : address;
  return isIP(ip) ? ip : 'unknown';
}

export function createIpSecurity(db, { fetchImpl = globalThis.fetch, apiKey = () => process.env.IPQS_API_KEY || '' } = {}) {
  const cache = new Map();
  const inflight = new Map();
  const setting = (key, fallback) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? fallback;
  const configuration = () => ({
    provider: 'IPQualityScore',
    enabled: setting('ipqs_enabled', apiKey() ? 'true' : 'false') === 'true',
    configured: Boolean(apiKey()),
    threshold: Number(setting('ipqs_risk_threshold', '20')),
    blockVpn: setting('ipqs_block_vpn', 'true') === 'true',
  });

  const record = (userId, ip, result = null, registration = false) => {
    if (!isIP(ip)) return;
    const stamp = nowIso();
    db.prepare(`INSERT INTO user_ips (user_id,ip,first_seen,last_seen) VALUES (?,?,?,?)
      ON CONFLICT(user_id,ip) DO UPDATE SET last_seen = excluded.last_seen`).run(userId, ip, stamp, stamp);
    if (registration) db.prepare(`INSERT INTO user_security (user_id,registration_ip) VALUES (?,?)
      ON CONFLICT(user_id) DO UPDATE SET registration_ip = COALESCE(user_security.registration_ip, excluded.registration_ip)`).run(userId, ip);
    if (result) db.prepare(`UPDATE user_ips SET risk_score=?,vpn=?,proxy=?,tor=?,country=?,isp=?,checked_at=?
      WHERE user_id=? AND ip=?`).run(result.score, +result.vpn, +result.proxy, +result.tor, result.country, result.isp, result.checkedAt, userId, ip);
  };

  const lookup = async (ip) => {
    const key = apiKey();
    assert(key && isIP(ip), 503, 'IP security verification is unavailable. Please try again later.', 'ip_check_unavailable');
    const cached = cache.get(ip);
    if (cached && cached.expires > Date.now() && cached.key === key) return cached.result;
    if (inflight.has(ip)) return inflight.get(ip);
    const pending = (async () => {
      try {
        const url = new URL(`https://ipqualityscore.com/api/json/ip/${encodeURIComponent(key)}/${encodeURIComponent(ip)}`);
        url.searchParams.set('strictness', '0');
        url.searchParams.set('allow_public_access_points', 'true');
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(7000), redirect: 'error' });
        if (!response.ok) throw new Error('provider unavailable');
        const data = await response.json();
        if (data.success !== true || typeof data.fraud_score !== 'number' || !Number.isFinite(data.fraud_score)
          || data.fraud_score < 0 || data.fraud_score > 100
          || ['vpn', 'proxy', 'tor'].some((flag) => typeof data[flag] !== 'boolean')) throw new Error('invalid provider response');
        const result = { score: data.fraud_score, vpn: data.vpn || data.active_vpn === true,
          proxy: data.proxy, tor: data.tor || data.active_tor === true,
          country: String(data.country_code || '').slice(0, 10), isp: String(data.ISP || '').slice(0, 150), checkedAt: nowIso() };
        if (cache.size >= 4096) cache.delete(cache.keys().next().value);
        cache.set(ip, { result, key, expires: Date.now() + 15 * 60_000 });
        return result;
      } catch {
        // Do not leak provider URLs (which contain the API key), or invent a score on failure.
        throw new HttpError(503, 'IP security verification is unavailable. Please try again later.', 'ip_check_unavailable');
      } finally { inflight.delete(ip); }
    })();
    inflight.set(ip, pending);
    return pending;
  };

  const assess = async (ip) => {
    const config = configuration();
    if (!config.enabled) return null;
    const result = await lookup(ip);
    const reason = config.blockVpn && (result.vpn || result.proxy || result.tor) ? 'vpn_detected'
      : result.score > config.threshold ? 'high_ip_risk' : null;
    return { ...result, reason };
  };

  const apply = (user, ip, result, registration = false) => {
    record(user.id, ip, result, registration);
    if (!result?.reason || user.role === 'admin') return;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(user.id);
      db.prepare(`INSERT INTO user_security (user_id,block_reason,blocked_at) VALUES (?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET block_reason=excluded.block_reason,blocked_at=excluded.blocked_at`)
        .run(user.id, result.reason, nowIso());
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      db.prepare('INSERT INTO audit_log (actor_id,action,target,meta) VALUES (?,?,?,?)')
        .run(user.id, 'security.ip_block', `user:${user.id}`, JSON.stringify({ ip, reason: result.reason, score: result.score }));
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    throw new HttpError(403, riskMessages[result.reason], result.reason);
  };

  const enforce = async (ctx) => {
    if (!ctx.user || ctx.user.role === 'admin') return;
    record(ctx.user.id, ctx.ip);
    apply(ctx.user, ctx.ip, await assess(ctx.ip));
  };
  const suspension = (userId) => db.prepare('SELECT block_reason FROM user_security WHERE user_id=?').get(userId)?.block_reason;
  return { configuration, assess, record, apply, enforce, suspension };
}
