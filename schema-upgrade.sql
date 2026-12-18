-- ERU Hub v3 additive platform foundation
-- Apply once to the existing D1 database AFTER taking a backup.
-- This migration intentionally does not alter or delete existing tables or rows.
-- Existing source-of-truth tables (users, sessions, otps, bans, messages,
-- announcements, push_subs, drive_files, exam_settings, etc.) remain intact.

-- D1 enforces foreign keys for every query and migration by default.

-- Registration requests are staged here; users are created only after OTP succeeds.
CREATE TABLE IF NOT EXISTS pending_registrations (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  uni_id TEXT,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  expires_at INTEGER NOT NULL,
  resend_after INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_registrations_expiry
  ON pending_registrations(expires_at);

-- A trusted-device credential is a random server-issued token stored as a hash.
-- Do not store a raw browser fingerprint or raw IP address as a device identity.
CREATE TABLE IF NOT EXISTS trusted_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'جهاز موثوق',
  ua_hash TEXT,
  first_ip_hash TEXT,
  last_ip_hash TEXT,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user
  ON trusted_devices(user_id, revoked_at, expires_at);

-- Link sessions created from a trusted device so revoking that device also
-- terminates its active sessions without logging out the user's other devices.
CREATE TABLE IF NOT EXISTS session_device_links (
  session_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  device_id INTEGER NOT NULL REFERENCES trusted_devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_device_links_device
  ON session_device_links(device_id);

-- Associate each push subscription with the trusted device that registered it.
-- Revoking a device can then remove only that device's server-side push endpoint.
CREATE TABLE IF NOT EXISTS push_device_links (
  endpoint TEXT PRIMARY KEY REFERENCES push_subs(endpoint) ON DELETE CASCADE,
  device_id INTEGER NOT NULL REFERENCES trusted_devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_device_links_device ON push_device_links(device_id);


-- Additional verification challenges are bound to the user and attempted device.
CREATE TABLE IF NOT EXISTS auth_challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  challenge_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token_hash TEXT,
  ip_hash TEXT,
  ua_hash TEXT,
  purpose TEXT NOT NULL CHECK (purpose IN ('new_device','sensitive_action')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry
  ON auth_challenges(expires_at, consumed_at);

-- Per-user profile and direct-message privacy controls.
CREATE TABLE IF NOT EXISTS user_privacy_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_uni_id INTEGER NOT NULL DEFAULT 0 CHECK (show_uni_id IN (0,1)),
  profile_visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (profile_visibility IN ('public','private')),
  dm_policy TEXT NOT NULL DEFAULT 'requests'
    CHECK (dm_policy IN ('everyone','requests','closed')),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  wall_enabled INTEGER NOT NULL DEFAULT 1 CHECK (wall_enabled IN (0,1)),
  dm_enabled INTEGER NOT NULL DEFAULT 1 CHECK (dm_enabled IN (0,1)),
  news_drive_enabled INTEGER NOT NULL DEFAULT 1 CHECK (news_drive_enabled IN (0,1)),
  updated_at INTEGER NOT NULL
);

-- Direct-message conversations support requests, acceptance, rejection and expiry.
CREATE TABLE IF NOT EXISTS dm_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_low_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'request'
    CHECK (status IN ('request','accepted','rejected','blocked','closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  accepted_at INTEGER,
  rejected_at INTEGER,
  last_message_at INTEGER,
  CHECK (user_low_id < user_high_id)
);
CREATE INDEX IF NOT EXISTS idx_dm_conversations_status
  ON dm_conversations(status, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dm_active_pair
  ON dm_conversations(user_low_id,user_high_id)
  WHERE status IN ('request','accepted');

CREATE TABLE IF NOT EXISTS dm_members (
  conversation_id INTEGER NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member')),
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','accepted','rejected','left')),
  last_read_at INTEGER,
  last_delivered_at INTEGER,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_dm_members_user
  ON dm_members(user_id, state, conversation_id);

CREATE TABLE IF NOT EXISTS upload_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('r2','drive')),
  storage_key TEXT NOT NULL,
  original_name TEXT NOT NULL,
  detected_mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL,
  scan_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (scan_status IN ('pending','clean','rejected','failed')),
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE(storage_provider, storage_key)
);
CREATE INDEX IF NOT EXISTS idx_upload_assets_owner
  ON upload_assets(owner_user_id, created_at);

CREATE TABLE IF NOT EXISTS dm_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '',
  asset_id INTEGER REFERENCES upload_assets(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  read_at INTEGER,
  expires_at INTEGER,
  deleted_at INTEGER,
  CHECK (length(body) <= 4000)
);
CREATE INDEX IF NOT EXISTS idx_dm_messages_conversation
  ON dm_messages(conversation_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_dm_messages_expiry
  ON dm_messages(expires_at) WHERE expires_at IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS dm_message_reactions (
  message_id INTEGER NOT NULL REFERENCES dm_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CHECK (blocker_user_id <> blocked_user_id)
);

-- A report is the only event that creates a review snapshot; keep it bounded
-- and limit the snapshot to relevant context instead of collecting private chats.
CREATE TABLE IF NOT EXISTS dm_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
  reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id INTEGER REFERENCES dm_messages(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','reviewing','resolved','dismissed')),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_dm_reports_status
  ON dm_reports(status, created_at);

-- Identity bans use keyed hashes of normalized identifiers, not raw emails/IDs.
CREATE TABLE IF NOT EXISTS identity_bans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  identifier_type TEXT NOT NULL
    CHECK (identifier_type IN ('email','university_id','device_token')),
  identifier_hash TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_identity_bans_active_unique
  ON identity_bans(identifier_type, identifier_hash) WHERE active=1;
CREATE INDEX IF NOT EXISTS idx_identity_bans_lookup
  ON identity_bans(identifier_type, identifier_hash, active);

CREATE TABLE IF NOT EXISTS ban_appeals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ban_appeals_status
  ON ban_appeals(status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ban_appeals_pending_user
  ON ban_appeals(user_id) WHERE status='pending' AND user_id IS NOT NULL;

-- Durable in-app notification history is the source of truth; Push is delivery only.
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  payload_json TEXT,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  UNIQUE(user_id, kind, payload_json)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(user_id, read_at, created_at DESC);

-- Owner-only security telemetry. Store hashes and bounded metadata, not secrets or
-- arbitrary request bodies. Country/region are optional Cloudflare-derived context.
CREATE TABLE IF NOT EXISTS security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low','medium','high','critical')),
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ip_hash TEXT,
  country TEXT,
  region TEXT,
  ua_hash TEXT,
  path TEXT,
  request_id TEXT,
  payload_hash TEXT,
  details_json TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_security_events_created
  ON security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_severity
  ON security_events(severity, reviewed_at, created_at DESC);

-- Track Drive administration actions separately from externally detected changes.
CREATE TABLE IF NOT EXISTS drive_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('upload','create_folder','rename','move','delete')),
  file_id TEXT,
  parent_id TEXT,
  item_name TEXT,
  result TEXT NOT NULL DEFAULT 'success',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drive_audit_created
  ON drive_audit(created_at DESC);


-- Six-digit university IDs must be unique for new and pending accounts.
-- Before applying this migration to a database with existing users, run:
-- SELECT uni_id, COUNT(*) FROM users WHERE uni_id GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]' GROUP BY uni_id HAVING COUNT(*) > 1;
-- Resolve any returned duplicates before creating the unique index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_uni_id_six_unique
  ON users(uni_id)
  WHERE length(uni_id)=6 AND uni_id GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]';
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_registrations_uni_id_six_unique
  ON pending_registrations(uni_id)
  WHERE length(uni_id)=6 AND uni_id GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]';

-- Upgrade existing unread messages to read-relative expiry. Unread messages
-- remain until the recipient opens them; read messages expire 24 hours later.
UPDATE dm_messages SET expires_at=read_at+86400000
  WHERE read_at IS NOT NULL AND deleted_at IS NULL;
UPDATE dm_messages SET expires_at=NULL
  WHERE read_at IS NULL AND deleted_at IS NULL;

-- Student-submitted university-ID ownership disputes. The full ID is visible only to the owner endpoint.
CREATE TABLE IF NOT EXISTS uni_id_disputes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uni_id TEXT NOT NULL CHECK (length(uni_id)=6 AND uni_id NOT GLOB '*[^0-9]*'),
  uni_id_hash TEXT NOT NULL,
  reporter_email TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 20 AND 1000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','resolved','dismissed')),
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_uni_id_disputes_status ON uni_id_disputes(status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_uni_id_disputes_open_id ON uni_id_disputes(uni_id_hash) WHERE status IN ('pending','reviewing');

-- Facebook Graph API does not provide an explicit email_verified claim.
-- Keep the OAuth identity pending until the user proves mailbox ownership via ERU OTP.
CREATE TABLE IF NOT EXISTS oauth_pending (
  token_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider='facebook'),
  provider_id TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  picture TEXT NOT NULL DEFAULT '',
  next TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_pending_expiry ON oauth_pending(expires_at);
