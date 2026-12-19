import { isIP } from 'node:net';
import { nowIso } from './lib.js';

export function clientIp(req, trustProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_ID) || process.env.TRUST_PROXY === 'true') {
  // Railway public HTTP ingress overwrites X-Real-IP. Local requests use the socket address.
  const forwarded = trustProxy ? String(req.headers['x-real-ip'] || '').trim() : '';
  const address = forwarded || String(req.socket.remoteAddress || '');
  const ip = address.startsWith('::ffff:') ? address.slice(7) : address;
  return isIP(ip) ? ip : 'unknown';
}

export function recordUserIp(db, userId, ip, registration = false) {
  if (!isIP(String(ip || ''))) return;
  const stamp = nowIso();
  db.prepare(`INSERT INTO user_ips (user_id,ip,first_seen,last_seen) VALUES (?,?,?,?)
    ON CONFLICT(user_id,ip) DO UPDATE SET last_seen=excluded.last_seen`).run(userId, ip, stamp, stamp);
  if (registration) db.prepare(`INSERT INTO user_security (user_id,registration_ip) VALUES (?,?)
    ON CONFLICT(user_id) DO UPDATE SET registration_ip=COALESCE(user_security.registration_ip,excluded.registration_ip)`).run(userId, ip);
}
