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
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const WITHDRAW_METHODS = ['paypal', 'bitcoin', 'bank', 'giftcard'];

export function createApi(db) {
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

  const requireUser = (ctx) => {
    assert(ctx.user, 401, 'Please sign in to continue', 'unauthenticated');
    return ctx.user;
  };
  const requireAdmin = (ctx) => {
    const user = requireUser(ctx);
    assert(user.role === 'admin', 403, 'Administrator access required', 'forbidden');
    return user;
  };

  function createSession(userId, ctx) {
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
      serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_DAYS * 86400, secure: ctx.secure, sameSite: 'None' }),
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
      .prepare("SELECT COUNT(*) AS c FROM completions WHERE user_id = ? AND status = 'approved'")
      .get(user.id).c;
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
      minWithdrawalCents: Number(getSetting('min_withdrawal_cents', '500')),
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

    createSession(userId, ctx);
    audit(userId, 'user.register', `user:${userId}`, { referredBy: referrer?.id ?? null });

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
    assert(user.status === 'active', 403, 'This account is suspended. Contact support.', 'suspended');
    createSession(user.id, ctx);
    return { body: { user: publicUser(user), balance: getBalance(user.id) } };
  });

  route('POST', '/api/auth/logout', (ctx) => {
    const cookies = ctx.cookies || {};
    if (cookies[SESSION_COOKIE]) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(cookies[SESSION_COOKIE]));
    }
    ctx.setCookie(serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure: ctx.secure, sameSite: 'None' }));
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

  route('GET', '/api/activity', (ctx) => {
    const user = requireUser(ctx);
    const limit = Math.min(Math.max(Number(ctx.url.searchParams.get('limit') || 8), 1), 50);
    const rows = db
      .prepare(
        `SELECT c.id, c.status, c.reward_cents, c.created_at, o.title, o.provider
         FROM completions c JOIN offers o ON o.id = c.offer_id
         WHERE c.user_id = ? ORDER BY c.id DESC LIMIT ?`,
      )
      .all(user.id, limit);
    return {
      body: {
        activity: rows.map((row) => ({
          id: row.id,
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

  /* ------------------------------------------------------------ withdrawals */

  route('GET', '/api/withdrawals', (ctx) => {
    const user = requireUser(ctx);
    const rows = db
      .prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50')
      .all(user.id);
    return {
      body: {
        withdrawals: rows.map((row) => ({
          id: row.id,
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

  route('POST', '/api/withdrawals', (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body || {};
    const method = String(body.method || '').toLowerCase();
    const account = clampString(body.account, 3, 200);
    const amount = Number(body.amountCents);
    const min = Number(getSetting('min_withdrawal_cents', '500'));
    const maxPending = Number(getSetting('max_pending_withdrawals', '1'));

    assert(WITHDRAW_METHODS.includes(method), 400, 'Choose a valid payout method', 'invalid_method');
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

  return { routes, resolveSession };
}
