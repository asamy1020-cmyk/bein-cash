import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, makeReferralCode } from './lib.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'data');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  country TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  referral_code TEXT NOT NULL UNIQUE,
  referred_by INTEGER REFERENCES users(id),
  prefs TEXT NOT NULL DEFAULT '{"emailNotifications":true,"offerAlerts":true,"weeklySummary":false}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS balances (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  available_cents INTEGER NOT NULL DEFAULT 0,
  pending_cents INTEGER NOT NULL DEFAULT 0,
  lifetime_cents INTEGER NOT NULL DEFAULT 0,
  referral_cents INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS user_ips (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  PRIMARY KEY (user_id, ip)
);
CREATE TABLE IF NOT EXISTS user_security (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  registration_ip TEXT
);

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  provider TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'apps',
  reward_cents INTEGER NOT NULL,
  description TEXT,
  url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id INTEGER NOT NULL REFERENCES offers(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reward_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_completions_user ON completions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_completions_status ON completions(status, created_at);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  account TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  reviewed_by INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status, created_at);
CREATE INDEX IF NOT EXISTS idx_withdrawals_account ON withdrawals(method, account, status);

CREATE TABLE IF NOT EXISTS payout_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  method TEXT NOT NULL,
  account TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  transfer_reference TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payout_batch_items (
  withdrawal_id INTEGER PRIMARY KEY REFERENCES withdrawals(id),
  batch_id INTEGER NOT NULL REFERENCES payout_batches(id)
);

