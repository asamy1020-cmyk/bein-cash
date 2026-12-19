import crypto from 'node:crypto';
import { createIpSecurity, riskMessages } from './ip-security.js';
import { registerAdminFeatures } from './admin-features.js';
import {
  HttpError,
  assert,
  hashPassword,
  verifyPassword,
  sha256,
  randomToken,
  makeReferralCode,
  nowIso,
  isEmail,
  clampString,
  maskName,
  money,
  safeJson,
  serializeCookie,
} from './lib.js';

const SESSION_COOKIE = 'bc_session';
const ADMIN_SESSION_COOKIE = 'bc_admin_session';
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;

export function createApi(db, { ipSecurity = {} } = {}) {
  const security = createIpSecurity(db, ipSecurity);
  const routes = [];
  const route = (method, pattern, handler) => {
    routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
  };

  const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  const getBalance = (id) => db.prepare('SELECT * FROM balances WHERE user_id = ?').get(Number(id));
  const getSetting = (key, fallback) => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  };
  const audit = (actorId, action, target = null, meta = null) =>
    db.prepare('INSERT INTO audit_log (actor_id, action, target, meta) VALUES (?, ?, ?, ?)').run(
      actorId ?? null,
      action,
      target,
      meta ? JSON.stringify(meta) : null,
    );

  const publicUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    country: user.country,
    role: user.role,
    status: user.status,
    referralCode: user.referral_code,
    createdAt: user.created_at,
    prefs: safeJson(user.prefs, {}),
  });

  const offerOut = (row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    provider: row.provider,
    category: row.category,
    rewardCents: row.reward_cents,
    reward: money(row.reward_cents),
    description: row.description,
    completions: row.completions ?? 0,
  });

  const withdrawalMethodOut = (row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description || '',
    accountLabel: row.account_label || 'Payment account',
    accountPlaceholder: row.account_placeholder || '',
    icon: row.icon || '▣',
    minCents: Math.max(row.min_cents, Number(getSetting('min_withdrawal_cents', '10'))),
    min: money(Math.max(row.min_cents, Number(getSetting('min_withdrawal_cents', '10')))),
    enabled: Boolean(row.enabled),
    sortOrder: row.sort_order,
  });

  const methodSlug = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);

  const withdrawalMethodInput = (body, current = null) => {
    const name = clampString(body.name ?? current?.name, 2, 80);
    const slug = methodSlug(body.slug || current?.slug || name);
    const description = textOrNull(body.description ?? current?.description, 240);
    const accountLabel = clampString(body.accountLabel ?? current?.account_label ?? 'Payment account', 2, 80);
    const accountPlaceholder = textOrNull(body.accountPlaceholder ?? current?.account_placeholder, 160);
    const icon = textOrNull(body.icon ?? current?.icon ?? '▣', 4) || '▣';
    const minCents = Number(body.minCents ?? current?.min_cents ?? getSetting('min_withdrawal_cents', '10'));
    const sortOrder = Number(body.sortOrder ?? current?.sort_order ?? 0);
    assert(name, 400, 'Enter a withdrawal method name', 'invalid_method_name');
    assert(slug && /^[a-z0-9][a-z0-9-]{1,49}$/.test(slug), 400, 'Use a valid method key', 'invalid_method_key');
    assert(accountLabel, 400, 'Enter the account field label', 'invalid_account_label');
    assert(Number.isInteger(minCents) && minCents > 0, 400, 'Enter a valid minimum withdrawal', 'invalid_minimum');
    assert(Number.isInteger(sortOrder), 400, 'Enter a valid display order', 'invalid_sort_order');
    return {
      slug,
      name,
      description,
      accountLabel,
      accountPlaceholder,
      icon,
      minCents,
      enabled: body.enabled === undefined ? Boolean(current ? current.enabled : true) : Boolean(body.enabled),
      sortOrder,
    };
  };

  /* ------------------------------------------------------- offerwall walls */
  const OFFERWALL_TYPES = ['bitlabs', 'adgate', 'ayetstudios', 'torox', 'custom'];
  const OFFERWALL_DEFAULTS = {
    bitlabs: {
      name: 'BitLabs',
      icon: '◈',
      accent: 'green',
      tag: 'Survey rewards',
      badge: 'Verified',
      description: 'Answer short surveys matched to your profile and receive points quickly.',
    },
    adgate: {
      name: 'AdGate Rewards',
      icon: '✦',
      accent: '',
      tag: 'Fast tracking',
      badge: 'Popular',
      description: 'Games, app installs, surveys, and special promotions updated every day.',
    },
    ayetstudios: {
      name: 'AyetStudios',
      icon: '♢',
      accent: 'orange',
      tag: 'High rewards',
      badge: 'New',
      description: 'Discover app trials, shopping tasks, and high value limited time offers.',
    },
    torox: {
      name: 'Torox (OfferToro)',
      icon: '◆',
      accent: '',
      tag: 'Mobile offers',
      badge: 'Top',
      description: 'Complete app installs, games, and tasks from Torox.',
    },
    custom: {
      name: 'Offerwall partner',
      icon: '★',
      accent: '',
      tag: 'Offerwall',
      badge: 'Live',
      description: 'More offers from our partner network.',
    },
  };

  const textOrNull = (value, max) => {
    const text = String(value ?? '').trim();
    return text ? text.slice(0, max) : null;
  };

  const sameSecret = (left, right) => {
    const a = Buffer.from(String(left || ''));
    const b = Buffer.from(String(right || ''));
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  const offerwallPublic = (row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    description: row.description,
    tag: row.tag,
    badge: row.badge,
    icon: row.icon,
    accent: row.accent || '',
  });

  const callbackUrlFor = (row, origin) => {
    const base = `${origin}/api/offerwalls/callback/${row.slug}`;
    const key = encodeURIComponent(row.callback_token || '');
    switch (row.type) {
      case 'bitlabs':
        return `${base}?user_id=[%USER:UID%]&reward=[%VALUE:CURRENCY%]&transaction_id=[%TX%]`;
      case 'adgate':
        return `${base}?user_id={s1}&reward={points}&transaction_id={conversion_id}&state={state}&key=${key}`;
      case 'ayetstudios':
        return `${base}?user_id={external_identifier}&reward={currency_amount}&transaction_id={transaction_id}&key=${key}`;
      case 'torox':
        return `${base}?id={id}&oid={oid}&user_id={user_id}&amount={amount}&sig={sig}`;
      default:
        return `${base}?user_id={USER_ID}&reward={REWARD}&transaction_id={TRANSACTION_ID}&key=${key}`;
    }
  };

  const offerwallAdmin = (row, ctx) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    appId: row.app_id || '',
    wallUrl: row.wall_url || '',
    icon: row.icon || '',
    accent: row.accent || '',
    description: row.description || '',
    tag: row.tag || '',
    badge: row.badge || '',
    enabled: Boolean(row.enabled),
    sortOrder: row.sort_order,
    pointsPerUsd: row.points_per_usd,
    rewardUnit: row.reward_unit,
    apiTokenSet: Boolean(row.api_token),
    secretSet: Boolean(row.secret),
    callbackUrl: callbackUrlFor(row, ctx.origin),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  const validateOfferwallConfig = (row) => {
    assert(OFFERWALL_TYPES.includes(row.type), 400, 'Choose a valid offerwall provider type', 'invalid_provider');
    if (row.type === 'bitlabs') {
      assert(row.api_token, 400, 'BitLabs requires an app token so members can open the wall', 'provider_config');
      assert(row.secret, 400, 'BitLabs requires an app secret to verify callback hashes', 'provider_config');
    } else if (row.type === 'adgate') {
      assert(row.app_id, 400, 'AdGate Media requires your wall code', 'provider_config');
    } else if (row.type === 'ayetstudios') {
      assert(row.app_id, 400, 'AyetStudios requires your adSlot ID', 'provider_config');
    } else if (row.type === 'torox') {
      assert(row.app_id, 400, 'Torox requires your placement ID', 'provider_config');
      assert(row.api_token, 400, 'Torox requires your app token', 'provider_config');
      assert(row.secret, 400, 'Torox requires your placement key for callback signatures', 'provider_config');
    } else if (row.type === 'custom') {
      assert(/^https?:\/\//i.test(row.wall_url || ''), 400, 'Custom offerwall requires an http(s) wall URL template', 'provider_config');
      assert(/\{(userId|userIdEncoded|uid)\}/.test(row.wall_url || ''), 400, 'Custom wall URL must include {userId} or {userIdEncoded}', 'provider_config');
    }
  };

  async function buildOfferwallUrl(provider, user) {
    const uid = String(user.id);
    const uidEncoded = encodeURIComponent(uid);
    if (provider.type === 'bitlabs') {
      assert(provider.api_token, 400, 'BitLabs wall is not configured yet', 'provider_not_configured');
      return `https://web.bitlabs.ai/?uid=${uidEncoded}&token=${encodeURIComponent(provider.api_token)}`;
    }
    if (provider.type === 'adgate') {
      assert(provider.app_id, 400, 'AdGate wall is not configured yet', 'provider_not_configured');
      return `https://wall.adgaterewards.com/${encodeURIComponent(provider.app_id)}/${uidEncoded}`;
    }
    if (provider.type === 'ayetstudios') {
      assert(provider.app_id, 400, 'AyetStudios wall is not configured yet', 'provider_not_configured');
      return `https://offerwall.ayet.io/offers?adSlot=${encodeURIComponent(provider.app_id)}&externalIdentifier=${uidEncoded}`;
    }
    if (provider.type === 'torox') {
      assert(provider.app_id && provider.api_token, 400, 'Torox wall is not configured yet', 'provider_not_configured');
      try {
        const response = await fetch(
          `https://api.wall.torox.io/partner/session?placement_id=${encodeURIComponent(provider.app_id)}&token=${encodeURIComponent(provider.api_token)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ player: { uid } }),
            signal: AbortSignal.timeout(10000),
          },
        );
        const data = await response.json().catch(() => null);
        assert(response.ok && data?.wall_url, 502, data?.message || 'Torox did not return an offerwall link', 'provider_error');
        return data.wall_url;
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(502, 'Could not reach Torox right now. Please try again shortly.', 'provider_error');
      }
    }
    if (provider.type === 'custom') {
      assert(provider.wall_url, 400, 'Custom wall URL is not configured yet', 'provider_not_configured');
      return provider.wall_url
        .replaceAll('{userIdEncoded}', uidEncoded)
        .replaceAll('{userId}', uid)
        .replaceAll('{uid}', uid)
        .replaceAll('{appId}', encodeURIComponent(provider.app_id || ''))
        .replaceAll('{token}', encodeURIComponent(provider.api_token || ''));
    }
    throw new HttpError(400, 'Unsupported offerwall provider type', 'invalid_provider');
  }

  const callbackParams = (ctx) => {
    const out = {};
    for (const [key, value] of ctx.url.searchParams) out[key] = value;
    if (ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)) {
      for (const [key, value] of Object.entries(ctx.body)) {
        if (out[key] === undefined && (typeof value === 'string' || typeof value === 'number')) out[key] = String(value);
      }
    }
    return out;
  };

  const firstParam = (params, names) => {
    for (const name of names) {
      const value = params[name];
      if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
    }
    return '';
  };

  function verifyOfferwallSignature(provider, ctx, params) {
    if (provider.type === 'bitlabs') {
      assert(provider.secret, 403, 'Callback verification is not configured', 'invalid_signature');
      const raw = `${ctx.origin}${ctx.req.url}`;
      const marker = '&hash=';
      const index = raw.lastIndexOf(marker);
      assert(index > 0, 403, 'Missing callback signature', 'invalid_signature');
      const base = raw.slice(0, index);
      const provided = raw.slice(index + marker.length).toLowerCase();
      const expected = crypto.createHmac('sha1', provider.secret).update(base).digest('hex');
      assert(sameSecret(provided, expected), 403, 'Invalid callback signature', 'invalid_signature');
      return;
    }
    if (provider.type === 'torox') {
      assert(provider.secret, 403, 'Callback verification is not configured', 'invalid_signature');
      const oid = firstParam(params, ['oid']);
      const userId = firstParam(params, ['user_id', 'userId', 'uid']);
      const signature = firstParam(params, ['sig', 'signature', 'hash']).toLowerCase();
      assert(oid && userId && signature, 403, 'Missing callback signature', 'invalid_signature');
      const expected = crypto.createHash('md5').update(`${oid}-${userId}-${provider.secret}`).digest('hex');
      assert(sameSecret(signature, expected), 403, 'Invalid callback signature', 'invalid_signature');
      return;
    }
    const key = firstParam(params, ['key', 'token']);
    assert(provider.callback_token && sameSecret(key, provider.callback_token), 403, 'Invalid callback token', 'invalid_signature');
  }

  function handleOfferwallCallback(ctx, params) {
    const slug = String(params.slug || '').toLowerCase();
    const provider = db.prepare('SELECT * FROM offerwall_providers WHERE slug = ?').get(slug);
    assert(provider, 404, 'Offerwall provider not found', 'not_found');
    const cb = callbackParams(ctx);
    verifyOfferwallSignature(provider, ctx, cb);

    const status = firstParam(cb, ['state', 'status']).toLowerCase();
    const isChargeback =
      ['1', 'true', 'yes'].includes(firstParam(cb, ['is_chargeback']).toLowerCase()) ||
      firstParam(cb, ['callback_type']).toLowerCase() === 'chargeback';
    if (isChargeback || ['pending', 'rejected', 'reversed', 'chargeback', 'declined'].includes(status)) {
      return { body: { ok: true, credited: false }, raw: '1' };
    }

    const uidRaw = firstParam(cb, ['user_id', 'uid', 'userId', 'external_identifier', 'externalIdentifier']);
    const txId = firstParam(cb, ['transaction_id', 'transactionId', 'tx', 'txid', 'id', 'conversion_id', 'conversionId']);
    const rewardRaw = firstParam(cb, ['reward', 'amount', 'points', 'currency_amount', 'value']);
    assert(/^\d+$/.test(uidRaw), 400, 'Invalid user ID in callback', 'invalid_user');
    assert(txId, 400, 'Missing transaction ID in callback', 'invalid_transaction');
    assert(rewardRaw !== '', 400, 'Missing reward in callback', 'invalid_reward');

    const rewardValue = Number(String(rewardRaw).replace(',', '.'));
    assert(Number.isFinite(rewardValue), 400, 'Invalid reward in callback', 'invalid_reward');
    const user = getUser(Number(uidRaw));
    assert(user, 404, 'User not found', 'user_not_found');

    const pointsPerUsd = Number(provider.points_per_usd) > 0 ? Number(provider.points_per_usd) : 100;
    const rewardCents =
      provider.reward_unit === 'usd'
        ? Math.round(rewardValue * 100)
        : provider.reward_unit === 'cents'
          ? Math.round(rewardValue)
          : Math.round((rewardValue * 100) / pointsPerUsd);
    if (rewardValue <= 0 || rewardCents <= 0) {
      return { body: { ok: true, credited: false }, raw: '1' };
    }
    assert(rewardCents <= 10_000_000, 400, 'Reward is too large', 'invalid_reward');

    const offerName = textOrNull(
      firstParam(cb, ['offer_name', 'offer_title', 'o_name', 'offer', 'event_name', 'vc_title']),
      120,
    );
    const existing = db
      .prepare('SELECT id FROM offerwall_conversions WHERE provider_id = ? AND transaction_id = ?')
      .get(provider.id, txId);
    if (existing) return { body: { ok: true, credited: false, duplicate: true }, raw: '1' };

    const stamp = nowIso();
    db.exec('BEGIN IMMEDIATE');
    try {
      const again = db
        .prepare('SELECT id FROM offerwall_conversions WHERE provider_id = ? AND transaction_id = ?')
        .get(provider.id, txId);
      if (again) {
        db.exec('COMMIT');
        return { body: { ok: true, credited: false, duplicate: true }, raw: '1' };
      }
      const safePayload = Object.fromEntries(
        Object.entries(cb).filter(([key]) => !['key', 'token', 'secret', 'hash', 'sig', 'signature'].includes(key)),
      );
      const info = db
        .prepare(
          `INSERT INTO offerwall_conversions
           (provider_id, user_id, transaction_id, provider_reward, reward_cents, offer_name, raw_payload, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          provider.id,
          user.id,
          txId,
          rewardValue,
          rewardCents,
          offerName,
          JSON.stringify(safePayload).slice(0, 2000),
          stamp,
        );
      const conversionId = Number(info.lastInsertRowid);
      db.prepare(
        'UPDATE balances SET available_cents = available_cents + ?, lifetime_cents = lifetime_cents + ?, updated_at = ? WHERE user_id = ?',
      ).run(rewardCents, rewardCents, stamp, user.id);
      db.prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        user.id,
        'offerwall_reward',
        rewardCents,
        'completed',
        `${provider.name}: ${offerName || 'Offer completed'}`,
        'offerwall',
        conversionId,
        stamp,
      );

      if (user.referred_by) {
        const rate = Number(getSetting('referral_rate', '0.05'));
        const commission = Math.floor(rewardCents * rate);
        if (commission > 0) {
          db.prepare(
            'UPDATE balances SET available_cents = available_cents + ?, referral_cents = referral_cents + ?, updated_at = ? WHERE user_id = ?',
          ).run(commission, commission, stamp, user.referred_by);
          db.prepare(
            'INSERT INTO referral_earnings (user_id, from_user_id, completion_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)',
          ).run(user.referred_by, user.id, null, commission, stamp);
          db.prepare(
            'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(
            user.referred_by,
            'referral_commission',
            commission,
            'completed',
            'Referral commission',
            'offerwall',
            conversionId,
            stamp,
          );
        }
      }
      db.exec('COMMIT');
      audit(user.id, 'offerwall.credit', `offerwall:${conversionId}`, {
        provider: provider.slug,
        rewardCents,
        transactionId: txId,
      });
      return { body: { ok: true, credited: true, rewardCents }, raw: '1' };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const requireUser = (ctx) => {
    assert(ctx.user, 401, 'Please sign in to continue', 'unauthenticated');
    const current = getUser(ctx.user.id);
    const reason = security.suspension(ctx.user.id);
    assert(current?.status === 'active', 403, riskMessages[reason] || 'This account is suspended. Contact support.', reason || 'suspended');
    return ctx.user;
  };
  const requireAdmin = (ctx) => {
    const user = requireUser(ctx);
    assert(user.role === 'admin', 403, 'Administrator access required', 'forbidden');
    return user;
  };

  registerAdminFeatures(db, { route, requireAdmin, audit, security });

  function createSession(userId, ctx, cookieName = SESSION_COOKIE) {
    security.record(userId, ctx.ip);
    const token = randomToken(32);
    const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso());
    db.prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      randomToken(12),
      userId,
      sha256(token),
      expires,
      ctx.ip,
      String(ctx.req.headers['user-agent'] || '').slice(0, 300),
    );
    ctx.setCookie(
      serializeCookie(cookieName, token, {
        maxAge: SESSION_DAYS * 86400,
        secure: ctx.secure,
        sameSite: ctx.secure ? 'None' : 'Lax',
      }),
    );
  }

  function resolveSession(token) {
    if (!token) return null;
    const row = db
      .prepare('SELECT * FROM sessions WHERE token_hash = ?')
      .get(sha256(String(token)));
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
      return null;
    }
    const user = getUser(row.user_id);
    if (!user || user.status !== 'active') return null;
    return user;
  }

  function summary(ctx) {
    const user = ctx.user;
    const balance = getBalance(user.id);
    const referrals = db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by = ?').get(user.id).c;
    const activeReferrals = db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE referred_by = ? AND status = 'active'")
      .get(user.id).c;
    const completedOffers = db
      .prepare(`SELECT (SELECT COUNT(*) FROM completions WHERE user_id = ? AND status = 'approved')
        + (SELECT COUNT(*) FROM offerwall_conversions WHERE user_id = ? AND status = 'credited') AS c`)
      .get(user.id, user.id).c;
    const pendingWithdrawals = db
      .prepare("SELECT COUNT(*) AS c FROM withdrawals WHERE user_id = ? AND status IN ('pending','approved')")
      .get(user.id).c;
    return {
      user: publicUser(user),
      balance,
      referralLink: `${ctx.origin}/register/?ref=${user.referral_code}`,
      stats: {
        referrals,
        activeReferrals,
        completedOffers,
        pendingWithdrawals,
      },
      minWithdrawalCents: Number(getSetting('min_withdrawal_cents', '10')),
    };
  }

  /* ---------------------------------------------------------------- health */

  route('GET', '/api/health', () => ({
    body: { ok: true, mode: 'live', site: getSetting('site_name', 'bein cash'), time: nowIso() },
  }));

  /* ------------------------------------------------------------------ auth */

  route('POST', '/api/auth/register', async (ctx) => {
    const body = ctx.body || {};
    const name = clampString(body.name, 2, 80);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    assert(name, 400, 'Enter your full name');
    assert(isEmail(email), 400, 'Enter a valid email address');
    assert(
      password.length >= MIN_PASSWORD && password.length <= 200,
      400,
      `Password must be at least ${MIN_PASSWORD} characters`,
    );
    assert(
      !db.prepare('SELECT 1 FROM users WHERE email = ?').get(email),
      409,
      'An account with this email already exists',
      'email_taken',
    );

    const refCode = String(body.ref || '').trim().toUpperCase();
    const referrer = refCode
      ? db.prepare('SELECT id FROM users WHERE referral_code = ?').get(refCode)
      : null;

    const ipAssessment = await security.assess(ctx.ip);
    const passwordHash = await hashPassword(password);
    let code;
    do {
      code = makeReferralCode();
    } while (db.prepare('SELECT 1 FROM users WHERE referral_code = ?').get(code));

    const info = db
      .prepare(
        'INSERT INTO users (email, password_hash, name, referral_code, referred_by) VALUES (?, ?, ?, ?, ?)',
      )
      .run(email, passwordHash, name, code, referrer?.id ?? null);
    const userId = Number(info.lastInsertRowid);
    db.prepare('INSERT INTO balances (user_id) VALUES (?)').run(userId);
    db.prepare(
      'INSERT INTO transactions (user_id, type, amount_cents, status, description) VALUES (?, ?, ?, ?, ?)',
    ).run(userId, 'account_created', 0, 'completed', 'Account created');

    audit(userId, 'user.register', `user:${userId}`, { referredBy: referrer?.id ?? null });
    security.apply(getUser(userId), ctx.ip, ipAssessment, true);
    createSession(userId, ctx);

    return { status: 201, body: { user: publicUser(getUser(userId)), balance: getBalance(userId) } };
  });

  route('POST', '/api/auth/login', async (ctx) => {
    const body = ctx.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    assert(email && password, 400, 'Enter your email and password');
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    assert(user, 401, 'Email or password is incorrect', 'invalid_credentials');
    assert(await verifyPassword(password, user.password_hash), 401, 'Email or password is incorrect', 'invalid_credentials');
    const blockedReason = security.suspension(user.id);
    assert(user.status === 'active', 403, riskMessages[blockedReason] || 'This account is suspended. Contact support.', blockedReason || 'suspended');
    security.record(user.id, ctx.ip);
    if (user.role !== 'admin') security.apply(user, ctx.ip, await security.assess(ctx.ip));
    createSession(user.id, ctx);
    return { body: { user: publicUser(user), balance: getBalance(user.id) } };
  });

  route('POST', '/api/admin/auth/login', async (ctx) => {
    const body = ctx.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    assert(email && password, 400, 'Enter your administrator email and password');
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    assert(user, 401, 'Email or password is incorrect', 'invalid_credentials');
    assert(await verifyPassword(password, user.password_hash), 401, 'Email or password is incorrect', 'invalid_credentials');
    assert(user.role === 'admin', 403, 'Administrator access required', 'forbidden');
    assert(user.status === 'active', 403, 'This administrator account is suspended.', 'suspended');
    createSession(user.id, ctx, ADMIN_SESSION_COOKIE);
    return { body: { user: publicUser(user), balance: getBalance(user.id) } };
  });

  route('POST', '/api/auth/logout', (ctx) => {
    const cookies = ctx.cookies || {};
    if (cookies[SESSION_COOKIE]) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(cookies[SESSION_COOKIE]));
    }
    ctx.setCookie(
      serializeCookie(SESSION_COOKIE, '', {
        maxAge: 0,
        secure: ctx.secure,
        sameSite: ctx.secure ? 'None' : 'Lax',
      }),
    );
    return { body: { ok: true } };
  });

  route('POST', '/api/admin/auth/logout', (ctx) => {
    const cookies = ctx.cookies || {};
    if (cookies[ADMIN_SESSION_COOKIE]) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(cookies[ADMIN_SESSION_COOKIE]));
    }
    ctx.setCookie(
      serializeCookie(ADMIN_SESSION_COOKIE, '', {
        maxAge: 0,
        secure: ctx.secure,
        sameSite: ctx.secure ? 'None' : 'Lax',
      }),
    );
    return { body: { ok: true } };
  });

  route('GET', '/api/auth/me', (ctx) => {
    assert(ctx.user, 401, 'Not signed in', 'unauthenticated');
    return { body: summary(ctx) };
  });

  route('GET', '/api/auth/session', (ctx) => {
    if (!ctx.user) return { body: { authenticated: false, user: null, balance: null } };
    return { body: { authenticated: true, ...summary(ctx) } };
  });

  route('GET', '/api/admin/auth/session', (ctx) => {
    if (!ctx.user) return { body: { authenticated: false, user: null, balance: null } };
    assert(ctx.user.role === 'admin', 403, 'Administrator access required', 'forbidden');
    return { body: { authenticated: true, ...summary(ctx) } };
  });

  route('GET', '/api/summary', (ctx) => {
    requireUser(ctx);
    return { body: summary(ctx) };
  });

  /* -------------------------------------------------------------- account */

  route('PATCH', '/api/me', (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body || {};
    const name = clampString(body.name, 2, 80);
    const country = body.country === undefined ? user.country : clampString(body.country, 0, 80);
    assert(name, 400, 'Enter your full name');
    db.prepare('UPDATE users SET name = ?, country = ? WHERE id = ?').run(name, country || null, user.id);
    return { body: { user: publicUser(getUser(user.id)) } };
  });

  route('PATCH', '/api/me/settings', (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body || {};
    const current = safeJson(user.prefs, {});
    const next = { ...current };
    for (const key of ['emailNotifications', 'offerAlerts', 'weeklySummary']) {
      if (typeof body[key] === 'boolean') next[key] = body[key];
    }
    db.prepare('UPDATE users SET prefs = ? WHERE id = ?').run(JSON.stringify(next), user.id);
    return { body: { prefs: next } };
  });

  route('POST', '/api/me/password', async (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body || {};
    const current = String(body.current || '');
    const password = String(body.password || '');
    assert(await verifyPassword(current, user.password_hash), 400, 'Current password is incorrect', 'invalid_password');
    assert(password.length >= MIN_PASSWORD && password.length <= 200, 400, `Password must be at least ${MIN_PASSWORD} characters`);
    const hash = await hashPassword(password);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, sha256(ctx.cookies[SESSION_COOKIE] || ''));
    audit(user.id, 'user.password_changed', `user:${user.id}`);
    return { body: { ok: true } };
  });

  /* ---------------------------------------------------------------- offers */

  route('GET', '/api/offers', (ctx) => {
    const category = ctx.url.searchParams.get('category');
    let rows = db
      .prepare(
        `SELECT o.*, (SELECT COUNT(*) FROM completions c WHERE c.offer_id = o.id AND c.status = 'approved') AS completions
         FROM offers o WHERE o.status = 'active' ORDER BY o.reward_cents DESC, o.id ASC`,
      )
      .all();
    if (category && category !== 'all') rows = rows.filter((row) => row.category === category);
    const mine = {};
    if (ctx.user) {
      const list = db
        .prepare('SELECT offer_id, status FROM completions WHERE user_id = ? ORDER BY id DESC LIMIT 200')
        .all(ctx.user.id);
      for (const item of list) if (!mine[item.offer_id]) mine[item.offer_id] = item.status;
    }
    return {
      body: {
        offers: rows.map((row) => ({
          ...offerOut(row),
          mine: mine[row.id] || null,
        })),
      },
    };
  });

  route('GET', '/api/rewards', (ctx) => {
    const user = requireUser(ctx);
    const days = db
      .prepare(
        "SELECT DISTINCT date(created_at) AS day FROM completions WHERE user_id = ? AND status = 'approved' ORDER BY day DESC LIMIT 400",
      )
      .all(user.id)
      .map((row) => row.day);
    const dayMs = 86400000;
    const today = new Date();
    const utcToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    let streak = 0;
    if (days.length) {
      const set = new Set(days);
      let cursor = utcToday;
      if (!set.has(new Date(cursor).toISOString().slice(0, 10))) cursor -= dayMs;
      while (set.has(new Date(cursor).toISOString().slice(0, 10))) {
        streak += 1;
        cursor -= dayMs;
      }
    }
    const balance = getBalance(user.id);
    const approved = db
      .prepare("SELECT COUNT(*) AS c FROM completions WHERE user_id = ? AND status = 'approved'")
      .get(user.id).c;
    const milestones = [
      { at: 100, label: 'First $1 earned', reward: 'Starter badge' },
      { at: 500, label: 'Reach $5.00', reward: 'Payout unlocked' },
      { at: 2500, label: 'Reach $25.00', reward: 'Priority support' },
      { at: 10000, label: 'Reach $100.00', reward: 'VIP status' },
    ].map((item) => ({
      ...item,
      reached: balance.lifetime_cents >= item.at,
      progress: Math.min(100, Math.round((balance.lifetime_cents / item.at) * 100)),
    }));
    return {
      body: {
        streak,
        approved,
        lifetimeCents: balance.lifetime_cents,
        referralCents: balance.referral_cents,
        milestones,
      },
    };
  });

  route('POST', '/api/offers/:id/start', (ctx, params) => {
    const user = requireUser(ctx);
    const offer = db.prepare("SELECT * FROM offers WHERE id = ? AND status = 'active'").get(Number(params.id));
    assert(offer, 404, 'Offer not found', 'not_found');
    const recent = db
      .prepare("SELECT 1 FROM completions WHERE user_id = ? AND offer_id = ? AND created_at > datetime('now', '-1 day')")
      .get(user.id, offer.id);
    assert(!recent, 409, 'You already started this offer recently', 'duplicate_offer');
    const info = db
      .prepare('INSERT INTO completions (user_id, offer_id, reward_cents, status) VALUES (?, ?, ?, ?)')
      .run(user.id, offer.id, offer.reward_cents, 'pending');
    return {
      status: 201,
      body: {
        completionId: Number(info.lastInsertRowid),
        status: 'pending',
        redirectUrl: offer.url || null,
        message: offer.url
          ? 'Continue with the offer provider to complete the required steps.'
          : 'This offer is pending review. An administrator will verify it before crediting your balance.',
      },
    };
  });

  route('GET', '/api/offerwalls', (ctx) => {
    requireUser(ctx);
    const rows = db
      .prepare('SELECT * FROM offerwall_providers WHERE enabled = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    return { body: { offerwalls: rows.map(offerwallPublic) } };
  });

  route('POST', '/api/offerwalls/:slug/open', async (ctx, params) => {
    const user = requireUser(ctx);
    const provider = db
      .prepare('SELECT * FROM offerwall_providers WHERE slug = ? AND enabled = 1')
      .get(String(params.slug || '').toLowerCase());
    assert(provider, 404, 'Offerwall not found or disabled', 'not_found');
    const url = await buildOfferwallUrl(provider, user);
    return { body: { url, provider: offerwallPublic(provider) } };
  });

  route('GET', '/api/offerwalls/callback/:slug', (ctx, params) => handleOfferwallCallback(ctx, params));
  route('POST', '/api/offerwalls/callback/:slug', (ctx, params) => handleOfferwallCallback(ctx, params));

  route('GET', '/api/activity', (ctx) => {
    const user = requireUser(ctx);
    const limit = Math.min(Math.max(Number(ctx.url.searchParams.get('limit') || 8), 1), 50);
    const rows = db
      .prepare(
        `SELECT id, status, reward_cents, created_at, title, provider, source FROM (
           SELECT c.id AS id, c.status AS status, c.reward_cents AS reward_cents, c.created_at AS created_at,
                  o.title AS title, o.provider AS provider, 'offer' AS source
           FROM completions c JOIN offers o ON o.id = c.offer_id
           WHERE c.user_id = ?
           UNION ALL
           SELECT oc.id AS id,
                  CASE oc.status WHEN 'credited' THEN 'completed' ELSE oc.status END AS status,
                  oc.reward_cents AS reward_cents, oc.created_at AS created_at,
                  COALESCE(oc.offer_name, 'Offer completed') AS title, p.name AS provider, 'offerwall' AS source
           FROM offerwall_conversions oc JOIN offerwall_providers p ON p.id = oc.provider_id
           WHERE oc.user_id = ?
         )
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(user.id, user.id, limit);
    return {
      body: {
        activity: rows.map((row) => ({
          id: row.id,
          source: row.source,
          title: row.title,
          provider: row.provider,
          status: row.status,
          amount: money(row.reward_cents),
          amountCents: row.reward_cents,
          date: row.created_at,
        })),
      },
    };
  });

  route('GET', '/api/completed-offers', (ctx) => {
    const user = requireUser(ctx);
    const numberParam = (key, fallback, max) => {
      const value = Number(ctx.url.searchParams.get(key) ?? fallback);
      return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : fallback;
    };
    const limit = Math.max(1, numberParam('limit', 25, 100));
    const offset = numberParam('offset', 0, 1_000_000);
    const query = `
      SELECT c.id, 'offer' AS source, o.title, o.provider, c.reward_cents, c.created_at
      FROM completions c JOIN offers o ON o.id = c.offer_id
      WHERE c.user_id = ? AND c.status = 'approved'
      UNION ALL
      SELECT oc.id, 'offerwall' AS source, COALESCE(oc.offer_name, 'Offer completed') AS title,
             p.name AS provider, oc.reward_cents, oc.created_at
      FROM offerwall_conversions oc JOIN offerwall_providers p ON p.id = oc.provider_id
      WHERE oc.user_id = ? AND oc.status = 'credited'`;
    const totals = db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(reward_cents), 0) AS earnedCents FROM (${query})`).get(user.id, user.id);
    const rows = db.prepare(`SELECT * FROM (${query}) ORDER BY created_at DESC, source ASC, id DESC LIMIT ? OFFSET ?`).all(user.id, user.id, limit, offset);
    return { body: {
      ...totals, limit, offset, hasMore: offset + rows.length < totals.total,
      offers: rows.map((row) => ({ id: row.id, source: row.source, title: row.title, provider: row.provider,
        status: 'completed', amountCents: row.reward_cents, amount: money(row.reward_cents), date: row.created_at })),
    } };
  });

  /* ------------------------------------------------------------ withdrawals */

  route('GET', '/api/withdrawal-methods', (ctx) => {
    requireUser(ctx);
    const rows = db
      .prepare('SELECT * FROM withdrawal_methods WHERE enabled = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    return { body: { methods: rows.map(withdrawalMethodOut) } };
  });

  route('GET', '/api/withdrawals', (ctx) => {
    const user = requireUser(ctx);
    const methods = new Map(
      db.prepare('SELECT slug, name FROM withdrawal_methods').all().map((row) => [row.slug, row.name]),
    );
    const rows = db
      .prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50')
      .all(user.id);
    return {
      body: {
        withdrawals: rows.map((row) => ({
          id: row.id,
          method: row.method,
          methodName: methods.get(row.method) || row.method,
          account: row.account,
          amount: money(row.amount_cents),
          amountCents: row.amount_cents,
          status: row.status,
          note: row.note,
          date: row.created_at,
        })),
      },
    };
  });

  route('POST', '/api/withdrawals', (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body || {};
    const method = String(body.method || '').toLowerCase();
    const account = clampString(body.account, 3, 200);
    const amount = Number(body.amountCents);
    const methodRow = db.prepare('SELECT * FROM withdrawal_methods WHERE slug = ? AND enabled = 1').get(method);
    const min = Math.max(Number(methodRow?.min_cents || 0), Number(getSetting('min_withdrawal_cents', '10')));
    const maxPending = Number(getSetting('max_pending_withdrawals', '1'));

    assert(methodRow, 400, 'Choose an available withdrawal method', 'invalid_method');
    assert(account, 400, 'Enter the payout account details', 'invalid_account');
    assert(Number.isInteger(amount) && amount > 0, 400, 'Enter a valid amount', 'invalid_amount');
    assert(amount >= min, 400, `The minimum payout is ${money(min)}`, 'below_minimum');

    const balance = getBalance(user.id);
    assert(balance && balance.available_cents >= amount, 400, 'Your available balance is not enough for this payout', 'insufficient_balance');

    const pending = db
      .prepare("SELECT COUNT(*) AS c FROM withdrawals WHERE user_id = ? AND status IN ('pending','approved')")
      .get(user.id).c;
    assert(pending < maxPending, 409, 'You already have a payout request in progress', 'payout_pending');

    db.exec('BEGIN IMMEDIATE');
    try {
      const info = db
        .prepare(
          `UPDATE balances SET available_cents = available_cents - ?, pending_cents = pending_cents + ?, updated_at = ?
           WHERE user_id = ? AND available_cents >= ?`,
        )
        .run(amount, amount, nowIso(), user.id, amount);
      assert(info.changes === 1, 400, 'Your available balance is not enough for this payout', 'insufficient_balance');
      const result = db
        .prepare(
          'INSERT INTO withdrawals (user_id, method, account, amount_cents, status) VALUES (?, ?, ?, ?, ?)',
        )
        .run(user.id, method, account, amount, 'pending');
      const id = Number(result.lastInsertRowid);
      db.prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(user.id, 'withdrawal_request', -amount, 'pending', `Payout request #${id}`, 'withdrawal', id);
      db.exec('COMMIT');
      audit(user.id, 'withdrawal.request', `withdrawal:${id}`, { amount, method });
      return {
        status: 201,
        body: { withdrawal: { id, status: 'pending', amount: money(amount), amountCents: amount }, balance: getBalance(user.id) },
      };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });

  route('GET', '/api/transactions', (ctx) => {
    const user = requireUser(ctx);
    const limit = Math.min(Math.max(Number(ctx.url.searchParams.get('limit') || 100), 1), 200);
    const rows = db
      .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT ?')
      .all(user.id, limit);
    return {
      body: {
        transactions: rows.map((row) => ({
          id: row.id,
          type: row.type,
          amount: money(row.amount_cents),
          amountCents: row.amount_cents,
          status: row.status,
          description: row.description,
          date: row.created_at,
        })),
      },
    };
  });

  /* -------------------------------------------------------------- referrals */

  route('GET', '/api/referrals', (ctx) => {
    const user = requireUser(ctx);
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.created_at, u.status,
           (SELECT COALESCE(SUM(r.amount_cents), 0) FROM referral_earnings r
            WHERE r.user_id = ? AND r.from_user_id = u.id) AS earned_cents
         FROM users u WHERE u.referred_by = ? ORDER BY u.id DESC`,
      )
      .all(user.id, user.id);
    const total = rows.reduce((sum, row) => sum + row.earned_cents, 0);
    return {
      body: {
        totals: { referrals: rows.length, active: rows.filter((row) => row.status === 'active').length, earnedCents: total, earned: money(total) },
        referrals: rows.map((row) => ({
          id: row.id,
          name: maskName(row.name),
          joined: row.created_at,
          status: row.status,
          earned: money(row.earned_cents),
        })),
        referralLink: `${ctx.origin}/register/?ref=${user.referral_code}`,
        rate: Number(getSetting('referral_rate', '0.05')),
      },
    };
  });

  route('GET', '/api/leaderboard', () => {
    const rows = db
      .prepare(
        `SELECT u.name, b.lifetime_cents FROM balances b JOIN users u ON u.id = b.user_id
         WHERE b.lifetime_cents > 0 AND u.status = 'active' ORDER BY b.lifetime_cents DESC LIMIT 10`,
      )
      .all();
    return {
      body: {
        leaders: rows.map((row, index) => ({ rank: index + 1, name: maskName(row.name), earned: money(row.lifetime_cents) })),
      },
    };
  });

  /* ---------------------------------------------------------------- support */

  route('POST', '/api/support/tickets', (ctx) => {
    const user = requireUser(ctx);
    const subject = clampString(ctx.body?.subject, 5, 120);
    const message = clampString(ctx.body?.message, 10, 2000);
    assert(subject, 400, 'Enter a subject between 5 and 120 characters');
    assert(message, 400, 'Enter a message between 10 and 2000 characters');
    const info = db.prepare('INSERT INTO tickets (user_id, subject, message) VALUES (?, ?, ?)').run(user.id, subject, message);
    return { status: 201, body: { ticket: { id: Number(info.lastInsertRowid), status: 'open' } } };
  });

  /* ----------------------------------------------------------------- admin */

  route('GET', '/api/admin/stats', (ctx) => {
    requireAdmin(ctx);
    const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const activeUsers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").get().c;
    const pendingWithdrawals = db
      .prepare("SELECT COUNT(*) AS c, COALESCE(SUM(amount_cents), 0) AS s FROM withdrawals WHERE status = 'pending'")
      .get();
    const pendingCompletions = db.prepare("SELECT COUNT(*) AS c FROM completions WHERE status = 'pending'").get().c;
    const totalPaid = db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS s FROM withdrawals WHERE status = 'paid'").get().s;
    const liability = db.prepare('SELECT COALESCE(SUM(available_cents + pending_cents), 0) AS s FROM balances').get().s;
    const openTickets = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE status = 'open'").get().c;
    return {
      body: {
        stats: {
          users,
          activeUsers,
          pendingWithdrawals: pendingWithdrawals.c,
          pendingWithdrawalCents: pendingWithdrawals.s,
          pendingCompletions,
          totalPaidCents: totalPaid,
          liabilityCents: liability,
          openTickets,
        },
      },
    };
  });

  route('GET', '/api/admin/payout-settings', (ctx) => {
    requireAdmin(ctx);
    return { body: { minWithdrawalCents: Number(getSetting('min_withdrawal_cents', '10')) } };
  });

  route('PATCH', '/api/admin/payout-settings', (ctx) => {
    const admin = requireAdmin(ctx);
    const minCents = ctx.body?.minWithdrawalCents;
    assert(Number.isSafeInteger(minCents) && minCents >= 1 && minCents <= 100_000_000,
      400, 'Enter a valid minimum withdrawal', 'invalid_minimum');
    const applyToAllMethods = ctx.body?.applyToAllMethods === true;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run('min_withdrawal_cents', String(minCents));
      if (applyToAllMethods) db.prepare('UPDATE withdrawal_methods SET min_cents = ?, updated_at = ?').run(minCents, nowIso());
      audit(admin.id, 'payout_settings.update', 'settings:min_withdrawal_cents', { minCents, applyToAllMethods });
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return { body: { minWithdrawalCents: minCents } };
  });

  route('GET', '/api/admin/withdrawal-methods', (ctx) => {
    requireAdmin(ctx);
    const rows = db.prepare('SELECT * FROM withdrawal_methods ORDER BY sort_order ASC, id ASC').all();
    return { body: { methods: rows.map(withdrawalMethodOut) } };
  });

  route('POST', '/api/admin/withdrawal-methods', (ctx) => {
    const admin = requireAdmin(ctx);
    const input = withdrawalMethodInput(ctx.body || {});
    assert(!db.prepare('SELECT 1 FROM withdrawal_methods WHERE slug = ?').get(input.slug), 409, 'A withdrawal method with this key already exists', 'method_exists');
    const result = db
      .prepare(
        `INSERT INTO withdrawal_methods
          (slug, name, description, account_label, account_placeholder, icon, min_cents, enabled, sort_order, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.slug,
        input.name,
        input.description,
        input.accountLabel,
        input.accountPlaceholder,
        input.icon,
        input.minCents,
        input.enabled ? 1 : 0,
        input.sortOrder,
        nowIso(),
      );
    const method = db.prepare('SELECT * FROM withdrawal_methods WHERE id = ?').get(Number(result.lastInsertRowid));
    audit(admin.id, 'withdrawal_method.create', `withdrawal_method:${method.id}`, { slug: method.slug });
    return { status: 201, body: { method: withdrawalMethodOut(method) } };
  });

  route('PATCH', '/api/admin/withdrawal-methods/:id', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const current = db.prepare('SELECT * FROM withdrawal_methods WHERE id = ?').get(Number(params.id));
    assert(current, 404, 'Withdrawal method not found');
    const input = withdrawalMethodInput(ctx.body || {}, current);
    assert(
      !db.prepare('SELECT 1 FROM withdrawal_methods WHERE slug = ? AND id != ?').get(input.slug, current.id),
      409,
      'A withdrawal method with this key already exists',
      'method_exists',
    );
    db.prepare(
      `UPDATE withdrawal_methods
       SET slug = ?, name = ?, description = ?, account_label = ?, account_placeholder = ?, icon = ?,
           min_cents = ?, enabled = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.slug,
      input.name,
      input.description,
      input.accountLabel,
      input.accountPlaceholder,
      input.icon,
      input.minCents,
      input.enabled ? 1 : 0,
      input.sortOrder,
      nowIso(),
      current.id,
    );
    const method = db.prepare('SELECT * FROM withdrawal_methods WHERE id = ?').get(current.id);
    audit(admin.id, 'withdrawal_method.update', `withdrawal_method:${method.id}`, { slug: method.slug, enabled: Boolean(method.enabled) });
    return { body: { method: withdrawalMethodOut(method) } };
  });

  route('GET', '/api/admin/users', (ctx) => {
    requireAdmin(ctx);
    const q = String(ctx.url.searchParams.get('q') || '').trim();
    const like = `%${q}%`;
    const rows = q
      ? db
          .prepare(
            `SELECT u.*, b.available_cents, b.pending_cents, b.lifetime_cents, b.referral_cents
             FROM users u JOIN balances b ON b.user_id = u.id
             WHERE u.email LIKE ? OR u.name LIKE ? ORDER BY u.id DESC LIMIT 100`,
          )
          .all(like, like)
      : db
          .prepare(
            `SELECT u.*, b.available_cents, b.pending_cents, b.lifetime_cents, b.referral_cents
             FROM users u JOIN balances b ON b.user_id = u.id ORDER BY u.id DESC LIMIT 100`,
          )
          .all();
    return {
      body: {
        users: rows.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          status: row.status,
          createdAt: row.created_at,
          available: money(row.available_cents),
          pending: money(row.pending_cents),
          lifetime: money(row.lifetime_cents),
          referral: money(row.referral_cents),
        })),
      },
    };
  });

  route('POST', '/api/admin/users/:id/status', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const status = String(ctx.body?.status || '');
    assert(['active', 'suspended'].includes(status), 400, 'Invalid status');
    const user = getUser(params.id);
    assert(user, 404, 'User not found');
    assert(user.id !== admin.id, 400, 'You cannot change your own status');
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, user.id);
    if (status === 'active') db.prepare('UPDATE user_security SET block_reason=NULL,blocked_at=NULL WHERE user_id=?').run(user.id);
    audit(admin.id, 'user.status', `user:${user.id}`, { status });
    return { body: { ok: true } };
  });

  route('GET', '/api/admin/withdrawals', (ctx) => {
    requireAdmin(ctx);
    const status = ctx.url.searchParams.get('status');
    const rows = status
      ? db
          .prepare(
            `SELECT w.*, u.name, u.email FROM withdrawals w JOIN users u ON u.id = w.user_id
             WHERE w.status = ? ORDER BY w.id DESC LIMIT 200`,
          )
          .all(status)
      : db
          .prepare(
            `SELECT w.*, u.name, u.email FROM withdrawals w JOIN users u ON u.id = w.user_id
             ORDER BY w.id DESC LIMIT 200`,
          )
          .all();
    return {
      body: {
        withdrawals: rows.map((row) => ({
          id: row.id,
          user: row.name,
          email: row.email,
          method: row.method,
          account: row.account,
          amount: money(row.amount_cents),
          amountCents: row.amount_cents,
          status: row.status,
          note: row.note,
          date: row.created_at,
        })),
      },
    };
  });

  route('POST', '/api/admin/withdrawals/:id/approve', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(params.id));
    assert(row, 404, 'Withdrawal not found');
    assert(row.status === 'pending', 400, 'Only pending withdrawals can be approved');
    db.prepare("UPDATE withdrawals SET status = 'approved', reviewed_at = ?, reviewed_by = ?, note = ? WHERE id = ?").run(
      nowIso(),
      admin.id,
      clampString(ctx.body?.note, 0, 500),
      row.id,
    );
    audit(admin.id, 'withdrawal.approve', `withdrawal:${row.id}`, { amount: row.amount_cents });
    return { body: { ok: true } };
  });

  route('POST', '/api/admin/withdrawals/:id/paid', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(params.id));
    assert(row, 404, 'Withdrawal not found');
    assert(row.status === 'approved', 400, 'Approve the withdrawal before marking it paid');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE withdrawals SET status = 'paid', reviewed_at = ?, reviewed_by = ? WHERE id = ?").run(nowIso(), admin.id, row.id);
      db.prepare('UPDATE balances SET pending_cents = MAX(pending_cents - ?, 0), updated_at = ? WHERE user_id = ?').run(
        row.amount_cents,
        nowIso(),
        row.user_id,
      );
      db.prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(row.user_id, 'withdrawal_paid', -row.amount_cents, 'completed', `Payout #${row.id} paid`, 'withdrawal', row.id);
      db.exec('COMMIT');
      audit(admin.id, 'withdrawal.paid', `withdrawal:${row.id}`, { amount: row.amount_cents });
      return { body: { ok: true } };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });

  route('POST', '/api/admin/withdrawals/:id/reject', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(Number(params.id));
    assert(row, 404, 'Withdrawal not found');
    assert(['pending', 'approved'].includes(row.status), 400, 'This withdrawal cannot be rejected');
    const note = clampString(ctx.body?.note, 0, 500);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE withdrawals SET status = 'rejected', reviewed_at = ?, reviewed_by = ?, note = ? WHERE id = ?").run(
        nowIso(),
        admin.id,
        note,
        row.id,
      );
      db.prepare(
        'UPDATE balances SET pending_cents = MAX(pending_cents - ?, 0), available_cents = available_cents + ?, updated_at = ? WHERE user_id = ?',
      ).run(row.amount_cents, row.amount_cents, nowIso(), row.user_id);
      db.prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(row.user_id, 'withdrawal_refund', row.amount_cents, 'completed', `Payout #${row.id} rejected`, 'withdrawal', row.id);
      db.exec('COMMIT');
      audit(admin.id, 'withdrawal.reject', `withdrawal:${row.id}`, { amount: row.amount_cents, note });
      return { body: { ok: true } };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });

  route('GET', '/api/admin/completions', (ctx) => {
    requireAdmin(ctx);
    const status = ctx.url.searchParams.get('status');
    const rows = status
      ? db
          .prepare(
            `SELECT c.*, u.name, u.email, o.title, o.provider FROM completions c
             JOIN users u ON u.id = c.user_id JOIN offers o ON o.id = c.offer_id
             WHERE c.status = ? ORDER BY c.id DESC LIMIT 200`,
          )
          .all(status)
      : db
          .prepare(
            `SELECT c.*, u.name, u.email, o.title, o.provider FROM completions c
             JOIN users u ON u.id = c.user_id JOIN offers o ON o.id = c.offer_id
             ORDER BY c.id DESC LIMIT 200`,
          )
          .all();
    return {
      body: {
        completions: rows.map((row) => ({
          id: row.id,
          user: row.name,
          email: row.email,
          offer: row.title,
          provider: row.provider,
          reward: money(row.reward_cents),
          rewardCents: row.reward_cents,
          status: row.status,
          date: row.created_at,
        })),
      },
    };
  });

  route('POST', '/api/admin/completions/:id/approve', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db
      .prepare('SELECT c.*, o.title FROM completions c JOIN offers o ON o.id = c.offer_id WHERE c.id = ?')
      .get(Number(params.id));
    assert(row, 404, 'Completion not found');
    assert(row.status === 'pending', 400, 'Only pending completions can be approved');
    const stamp = nowIso();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE completions SET status = 'approved', reviewed_at = ?, reviewed_by = ? WHERE id = ?").run(stamp, admin.id, row.id);
      db.prepare(
        'UPDATE balances SET available_cents = available_cents + ?, lifetime_cents = lifetime_cents + ?, updated_at = ? WHERE user_id = ?',
      ).run(row.reward_cents, row.reward_cents, stamp, row.user_id);
      db.prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(row.user_id, 'offer_reward', row.reward_cents, 'completed', `Offer reward: ${row.title}`, 'completion', row.id);

      const earner = getUser(row.user_id);
      if (earner?.referred_by) {
        const rate = Number(getSetting('referral_rate', '0.05'));
        const commission = Math.floor(row.reward_cents * rate);
        if (commission > 0) {
          db.prepare(
            'UPDATE balances SET available_cents = available_cents + ?, referral_cents = referral_cents + ?, updated_at = ? WHERE user_id = ?',
          ).run(commission, commission, stamp, earner.referred_by);
          db.prepare(
            'INSERT INTO referral_earnings (user_id, from_user_id, completion_id, amount_cents) VALUES (?, ?, ?, ?)',
          ).run(earner.referred_by, row.user_id, row.id, commission);
          db.prepare(
            'INSERT INTO transactions (user_id, type, amount_cents, status, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          ).run(earner.referred_by, 'referral_commission', commission, 'completed', 'Referral commission', 'completion', row.id);
        }
      }
      db.exec('COMMIT');
      audit(admin.id, 'completion.approve', `completion:${row.id}`, { reward: row.reward_cents });
      return { body: { ok: true } };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });

  route('POST', '/api/admin/completions/:id/reject', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db.prepare('SELECT * FROM completions WHERE id = ?').get(Number(params.id));
    assert(row, 404, 'Completion not found');
    assert(row.status === 'pending', 400, 'Only pending completions can be rejected');
    db.prepare("UPDATE completions SET status = 'rejected', reviewed_at = ?, reviewed_by = ?, note = ? WHERE id = ?").run(
      nowIso(),
      admin.id,
      clampString(ctx.body?.note, 0, 500),
      row.id,
    );
    audit(admin.id, 'completion.reject', `completion:${row.id}`);
    return { body: { ok: true } };
  });

  route('GET', '/api/admin/offers', (ctx) => {
    requireAdmin(ctx);
    const rows = db
      .prepare(
        `SELECT o.*, (SELECT COUNT(*) FROM completions c WHERE c.offer_id = o.id) AS completions
         FROM offers o ORDER BY o.id DESC LIMIT 200`,
      )
      .all();
    return {
      body: {
        offers: rows.map((row) => ({
          ...offerOut(row),
          status: row.status,
          url: row.url || null,
          createdAt: row.created_at,
        })),
      },
    };
  });

  route('POST', '/api/admin/offers', (ctx) => {
    const admin = requireAdmin(ctx);
    const body = ctx.body || {};
    const title = clampString(body.title, 3, 120);
    const provider = clampString(body.provider, 2, 80);
    const category = ['apps', 'games', 'surveys'].includes(body.category) ? body.category : 'apps';
    const reward = Number(body.rewardCents);
    assert(title, 400, 'Enter an offer title');
    assert(provider, 400, 'Enter the provider name');
    assert(Number.isInteger(reward) && reward > 0, 400, 'Enter a reward in cents');
    let slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'offer';
    if (db.prepare('SELECT 1 FROM offers WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const info = db
      .prepare('INSERT INTO offers (slug, title, provider, category, reward_cents, description, url) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(slug, title, provider, category, reward, clampString(body.description, 0, 1000), clampString(body.url, 0, 500));
    audit(admin.id, 'offer.create', `offer:${Number(info.lastInsertRowid)}`);
    return { status: 201, body: { id: Number(info.lastInsertRowid) } };
  });

  route('PATCH', '/api/admin/offers/:id', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(Number(params.id));
    assert(offer, 404, 'Offer not found');
    const body = ctx.body || {};
    const status = body.status && ['active', 'paused', 'archived'].includes(body.status) ? body.status : offer.status;
    const title = body.title === undefined ? offer.title : clampString(body.title, 3, 120);
    const reward = body.rewardCents === undefined ? offer.reward_cents : Number(body.rewardCents);
    assert(title, 400, 'Invalid title');
    assert(Number.isInteger(reward) && reward > 0, 400, 'Invalid reward');
    db.prepare('UPDATE offers SET title = ?, reward_cents = ?, status = ? WHERE id = ?').run(title, reward, status, offer.id);
    audit(admin.id, 'offer.update', `offer:${offer.id}`, { status, reward });
    return { body: { ok: true } };
  });

  route('GET', '/api/admin/offerwalls', (ctx) => {
    requireAdmin(ctx);
    const rows = db.prepare('SELECT * FROM offerwall_providers ORDER BY sort_order ASC, id ASC').all();
    return {
      body: {
        offerwalls: rows.map((row) => offerwallAdmin(row, ctx)),
        types: OFFERWALL_TYPES,
        presets: OFFERWALL_DEFAULTS,
      },
    };
  });

  route('POST', '/api/admin/offerwalls', (ctx) => {
    const admin = requireAdmin(ctx);
    const body = ctx.body || {};
    const type = OFFERWALL_TYPES.includes(body.type) ? body.type : 'custom';
    const defaults = OFFERWALL_DEFAULTS[type];
    const name = clampString(body.name || defaults.name, 2, 80);
    assert(name, 400, 'Enter a provider name', 'invalid_name');
    const pointsPerUsd =
      body.pointsPerUsd === undefined || body.pointsPerUsd === '' ? 100 : Number(body.pointsPerUsd);
    assert(Number.isFinite(pointsPerUsd) && pointsPerUsd > 0, 400, 'Points per $1 must be greater than 0', 'invalid_rate');
    const rewardUnit = body.rewardUnit === undefined ? 'points' : body.rewardUnit;
    assert(['points', 'usd', 'cents'].includes(rewardUnit), 400, 'Choose a valid reward unit', 'invalid_unit');
    const accent = body.accent === undefined ? defaults.accent : body.accent;
    assert(['', 'green', 'orange'].includes(accent), 400, 'Choose a valid card accent', 'invalid_accent');
    const enabled = body.enabled === undefined ? 1 : body.enabled ? 1 : 0;
    const sortOrder = body.sortOrder === undefined ? 0 : Number(body.sortOrder);
    assert(Number.isInteger(sortOrder), 400, 'Sort order must be a whole number', 'invalid_sort');

    const row = {
      type,
      name,
      app_id: textOrNull(body.appId, 200),
      api_token: textOrNull(body.apiToken, 500),
      secret: textOrNull(body.secret, 500),
      wall_url: textOrNull(body.wallUrl, 1000),
      icon: textOrNull(body.icon, 8) || defaults.icon,
      accent,
      description: textOrNull(body.description, 500) || defaults.description,
      tag: textOrNull(body.tag, 40) || defaults.tag,
      badge: textOrNull(body.badge, 40) || defaults.badge,
      enabled,
      sort_order: sortOrder,
      points_per_usd: pointsPerUsd,
      reward_unit: rewardUnit,
    };
    validateOfferwallConfig(row);

    let slug = String(body.slug || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'offerwall';
    while (db.prepare('SELECT 1 FROM offerwall_providers WHERE slug = ?').get(slug)) {
      slug = `${slug.slice(0, 43)}-${crypto.randomBytes(2).toString('hex')}`;
    }
    const callbackToken = randomToken(24);
    const stamp = nowIso();
    const info = db
      .prepare(
        `INSERT INTO offerwall_providers
         (slug, name, type, app_id, api_token, secret, callback_token, wall_url, icon, accent, description, tag, badge, enabled, sort_order, points_per_usd, reward_unit, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        slug,
        row.name,
        row.type,
        row.app_id,
        row.api_token,
        row.secret,
        callbackToken,
        row.wall_url,
        row.icon,
        row.accent,
        row.description,
        row.tag,
        row.badge,
        row.enabled,
        row.sort_order,
        row.points_per_usd,
        row.reward_unit,
        stamp,
        stamp,
      );
    const saved = db.prepare('SELECT * FROM offerwall_providers WHERE id = ?').get(Number(info.lastInsertRowid));
    audit(admin.id, 'offerwall.create', `offerwall:${saved.id}`, { type: saved.type, slug: saved.slug });
    return { status: 201, body: { id: saved.id, provider: offerwallAdmin(saved, ctx) } };
  });

  route('PATCH', '/api/admin/offerwalls/:id', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const row = db.prepare('SELECT * FROM offerwall_providers WHERE id = ?').get(Number(params.id));
    assert(row, 404, 'Offerwall provider not found', 'not_found');
    const body = ctx.body || {};
    const next = { ...row };
    if (body.type !== undefined) {
      assert(OFFERWALL_TYPES.includes(body.type), 400, 'Choose a valid offerwall provider type', 'invalid_provider');
      next.type = body.type;
    }
    if (body.name !== undefined) {
      const name = clampString(body.name, 2, 80);
      assert(name, 400, 'Enter a provider name', 'invalid_name');
      next.name = name;
    }
    if (body.appId !== undefined) next.app_id = textOrNull(body.appId, 200);
    if (body.wallUrl !== undefined) next.wall_url = textOrNull(body.wallUrl, 1000);
    if (body.pointsPerUsd !== undefined) {
      const pointsPerUsd = body.pointsPerUsd === '' ? NaN : Number(body.pointsPerUsd);
      assert(Number.isFinite(pointsPerUsd) && pointsPerUsd > 0, 400, 'Points per $1 must be greater than 0', 'invalid_rate');
      next.points_per_usd = pointsPerUsd;
    }
    if (body.rewardUnit !== undefined) {
      assert(['points', 'usd', 'cents'].includes(body.rewardUnit), 400, 'Choose a valid reward unit', 'invalid_unit');
      next.reward_unit = body.rewardUnit;
    }
    if (body.description !== undefined) next.description = textOrNull(body.description, 500);
    if (body.tag !== undefined) next.tag = textOrNull(body.tag, 40);
    if (body.badge !== undefined) next.badge = textOrNull(body.badge, 40);
    if (body.icon !== undefined) next.icon = textOrNull(body.icon, 8);
    if (body.accent !== undefined) {
      assert(['', 'green', 'orange'].includes(body.accent), 400, 'Choose a valid card accent', 'invalid_accent');
      next.accent = body.accent;
    }
    if (body.enabled !== undefined) next.enabled = body.enabled ? 1 : 0;
    if (body.sortOrder !== undefined) {
      const sortOrder = Number(body.sortOrder);
      assert(Number.isInteger(sortOrder), 400, 'Sort order must be a whole number', 'invalid_sort');
      next.sort_order = sortOrder;
    }
    if (typeof body.apiToken === 'string' && body.apiToken.trim()) next.api_token = body.apiToken.trim().slice(0, 500);
    if (typeof body.secret === 'string' && body.secret.trim()) next.secret = body.secret.trim().slice(0, 500);
    if (body.clearApiToken === true) next.api_token = null;
    if (body.clearSecret === true) next.secret = null;
    validateOfferwallConfig(next);

    const stamp = nowIso();
    db.prepare(
      `UPDATE offerwall_providers SET
         name = ?, type = ?, app_id = ?, api_token = ?, secret = ?, wall_url = ?, icon = ?, accent = ?,
         description = ?, tag = ?, badge = ?, enabled = ?, sort_order = ?, points_per_usd = ?, reward_unit = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      next.name,
      next.type,
      next.app_id,
      next.api_token,
      next.secret,
      next.wall_url,
      next.icon,
      next.accent,
      next.description,
      next.tag,
      next.badge,
      next.enabled,
      next.sort_order,
      next.points_per_usd,
      next.reward_unit,
      stamp,
      row.id,
    );
    const saved = db.prepare('SELECT * FROM offerwall_providers WHERE id = ?').get(row.id);
    audit(admin.id, 'offerwall.update', `offerwall:${row.id}`, { enabled: Boolean(saved.enabled), type: saved.type });
    return { body: { ok: true, provider: offerwallAdmin(saved, ctx) } };
  });

  route('GET', '/api/admin/tickets', (ctx) => {
    requireAdmin(ctx);
    const rows = db
      .prepare(
        `SELECT t.*, u.name, u.email FROM tickets t JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT 200`,
      )
      .all();
    return { body: { tickets: rows } };
  });

  route('POST', '/api/admin/tickets/:id/close', (ctx, params) => {
    const admin = requireAdmin(ctx);
    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(params.id));
    assert(ticket, 404, 'Ticket not found');
    db.prepare("UPDATE tickets SET status = 'closed' WHERE id = ?").run(ticket.id);
    audit(admin.id, 'ticket.close', `ticket:${ticket.id}`);
    return { body: { ok: true } };
  });

  return { routes, resolveSession, enforceMember: security.enforce };
}