CREATE TABLE IF NOT EXISTS withdrawal_methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  account_label TEXT NOT NULL DEFAULT 'Payment account',
  account_placeholder TEXT,
  icon TEXT,
  min_cents INTEGER NOT NULL DEFAULT 10,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_withdrawal_methods_visible ON withdrawal_methods(enabled, sort_order, id);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  description TEXT,
  ref_type TEXT,
  ref_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS referral_earnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_user_id INTEGER NOT NULL REFERENCES users(id),
  completion_id INTEGER,
  amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_referral_user ON referral_earnings(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS offerwall_providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom',
  app_id TEXT,
  api_token TEXT,
  secret TEXT,
  callback_token TEXT NOT NULL,
  wall_url TEXT,
  icon TEXT,
  accent TEXT NOT NULL DEFAULT '',
  description TEXT,
  tag TEXT,
  badge TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  points_per_usd REAL NOT NULL DEFAULT 100,
  reward_unit TEXT NOT NULL DEFAULT 'points' CHECK (reward_unit IN ('points','usd','cents')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS offerwall_conversions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER NOT NULL REFERENCES offerwall_providers(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL,
  provider_reward REAL NOT NULL,
  reward_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'credited' CHECK (status IN ('credited','reversed')),
  offer_name TEXT,
  raw_payload TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider_id, transaction_id)
);
CREATE INDEX IF NOT EXISTS idx_offerwall_conv_user ON offerwall_conversions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target TEXT,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const OFFERS = [
  ['mini-games-ios-us', 'Mini Games - iOS - US', 'AdsWedMedia', 'games', 140, 'Install and play a mini game on iOS to earn the reward.'],
  ['pogo-ios-us', 'Pogo - iOS, US', 'AdsWedMedia', 'apps', 190, 'Try the Pogo app and complete the required steps.'],
  ['magic-tiles-3', 'Magic Tiles 3', 'Upwall', 'games', 100, 'Reach the required level in Magic Tiles 3.'],
  ['cash-advance-credit', 'Cash Advance & Credit - US', 'AdsWedMedia', 'apps', 88, 'Register and complete the verification steps for this finance app.'],
  ['pampers-registration', 'Pampers Registration', 'Gemiad', 'surveys', 22, 'Complete the Pampers registration survey.'],
  ['my-lines-calendar', 'My Lines Calendar', 'Gemiad', 'apps', 25, 'Install the calendar app and open it once.'],
  ['emily-ai-chat', 'Emily: AI Girlfriend Chat', 'Gemiad', 'apps', 36, 'Install the app and complete the onboarding flow.'],
  ['tiles-hop-ios', 'Tiles Hop - iOS - US', 'AdsWedMedia', 'games', 50, 'Play Tiles Hop and reach the target level.'],
  ['us-nielsen-install', 'US Nielsen: Install', 'AdsWedMedia', 'surveys', 78, 'Install the Nielsen panel app and keep it active for the required period.'],
];

const SETTINGS = {
  min_withdrawal_cents: '10',
  referral_rate: '0.05',
  max_pending_withdrawals: '1',
  site_name: 'bein cash',
  maintenance: 'false',
};

export async function openDb() {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = process.env.DB_PATH || path.join(dataDir, 'bein-cash.db');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  migrateWithdrawals(db);
  removeRetiredIpChecks(db);
  await seed(db);
  return db;
}

export function removeRetiredIpChecks(db) {
  const historyColumns = db.prepare('PRAGMA table_info(user_ips)').all().map((row) => row.name);
  const registrationColumns = db.prepare('PRAGMA table_info(user_security)').all().map((row) => row.name);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (registrationColumns.includes('block_reason')) {
      // Restore only suspensions from the retired automatic checks, preserving later manual decisions.
      db.exec(`UPDATE users SET status='active' WHERE status='suspended' AND id IN (
        SELECT s.user_id FROM user_security s WHERE s.block_reason IN ('high_ip_risk','vpn_detected')
        AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.target='user:'||s.user_id
          AND a.action='user.status' AND datetime(a.created_at)>=datetime(s.blocked_at)))`);
    }
    for (const column of ['risk_score', 'vpn', 'proxy', 'tor', 'country', 'isp', 'checked_at']) {
      if (historyColumns.includes(column)) db.exec(`ALTER TABLE user_ips DROP COLUMN ${column}`);
    }
    for (const column of ['block_reason', 'blocked_at']) {
      if (registrationColumns.includes(column)) db.exec(`ALTER TABLE user_security DROP COLUMN ${column}`);
    }
    db.prepare("DELETE FROM settings WHERE key IN ('ipqs_enabled','ipqs_block_vpn','ipqs_risk_threshold')").run();
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

function migrateWithdrawals(db) {
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'withdrawals'").get();
  if (!table?.sql || !/CHECK\s*\(\s*method\s+IN/i.test(table.sql)) return;
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec(`
      BEGIN;
      CREATE TABLE withdrawals_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        method TEXT NOT NULL,
        account TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        reviewed_at TEXT,
        reviewed_by INTEGER REFERENCES users(id)
      );
      INSERT INTO withdrawals_migrated (id, user_id, method, account, amount_cents, status, note, created_at, reviewed_at, reviewed_by)
        SELECT id, user_id, method, account, amount_cents, status, note, created_at, reviewed_at, reviewed_by FROM withdrawals;
      DROP TABLE withdrawals;
      ALTER TABLE withdrawals_migrated RENAME TO withdrawals;
      CREATE INDEX idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
      CREATE INDEX idx_withdrawals_status ON withdrawals(status, created_at);
      CREATE INDEX idx_withdrawals_account ON withdrawals(method, account, status);
      COMMIT;
    `);
  } catch (error) {
    try { db.exec('ROLLBACK;'); } catch { /* preserve the original migration error */ }
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

async function seed(db) {
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(SETTINGS)) insertSetting.run(key, value);

  const withdrawalMethods = [
    ['paypal', 'PayPal', 'Receive your payout at a PayPal email address.', 'PayPal email', 'you@example.com', '▣', 10, 1, 10],
    ['bitcoin', 'Bitcoin', 'Receive your payout at a Bitcoin wallet address.', 'Bitcoin wallet address', 'bc1… or wallet address', '₿', 10, 1, 20],
    ['bank', 'Bank transfer', 'Receive your payout in a bank account.', 'Bank account details', 'Account name, IBAN, or account number', '▤', 10, 1, 30],
    ['giftcard', 'Gift card', 'Receive a digital gift card by email.', 'Gift card email', 'you@example.com', '▤', 10, 1, 40],
  ];
  const insertWithdrawalMethod = db.prepare(
    `INSERT OR IGNORE INTO withdrawal_methods
      (slug, name, description, account_label, account_placeholder, icon, min_cents, enabled, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const method of withdrawalMethods) insertWithdrawalMethod.run(...method);

  // One-time requested reset. Later administrator edits must survive restarts.
  if (!db.prepare('SELECT 1 FROM settings WHERE key = ?').get('payout_minimum_10c_v1')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE settings SET value = ? WHERE key = ?').run('10', 'min_withdrawal_cents');
      db.prepare('UPDATE withdrawal_methods SET min_cents = 10').run();
      insertSetting.run('payout_minimum_10c_v1', 'done');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  const offerCount = db.prepare('SELECT COUNT(*) AS c FROM offers').get().c;
  if (!offerCount) {
    const insertOffer = db.prepare(
      'INSERT INTO offers (slug, title, provider, category, reward_cents, description, url) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const offer of OFFERS) insertOffer.run(...offer, null);
  }

  const adminCount = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c;
  if (!adminCount) {
    const email = (process.env.ADMIN_EMAIL || 'admin@beincash.local').toLowerCase();
    const password = process.env.ADMIN_PASSWORD || 'Admin#12345';
    const hash = await hashPassword(password);
    let code;
    do {
      code = makeReferralCode();
    } while (db.prepare('SELECT 1 FROM users WHERE referral_code = ?').get(code));
    const info = db
      .prepare('INSERT INTO users (email, password_hash, name, role, referral_code) VALUES (?, ?, ?, ?, ?)')
      .run(email, hash, 'Administrator', 'admin', code);
    db.prepare('INSERT INTO balances (user_id) VALUES (?)').run(Number(info.lastInsertRowid));
    console.log(`[seed] admin account created: ${email} (set ADMIN_PASSWORD in production)`);
  }
}
