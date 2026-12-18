const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const TAGS = ['idea', 'complaint', 'question', 'opinion'];
const TAG_LABEL = { idea: '💡 اقتراح', complaint: '⚠️ شكوى', question: '❓ سؤال', opinion: '💬 رأي' };
const ANON_AVATARS = ['🦊', '🐼', '🦁', '🐯', '🐨', '🐸', '🦉', '🐙', '🦄', '🐬', '🦋', '🐧', '🦅', '🐢', '🐝', '🦔'];
const REASONS = ['abuse', 'spam', 'personal', 'other'];
const REASON_LABEL = { abuse: 'إساءة', spam: 'سبام', personal: 'بيانات شخصية', other: 'سبب تاني' };
const PROGRESS = ['studying', 'done', 'declined'];
const TOPICS = ['news', 'drive', 'replies', 'dm'];

const LIM = {
  body: 600, name: 40, bio: 160, page: 15,
  postsPer10m: 4, postsPerDay: 20, repliesPer10m: 12, repliesPerDay: 80,
  reportsPerDay: 30, autoHide: 3, reactPerMin: 60,
  otpTtl: 10 * 60e3, otpTries: 5, sessionDays: 45,
  avatarBytes: 90 * 1024
};

/* words / patterns that send a reply to manual review (they never block anything by themselves) */
const BAD = /(fuck|shit|bitch|asshole|bastard|slut|whore|dick|pussy|كلب|كلاب|حمار|حمير|غبي|غبية|زبالة|حقير|حقيرة|وسخ|وسخة|منيك|متناك|شرموط|عرص|خول|ابن ال[كمق]|ياابن|يا ابن)/i;
const LINK = /(https?:\/\/|www\.|t\.me\/|wa\.me\/|chat\.whatsapp|instagram\.com|\b[a-z0-9-]{2,}\.(com|net|org|io|me|co|xyz|info|eg|edu\.eg)\b)/i;
const RESERVED_NAME = /(إدار|ادار|مشرف|مدير|admin|moderator|support|official|عميد)/i;
const COMMON_PW = new Set(['12345678', '123456789', '1234567890', 'password', 'password1', 'qwertyui', 'qwerty123', '11111111', '00000000', 'iloveyou', 'abc12345', '987654321', 'admin123', '12341234']);

class HttpError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; }
}

/* ---------- small helpers ---------- */
const enc = new TextEncoder();
const dec = new TextDecoder();
const toInt = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
const now = () => Date.now();
function hex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
function b64u(buf) {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a;
}
const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const bin = atob(s), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
async function sha(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))).slice(0, 32); }
async function sha256hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
function randomToken(bytes = 32) { return b64u(crypto.getRandomValues(new Uint8Array(bytes))); }
function randomCode() { const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000; return String(n).padStart(6, '0'); }
function safeEq(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
function clean(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const oneLine = s => clean(s).replace(/\s+/g, ' ');
function safeJson(t) { try { return JSON.parse(t) || {}; } catch (_) { return {}; } }
const normDigits = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function needsReview(body) {
  const n = normDigits(body);
  return BAD.test(body) || LINK.test(body) || /(?:\d[\s.\-]?){9,}/.test(n);
}
const isEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s) && s.length <= 254;
function slug(s) { return String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9_.]+/g, '').replace(/^[._]+|[._]+$/g, ''); }
const isAdminRole = r => r === 'admin' || r === 'owner';
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* per-isolate limiter (extra layer, cheap) */
const bucket = new Map();
function memLimit(key, max, ms) {
  const t = Date.now(), b = bucket.get(key);
  if (!b || t - b.t > ms) { bucket.set(key, { t, n: 1 }); if (bucket.size > 5000) bucket.clear(); return true; }
  b.n++; return b.n <= max;
}

/* ---------- request context ---------- */
function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || 'https://abdallah1959.github.io').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Max-Age': '86400' };
  if (origin && (allowed.includes('*') || allowed.includes(origin))) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
async function bodyOf(c) {
  if (c._body) return c._body;
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return (c._body = {});
  const t = await c.req.text();
  if (t.length > 160000) throw new HttpError(413, 'big');
  try { c._body = JSON.parse(t || '{}') || {}; } catch (_) { throw new HttpError(400, 'bad'); }
  return c._body;
}
const siteUrl = env => (env.SITE_URL || 'https://abdallah1959.github.io/eru-hub/').replace(/\/?$/, '/');
const clientIp = c => c.req.headers.get('CF-Connecting-IP') || '0.0.0.0';
async function ipHash(c) { return sha('i:' + clientIp(c) + (c.env.HASH_SALT || 'eru-default-salt')); }

/* ---------- rate limit (D1 backed, cheap) ---------- */
async function rate(c, key, max, windowMs, code = 'slow') {
  const t = Date.now();
  // Count + insert in one atomic SQLite statement. A separate SELECT followed
  // by INSERT lets concurrent requests all observe the same remaining quota.
  const result = await c.env.DB.prepare(`
    INSERT INTO rl (k, ts)
    SELECT ?, ?
    WHERE (SELECT COUNT(*) FROM rl WHERE k=? AND ts>?) < ?
  `).bind(key, t, key, t - windowMs, max).run();

  if (!result.meta || result.meta.changes !== 1) {
    const path = new URL(c.req.url).pathname;
    if (path === '/api/auth/login') await sentinelEvent(c, 'login_rate_limited', 'high', null, { route: path });
    else if (path === '/api/auth/verify' || path === '/api/auth/resend') await sentinelEvent(c, 'otp_rate_limited', 'medium', null, { route: path });
    throw new HttpError(429, code);
  }
  if (Math.random() < 0.02) await c.env.DB.prepare('DELETE FROM rl WHERE ts<?').bind(t - 86400000).run();
}

/* ---------- Turnstile ---------- */
async function captcha(c, token) {
  const secret = c.env.TURNSTILE_SECRET;
  if (!secret) return;
  let ok = false;
  try {
    if (token && typeof token === 'string') {
      const fd = new FormData(); fd.append('secret', secret); fd.append('response', token); fd.append('remoteip', clientIp(c));
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
      ok = !!(await r.json()).success;
    }
  } catch (_) { ok = false; }
  if (!ok) {
    await sentinelEvent(c, 'captcha_failed', 'medium', null, { route: new URL(c.req.url).pathname });
    throw new HttpError(400, 'captcha');
  }
}

/* ---------- Telegram (optional alerts to the owner) ---------- */
function tg(c, text) {
  const { BOT_TOKEN, CHAT_ID } = c.env;
  if (!BOT_TOKEN || !CHAT_ID) return;
  c.ctx.waitUntil(fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT_ID, text, disable_web_page_preview: true })
  }).catch(() => {}));
}
const adminLink = c => (c.env.ADMIN_URL ? '\n\n' + c.env.ADMIN_URL : (siteUrl(c.env) + 'admin.html'));

/* ---------- e-mail (OTP codes) ---------- */
function mailHtml(title, lead, code, foot) {
  return `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#0b1535;padding:24px;font-family:Tahoma,Arial,sans-serif">
  <div style="max-width:460px;margin:0 auto;background:#16275a;border-radius:20px;padding:28px;color:#fff;text-align:center;border:1px solid #2c418a">
    <div style="font-size:34px">⭐</div>
    <h2 style="margin:6px 0 4px;font-size:20px">${escHtml(title)}</h2>
    <p style="color:#cbd6f3;line-height:1.7;margin:0 0 18px">${escHtml(lead)}</p>
    <div style="font-size:36px;letter-spacing:10px;font-weight:800;background:#0b1535;border-radius:14px;padding:14px 8px;direction:ltr;color:#fff">${escHtml(code)}</div>
    <p style="color:#9fb0dd;font-size:13px;margin:18px 0 0;line-height:1.7">${escHtml(foot)}</p>
  </div><p style="text-align:center;color:#8fa0d0;font-size:12px;margin-top:14px">ERU Student Hub</p></body></html>`;
}
async function sendMail(c, to, subject, html, text) {
  const e = c.env, provider = (e.MAIL_PROVIDER || '').toLowerCase();
  if (provider === 'log') { (globalThis.__mailbox = globalThis.__mailbox || []).push({ to, subject, html, text }); return; }
  let res;
  try {
    if (provider === 'gas') {
      res = await fetch(e.MAIL_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ secret: e.MAIL_SECRET, to, subject, html, text, name: 'ERU Hub' }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) throw new Error('gas ' + (j.error || res.status));
      return;
    }
    if (provider === 'brevo') {
      res = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': e.MAIL_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: 'ERU Hub', email: e.MAIL_FROM }, to: [{ email: to }], subject, htmlContent: html, textContent: text }) });
    } else if (provider === 'resend') {
      res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + e.MAIL_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: e.MAIL_FROM, to: [to], subject, html, text }) });
    } else throw new HttpError(503, 'mail_unconfigured');
    if (!res.ok) throw new Error('mail http ' + res.status);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error('mail failed', String(err && err.message || err));
    throw new HttpError(502, 'mail');
  }
}

/* ---------- passwords (PBKDF2 + pepper; Workers cap iterations at 100,000) ---------- */
function pwIterations(env) { const n = parseInt(env.PBKDF2_ITER, 10); return Math.min(100000, Math.max(10000, n || 50000)); }
async function pwKey(password, env) {
  const pepper = env.PASSWORD_PEPPER || env.HASH_SALT || 'eru-default-pepper';
  const k = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const peppered = await crypto.subtle.sign('HMAC', k, enc.encode(password));
  return crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
}
async function hashPassword(password, env, iter = pwIterations(env)) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, await pwKey(password, env), 256);
  return `p1$${iter}$${b64(salt)}$${b64(bits)}`;
}
async function verifyPassword(password, stored, env) {
  const p = String(stored || '').split(String.fromCharCode(36));
  if (p.length !== 4 || p[0] !== 'p1' || !/^[0-9]+$/.test(p[1])) return { ok: false };
  const iter = Number(p[1]);
  // Reject malformed or excessive work factors before invoking PBKDF2.
  if (!Number.isSafeInteger(iter) || iter < 10000 || iter > 100000) return { ok: false };
  let salt, expected;
  try {
    salt = unb64(p[2]);
    expected = unb64(p[3]);
  } catch (_) {
    return { ok: false };
  }
  if (salt.length !== 16 || expected.length !== 32) return { ok: false };
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, await pwKey(password, env), 256);
  return { ok: safeEq(b64(bits), p[3]), iter };
}

function checkPasswordPolicy(pw, email) {
  if (typeof pw !== 'string' || pw.length < 8) throw new HttpError(400, 'pw_short');
  if (pw.length > 128) throw new HttpError(400, 'pw_long');
  if (COMMON_PW.has(pw.toLowerCase()) || (email && pw.toLowerCase() === String(email).toLowerCase())) throw new HttpError(400, 'pw_weak');
  if (/^(.)\1+$/.test(pw)) throw new HttpError(400, 'pw_weak');
}

/* ---------- sessions ---------- */
async function createSession(c, userId) {
  const token = randomToken(32), t = Date.now();
  await c.env.DB.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at,ua) VALUES (?,?,?,?,?)')
    .bind(await sha256hex(token), userId, t, t + LIM.sessionDays * 86400000, (c.req.headers.get('User-Agent') || '').slice(0, 120)).run();
  await c.env.DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(t, userId).run();
  if (Math.random() < 0.05) await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(t).run();
  return token;
}
async function tokenOf(c) {
  const h = (c.req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (h) return h;
  const b = await bodyOf(c);
  return typeof b.t === 'string' ? b.t : '';
}
/* returns the logged-in user row (or null / throws when required) */
async function authUser(c, required = true) {
  if (c._user !== undefined) { if (!c._user && required) throw new HttpError(401, 'auth'); return c._user; }
  const tok = await tokenOf(c);
  let u = null;
  if (tok && tok.length >= 32 && tok.length <= 80) {
    const row = await c.env.DB.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`).bind(await sha256hex(tok), Date.now()).first();
    if (row && !row.banned) u = row;
  }
  c._user = u;
  if (!u && required) throw new HttpError(401, 'auth');
  return u;
}
async function requireAdmin(c) {
  const u = await authUser(c);
  if (!isAdminRole(u.role)) {
    await sentinelEvent(c, 'permission_denied', 'high', u.id, {
      method: c.req.method, route: new URL(c.req.url).pathname
    });
    throw new HttpError(403, 'forbidden');
  }
  return u;
}
/* ===================== security sentinel ===================== */
const SENTINEL_TYPES = new Set([
  'login_failed', 'login_rate_limited', 'otp_rate_limited', 'captcha_failed',
  'permission_denied', 'new_device_challenge', 'device_verify_failed',
  'admin_action_denied', 'upload_rejected', 'csrf_rejected'
]);
const SENTINEL_SEVERITY = new Set(['low', 'medium', 'high', 'critical']);

function sentinelSafeDetails(input) {
  const allowed = ['reason', 'method', 'route', 'provider', 'resource', 'count'];
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const k of allowed) {
    const v = input[k];
    if (typeof v === 'string') out[k] = v.replace(/[\r\n\0]/g, ' ').slice(0, 100);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(v, 1000000));
  }
  return out;
}

async function sentinelEvent(c, type, severity = 'medium', actorUserId = null, details = {}) {
  try {
    if (!SENTINEL_TYPES.has(type)) return;
    if (!SENTINEL_SEVERITY.has(severity)) severity = 'medium';
    const salt = c.env.HASH_SALT || c.env.OTP_SECRET;
    if (!salt) return;
    const ip = String(clientIp(c) || '').slice(0, 100);
    const ua = String(c.req.headers.get('User-Agent') || '').slice(0, 500);
    const ipHash = ip ? await hmacHex(salt, 'sentinel-ip|' + ip) : null;
    const uaHash = ua ? await hmacHex(salt, 'sentinel-ua|' + ua) : null;
    const path = String(new URL(c.req.url).pathname || '').slice(0, 180);
    const requestId = randomToken(12);
    const cleanDetails = JSON.stringify(sentinelSafeDetails(details));
    const actor = Number.isSafeInteger(Number(actorUserId)) && Number(actorUserId) > 0
      ? Number(actorUserId) : null;
    const now = Date.now();
    const prior = await c.env.DB.prepare(`SELECT id FROM security_events
      WHERE event_type=? AND ip_hash IS ? AND path=? AND actor_user_id IS ? AND created_at>?
      ORDER BY created_at DESC LIMIT 1`)
      .bind(type, ipHash, path, actor, now - 30000).first();
    if (prior) return;
    await c.env.DB.prepare(`INSERT INTO security_events
      (event_type,severity,actor_user_id,ip_hash,country,region,ua_hash,path,request_id,details_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(type, severity, actor, ipHash,
        String(c.req.raw.cf?.country || '').slice(0, 8) || null,
        String(c.req.raw.cf?.region || '').slice(0, 80) || null,
        uaHash, path, requestId, cleanDetails, now).run();
  } catch (_) {
    // Telemetry is best-effort and must never break the request.
  }
}

async function sentinelRequireOwner(c) {
  const u = await authUser(c);
  if (!u || u.role !== 'owner') {
    await sentinelEvent(c, 'admin_action_denied', 'high', u ? u.id : null, {
      method: c.req.method, route: new URL(c.req.url).pathname
    });
    throw new HttpError(403, 'forbidden');
  }
  return u;
}

async function sentinelList(c) {
  await sentinelRequireOwner(c);
  const b = await bodyOf(c);
  const limit = Math.max(1, Math.min(Number(b.limit) || 30, 100));
  const before = Number.isSafeInteger(Number(b.before)) && Number(b.before) > 0 ? Number(b.before) : null;
  const severity = SENTINEL_SEVERITY.has(b.severity) ? b.severity : null;
  const type = SENTINEL_TYPES.has(b.type) ? b.type : null;
  const where = ['1=1'], args = [];
  if (before) { where.push('id < ?'); args.push(before); }
  if (severity) { where.push('severity = ?'); args.push(severity); }
  if (type) { where.push('event_type = ?'); args.push(type); }
  args.push(limit);
  const rows = await c.env.DB.prepare(`SELECT id,event_type,severity,actor_user_id,country,region,path,
    request_id,details_json,created_at,reviewed_at,reviewed_by FROM security_events
    WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).bind(...args).all();
  const stats = await c.env.DB.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN reviewed_at IS NULL THEN 1 ELSE 0 END) AS unreviewed,
    SUM(CASE WHEN severity IN ('high','critical') AND reviewed_at IS NULL THEN 1 ELSE 0 END) AS urgent
    FROM security_events WHERE created_at > ?`).bind(Date.now() - 7 * 86400000).first();
  return c.send({ ok: true, events: rows.results || [], stats: stats || {} });
}

async function sentinelReview(c) {
  const owner = await sentinelRequireOwner(c);
  const b = await bodyOf(c);
  const id = Number(b.eventId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'bad');
  const result = await c.env.DB.prepare(`UPDATE security_events SET reviewed_at=?, reviewed_by=?
    WHERE id=? AND reviewed_at IS NULL`).bind(Date.now(), owner.id, id).run();
  return c.send({ ok: true, reviewed: !!(result.meta && result.meta.changes) });
}

async function audit(c, u, action, target, meta) {
  try { await c.env.DB.prepare('INSERT INTO audit (user_id,action,target,meta,created_at) VALUES (?,?,?,?,?)').bind(u ? u.id : null, action, target == null ? null : String(target), meta ? JSON.stringify(meta).slice(0, 500) : null, Date.now()).run(); } catch (_) {}
}

/* ===================== accounts (email + password) ===================== */

const ownerEmails = env => String(env.OWNER_EMAIL || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

function avatarUrl(c, u) {
  if (u.avatar_ver > 0) return `${new URL(c.req.url).origin}/api/avatar?u=${u.id}&v=${u.avatar_ver}`;
  return u.avatar_ext || null;
}
function selfUser(c, u) {
  return {
    id: u.id, email: u.email, name: u.name, username: u.username, role: u.role, bio: u.bio || '',
    avatar: avatarUrl(c, u), uniId: u.uni_id || '', profileDone: !!u.profile_done, verified: !!u.email_verified,
    hasPassword: !!u.pass_hash, joined: u.created_at
  };
}
function pubUser(c, u, extra) {
  return { id: u.id, name: u.name, username: u.username, role: u.role, bio: u.bio || '', avatar: avatarUrl(c, u), joined: u.created_at, ...extra };
}
const byEmail = (c, email) => c.env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();

/* owners / invited admins get their role the moment the e-mail is verified */
async function applyRole(c, u) {
  let role = u.role;
  if (ownerEmails(c.env).includes(u.email)) role = 'owner';
  else if (role === 'user') {
    const inv = await c.env.DB.prepare('SELECT email FROM admin_invites WHERE email=?').bind(u.email).first();
    if (inv) { role = 'admin'; await c.env.DB.prepare('DELETE FROM admin_invites WHERE email=?').bind(u.email).run(); }
  }
  if (role !== u.role) { await c.env.DB.prepare('UPDATE users SET role=? WHERE id=?').bind(role, u.id).run(); u.role = role; }
  return u;
}
async function uniqueUsername(c, base) {
  base = slug(base).slice(0, 16) || 'student';
  if (base.length < 3) base += 'user';
  for (let i = 0; i < 8; i++) {
    const cand = i === 0 ? base : base + String(Math.floor(100 + Math.random() * 9000));
    const hit = await c.env.DB.prepare('SELECT 1 FROM users WHERE username=?').bind(cand).first();
    if (!hit) return cand;
  }
  return base + randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
}
function validUni(v) {
  const s = oneLine(v);
  if (!/^[A-Za-z0-9\-\/]{4,20}$/.test(s)) throw new HttpError(400, 'uni');
  return s;
}
function validName(c, v, u) {
  const n = oneLine(v).slice(0, LIM.name);
  if (n.length < 2) throw new HttpError(400, 'name');
  if (RESERVED_NAME.test(n) && !(u && isAdminRole(u.role))) throw new HttpError(400, 'name_reserved');
  return n;
}

/* ---------- one-time codes ---------- */
async function sendOtp(c, email, purpose, name) {
  const ip = clientIp(c);
  await rate(c, `otp:${purpose}:${email}`, 5, 3600e3, 'otp_slow');
  await rate(c, `otpip:${ip}`, 25, 3600e3, 'otp_slow');
  const prev = await c.env.DB.prepare('SELECT created_at FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (prev && Date.now() - prev.created_at < 45000) throw new HttpError(429, 'otp_wait', { wait: Math.ceil((45000 - (Date.now() - prev.created_at)) / 1000) });
  const code = randomCode();
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const hash = await hmacHex(key, `${email}|${purpose}|${code}`);
  const expiresAt = Date.now() + LIM.otpTtl;
  await c.env.DB.prepare('INSERT OR REPLACE INTO otps (email,purpose,code_hash,expires_at,attempts,created_at) VALUES (?,?,?,?,0,?)')
    .bind(email, purpose, hash, expiresAt, Date.now()).run();
  const copy = purpose === 'verify'
    ? { subject: 'تأكيد البريد الإلكتروني — ERU Hub', title: 'أكّد بريدك الإلكتروني', body: `أهلاً ${name || ''}، اكتب الرمز ده في الموقع عشان نأكد إن البريد بتاعك.` }
    : purpose === 'new_device'
      ? { subject: 'تسجيل دخول من جهاز جديد — ERU Hub', title: 'تأكيد جهاز جديد', body: `أهلاً ${name || ''}، فيه محاولة تسجيل دخول لحسابك من متصفح أو جهاز جديد. استخدم الرمز داخل ERU Hub لو إنت صاحب المحاولة.` }
      : purpose === 'appeal'
        ? { subject: 'طلب مراجعة إيقاف الحساب — ERU Hub', title: 'تأكيد طلب المراجعة', body: 'استخدم الرمز ده لتأكيد ملكيتك للبريد وإرسال طلب مراجعة إيقاف الحساب.' }
        : { subject: 'استعادة كلمة المرور — ERU Hub', title: 'استعادة كلمة المرور', body: 'اكتب الرمز ده في الموقع عشان تختار كلمة مرور جديدة.' };
  try {
    await sendMail(c, email, copy.subject, mailHtml(copy.title, copy.body, code, 'الرمز صالح 10 دقايق. لا تشاركه مع أي شخص، حتى لو ادّعى إنه من إدارة ERU Hub.'), `${code}\\nالرمز صالح 10 دقايق.`);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, purpose, hash).run();
    throw e;
  }
  return { hash, expiresAt };
}

async function checkOtp(c, email, purpose, code, consume = true) {
  const row = await c.env.DB.prepare('SELECT * FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (!row || row.expires_at <= Date.now()) throw new HttpError(400, 'otp');
  if (row.attempts >= LIM.otpTries) throw new HttpError(429, 'otp_locked');
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const want = await hmacHex(key, `${email}|${purpose}|${String(code || '').replace(/\D/g, '')}`);
  if (!safeEq(want, row.code_hash)) {
    await c.env.DB.prepare('UPDATE otps SET attempts=attempts+1 WHERE email=? AND purpose=? AND code_hash=? AND expires_at>? AND attempts<?')
      .bind(email, purpose, row.code_hash, Date.now(), LIM.otpTries).run();
    throw new HttpError(400, 'otp');
  }
  if (consume) {
    // Compare-and-delete prevents two concurrent reset requests from accepting one OTP.
    const deleted = await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=? AND expires_at>?')
      .bind(email, purpose, row.code_hash, Date.now()).run();
    if (!deleted.meta || deleted.meta.changes !== 1) throw new HttpError(400, 'otp');
  }
  return row.code_hash;
}

async function sessionReply(c, u, extra, trustedToken, trustedDeviceId) {
  await applyRole(c, u);
  const token = await createSession(c, u.id);
  if (trustedDeviceId) await c.env.DB.prepare('INSERT OR REPLACE INTO session_device_links (session_hash,device_id,created_at) VALUES (?,?,?)').bind(await sha256hex(token), trustedDeviceId, Date.now()).run();
  const result = { ok: true, token, user: selfUser(c, u), ...extra };
  if (trustedToken) result.trustedDeviceToken = trustedToken;
  return c.send(result);
}

async function identityHash(c,type,value) {
  const normalized=type==='email'?String(value||'').trim().toLowerCase():oneLine(value||'').toLowerCase();
  if(!normalized) return null;
  const key=c.env.HASH_SALT||c.env.OTP_SECRET;
  if(!key) throw new HttpError(503,'server');
  return hmacHex(key,type+':'+normalized);
}
async function identityBanned(c,type,value) {
  const hash=await identityHash(c,type,value);
  if(!hash) return false;
  const row=await c.env.DB.prepare("SELECT id FROM identity_bans WHERE identifier_type=? AND identifier_hash=? AND active=1 AND (expires_at IS NULL OR expires_at>?) LIMIT 1")
    .bind(type,hash,Date.now()).first();
  return !!row;
}
async function identityBanSetStatements(c,u,actor) {
  const entries=[];
  if(u.email) entries.push(['email',u.email]);
  if(u.uni_id) {
    const dup=await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(uni_id)=lower(?)").bind(u.uni_id).first();
    if(dup&&dup.n===1) entries.push(['university_id',u.uni_id]);
  }
  const t=Date.now(),st=[];
  for(const [type,value] of entries) {
    const hash=await identityHash(c,type,value);
    st.push(c.env.DB.prepare("INSERT OR IGNORE INTO identity_bans (identifier_type,identifier_hash,reason,active,created_by,created_at) VALUES (?,?, 'account_ban',1,?,?)")
      .bind(type,hash,actor.id,t));
  }
  return st;
}
async function identityBanClearStatements(c,u) {
  const entries=[];
  if(u.email) entries.push(['email',u.email]);
  if(u.uni_id) {
    const dup=await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(uni_id)=lower(?)").bind(u.uni_id).first();
    if(dup&&dup.n===1) entries.push(['university_id',u.uni_id]);
  }
  const t=Date.now(),st=[];
  for(const [type,value] of entries) {
    const hash=await identityHash(c,type,value);
    st.push(c.env.DB.prepare("UPDATE identity_bans SET active=0,revoked_at=? WHERE identifier_type=? AND identifier_hash=? AND active=1 AND reason='account_ban'")
      .bind(t,type,hash));
  }
  return st;
}

/* ---------- endpoints ---------- */
async function authRegister(c) {
  const b = await bodyOf(c);
  await captcha(c, b.cf);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const name = validName(c, b.name, null);
  const uni = validUni(b.uniId);
  checkPasswordPolicy(b.password, email);
  await rate(c, 'reg:' + clientIp(c), 8, 3600e3);

  if (await identityBanned(c, 'email', email) || await identityBanned(c, 'university_id', uni)) throw new HttpError(403, 'banned');
  const existingUser = await byEmail(c, email);
  if (existingUser && existingUser.email_verified) throw new HttpError(409, 'exists');
  if (existingUser && existingUser.banned) throw new HttpError(403, 'banned');
  const previous = await c.env.DB.prepare('SELECT username FROM pending_registrations WHERE email=?').bind(email).first();
  const passHash = await hashPassword(b.password, c.env);
  let username = (existingUser && existingUser.username) || (previous && previous.username) || await uniqueUsername(c, email.split('@')[0]);
  for (let i = 0; i < 12; i++) {
    const collision = await c.env.DB.prepare('SELECT 1 FROM pending_registrations WHERE username=? AND email<>?').bind(username, email).first();
    if (!collision) break;
    if (i === 11) throw new HttpError(409, 'exists');
    username = await uniqueUsername(c, email.split('@')[0] + randomToken(3));
  }

  // No users row is created or modified until the email OTP is verified.
  const otp = await sendOtp(c, email, 'verify', name);
  const t = Date.now();
  try {
    await c.env.DB.prepare(`INSERT INTO pending_registrations
      (email,username,name,pass_hash,uni_id,otp_hash,attempts,expires_at,resend_after,created_at,updated_at)
      VALUES (?,?,?,?,?,?,0,?,?,?,?)
      ON CONFLICT(email) DO UPDATE SET username=excluded.username,name=excluded.name,
      pass_hash=excluded.pass_hash,uni_id=excluded.uni_id,otp_hash=excluded.otp_hash,
      attempts=0,expires_at=excluded.expires_at,resend_after=excluded.resend_after,updated_at=excluded.updated_at`)
      .bind(email, username, name, passHash, uni, otp.hash, otp.expiresAt, t + 45000, t, t).run();
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, 'verify', otp.hash).run();
    console.error('pending registration save failed', String(e && e.message || e));
    throw new HttpError(503, 'server');
  }
  return c.send({ ok: true, step: 'verify', email }, 201);
}

async function authVerify(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  await rate(c, 'verifyip:' + clientIp(c), 30, 3600e3);
  const verifiedOtpHash = await checkOtp(c, email, 'verify', b.code, false);
  const pending = await c.env.DB.prepare('SELECT * FROM pending_registrations WHERE email=?').bind(email).first();
  let u = await byEmail(c, email);
  if (pending) {
    if (!safeEq(pending.otp_hash, verifiedOtpHash)) throw new HttpError(400, 'otp');
    if (pending.expires_at < Date.now()) {
      await c.env.DB.prepare('DELETE FROM pending_registrations WHERE email=?').bind(email).run();
      throw new HttpError(400, 'otp');
    }
    if (u && (u.banned || u.email_verified)) throw new HttpError(u.banned ? 403 : 409, u.banned ? 'banned' : 'exists');
    const t = Date.now();
    const claim = c.env.DB.prepare(`UPDATE pending_registrations SET otp_hash='consumed'
      WHERE email=? AND otp_hash=? AND expires_at>?`).bind(email, verifiedOtpHash, t);
    const stmts = [claim];
    if (u) {
      stmts.push(c.env.DB.prepare(`UPDATE users SET name=?,pass_hash=?,uni_id=?,profile_done=1,email_verified=1
        WHERE id=? AND email_verified=0 AND EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')`)
        .bind(pending.name, pending.pass_hash, pending.uni_id, u.id, email));
    } else {
      stmts.push(c.env.DB.prepare(`INSERT INTO users (email,email_verified,username,name,pass_hash,uni_id,role,profile_done,created_at)
        SELECT ?,1,?,?,?,?,'user',1,? WHERE EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')
        AND NOT EXISTS (SELECT 1 FROM users WHERE email=?)`)
        .bind(email, pending.username, pending.name, pending.pass_hash, pending.uni_id, t, email, email));
    }
    stmts.push(c.env.DB.prepare(`DELETE FROM otps WHERE email=? AND purpose='verify'
      AND EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')`).bind(email, email));
    stmts.push(c.env.DB.prepare(`DELETE FROM pending_registrations WHERE email=? AND otp_hash='consumed'`).bind(email));
    const results = await c.env.DB.batch(stmts);
    if (!results[0] || !results[0].meta || results[0].meta.changes !== 1) throw new HttpError(400, 'otp');
    u = await byEmail(c, email);
  } else {
    // Backward compatibility for unverified accounts created before this migration.
    if (!u) throw new HttpError(404, 'notfound');
    if (u.banned || await identityBanned(c, 'email', u.email) || await identityBanned(c, 'university_id', u.uni_id)) throw new HttpError(403, 'banned');
    if (u.email_verified) throw new HttpError(409, 'exists');
    const result = await c.env.DB.prepare('UPDATE users SET email_verified=1 WHERE id=? AND email_verified=0').bind(u.id).run();
    if (!result.meta || result.meta.changes !== 1) throw new HttpError(409, 'exists');
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=?').bind(email, 'verify').run();
    u.email_verified = 1;
  }
  if (!u || !u.email_verified) throw new HttpError(409, 'verify_retry');
  u.email_verified = 1;
  return sessionReply(c, u);
}

async function authResend(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  const purpose = b.purpose === 'reset' ? 'reset' : 'verify';
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const u = await byEmail(c, email);
  if (purpose === 'reset') {
    if (u && !u.banned) await sendOtp(c, email, purpose, u.name);
  } else if (u && !u.banned && !u.email_verified) {
    await sendOtp(c, email, 'verify', u.name);
  } else if (!u) {
    const pending = await c.env.DB.prepare('SELECT name FROM pending_registrations WHERE email=? AND expires_at>?').bind(email, Date.now()).first();
    if (pending) {
      const otp = await sendOtp(c, email, 'verify', pending.name);
      await c.env.DB.prepare('UPDATE pending_registrations SET otp_hash=?,attempts=0,expires_at=?,resend_after=?,updated_at=? WHERE email=?')
        .bind(otp.hash, otp.expiresAt, Date.now() + 45000, Date.now(), email).run();
    }
  }
  return c.send({ ok: true });
}

async function deviceHash(c, value) {
  return sha256hex(String(value || ''));
}
async function clientSignalHashes(c) {
  const ua = (c.req.headers.get('User-Agent') || '').slice(0, 500);
  const ip = clientIp(c);
  const salt = c.env.HASH_SALT || c.env.OTP_SECRET || 'eru-signal';
  return {
    uaHash: await hmacHex(salt, 'ua|' + ua),
    ipHash: await hmacHex(salt, 'ip|' + ip)
  };
}
async function trustedDevice(c, userId, rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 100) return null;
  const hash = await deviceHash(c, rawToken);
  const row = await c.env.DB.prepare(`SELECT * FROM trusted_devices
    WHERE user_id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>?`)
    .bind(userId, hash, Date.now()).first();
  if (!row) return null;
  const signals = await clientSignalHashes(c);
  if (!row.ua_hash || !safeEq(row.ua_hash, signals.uaHash)) return null;
  await c.env.DB.prepare('UPDATE trusted_devices SET last_seen=?,last_ip_hash=?,ua_hash=? WHERE id=?')
    .bind(Date.now(), signals.ipHash, signals.uaHash, row.id).run();
  return row;
}


let DUMMY_HASH = null;
async function authLogin(c) {
  const b = await bodyOf(c);
  const id = oneLine(b.id).toLowerCase();
  const pw = typeof b.password === 'string' ? b.password : '';
  if (!id || !pw || pw.length > 128) throw new HttpError(400, 'bad');
  await rate(c, 'login:' + clientIp(c), 40, 600e3, 'login_slow');
  await rate(c, 'loginid:' + id, 10, 600e3, 'login_slow');
  const u = id.includes('@') ? await byEmail(c, id) : await c.env.DB.prepare('SELECT * FROM users WHERE username=?').bind(id).first();
  if (!u || !u.pass_hash) {
    DUMMY_HASH = DUMMY_HASH || await hashPassword('dummy-password-for-timing', c.env);
    await verifyPassword(pw, DUMMY_HASH, c.env);
    throw new HttpError(401, u && !u.pass_hash ? 'oauth_only' : 'bad');
  }
  const v = await verifyPassword(pw, u.pass_hash, c.env);
  if (!v.ok) throw new HttpError(401, 'bad');
  if (u.banned) throw new HttpError(403, 'banned');
  if (!u.email_verified) {
    try { await sendOtp(c, u.email, 'verify', u.name); } catch (e) { if (!(e instanceof HttpError)) throw e; }
    throw new HttpError(403, 'unverified', { email: u.email });
  }

  const known = await trustedDevice(c, u.id, b.deviceToken);
  if (known) return sessionReply(c, u, { deviceTrusted: true }, null, known.id);
  return beginDeviceChallenge(c, u);
}
async function beginDeviceChallenge(c, u) {
  await rate(c, 'newdevice:' + u.id, 8, 3600e3, 'login_slow');
  const challengeId = randomToken(24);
  const deviceTicket = randomToken(32);
  const challengeHash = await sha256hex(challengeId);
  const ticketHash = await sha256hex(deviceTicket);
  const signals = await clientSignalHashes(c);
  const t = Date.now();
  await c.env.DB.prepare(`INSERT INTO auth_challenges
    (challenge_hash,user_id,device_token_hash,ip_hash,ua_hash,purpose,attempts,expires_at,created_at)
    VALUES (?,?,?,?,?,'new_device',0,?,?)`)
    .bind(challengeHash, u.id, ticketHash, signals.ipHash, signals.uaHash, t + 10 * 60e3, t).run();
  await sentinelEvent(c, 'new_device_challenge', 'medium', u.id, { reason: 'untrusted_device' });
  try {
    await sendOtp(c, u.email, 'new_device', u.name);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM auth_challenges WHERE challenge_hash=?').bind(challengeHash).run();
    throw e;
  }
  const at = u.email.indexOf('@');
  const emailHint = at > 1 ? u.email.slice(0, 2) + '***' + u.email.slice(at) : '***';
  return c.send({ ok: true, step: 'device_verification', challengeId, deviceTicket, emailHint }, 202);
}

async function authForgot(c) {
  const b = await bodyOf(c);
  await captcha(c, b.cf);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const u = await byEmail(c, email);
  if (u && !u.banned) {
    try { await sendOtp(c, email, 'reset', u.name); }
    catch (e) { if (!(e instanceof HttpError) || e.code === 'mail' || e.code === 'mail_unconfigured') throw e; }
  }
  return c.send({ ok: true });   // same answer whether or not the account exists
}
async function authReset(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  await rate(c, 'resetip:' + clientIp(c), 30, 3600e3);
  checkPasswordPolicy(b.password, email);
  await checkOtp(c, email, 'reset', b.code);
  const u = await byEmail(c, email);
  if (!u) throw new HttpError(404, 'notfound');
  if (u.banned) throw new HttpError(403, 'banned');
  const hash = await hashPassword(b.password, c.env);
  const resetAt = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET pass_hash=?, email_verified=1 WHERE id=?').bind(hash, u.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),
    c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(resetAt, u.id),
    c.env.DB.prepare("UPDATE auth_challenges SET consumed_at=? WHERE user_id=? AND purpose='new_device' AND consumed_at IS NULL").bind(resetAt, u.id)
  ]);
  u.email_verified = 1;
  return sessionReply(c, u);
}
async function authLogout(c) {
  const tok = await tokenOf(c);
  if (tok) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256hex(tok)).run();
  return c.send({ ok: true });
}
async function authLogoutAll(c) {
  const u = await authUser(c);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),
    c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(Date.now(), u.id)
  ]);
  return c.send({ ok: true });
}

async function authExchange(c) {
  const b = await bodyOf(c);
  const code = typeof b.code === 'string' ? b.code : '';
  if (code.length < 20 || code.length > 80) throw new HttpError(400, 'bad');
  const h = await sha256hex(code);
  const row = await c.env.DB.prepare('SELECT * FROM login_codes WHERE code_hash=?').bind(h).first();
  if (!row) throw new HttpError(400, 'bad');
  const del = await c.env.DB.prepare('DELETE FROM login_codes WHERE code_hash=? AND expires_at>?').bind(h, Date.now()).run();
  if (!del.meta || del.meta.changes !== 1) throw new HttpError(400, 'bad');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(row.user_id).first();
  if (!u || u.banned || !u.email_verified || await identityBanned(c, 'email', u.email) || await identityBanned(c, 'university_id', u.uni_id)) throw new HttpError(403, 'banned');
  const known = await trustedDevice(c, u.id, b.deviceToken);
  if (known) return sessionReply(c, u, { deviceTrusted: true }, null, known.id);
  return beginDeviceChallenge(c, u);
}



/* first login with Google / GitHub: ask for the university id */
async function authDeviceVerify(c) {
  const b = await bodyOf(c);
  const challengeId = typeof b.challengeId === 'string' ? b.challengeId : '';
  if (challengeId.length < 20 || challengeId.length > 100) throw new HttpError(400, 'bad');
  await rate(c, 'deviceverify:' + clientIp(c), 30, 3600e3, 'otp_slow');
  const challengeHash = await sha256hex(challengeId);
  const ch = await c.env.DB.prepare(`SELECT * FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(challengeHash, Date.now()).first();
  if (!ch || !ch.device_token_hash) {
    await sentinelEvent(c, 'device_verify_failed', 'medium', ch ? ch.user_id : null, { reason: 'challenge_expired' });
    throw new HttpError(400, 'challenge_expired');
  }
  const ticket = typeof b.deviceTicket === 'string' ? b.deviceTicket : '';
  if (ticket.length < 32 || !safeEq(await sha256hex(ticket), ch.device_token_hash)) {
    await sentinelEvent(c, 'device_verify_failed', 'high', ch.user_id, { reason: 'ticket_mismatch' });
    throw new HttpError(400, 'challenge_expired');
  }
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  let otpHash;
  try { otpHash = await checkOtp(c, u.email, 'new_device', b.code, false); }
  catch (e) {
    await sentinelEvent(c, 'device_verify_failed', 'medium', u.id, { reason: e.code === 'otp_locked' ? 'otp_locked' : 'invalid_otp' });
    throw e;
  }
  const signals = await clientSignalHashes(c);
  const t = Date.now();
  const claim = c.env.DB.prepare(`UPDATE auth_challenges SET consumed_at=?
    WHERE id=? AND consumed_at IS NULL AND expires_at>?
    AND EXISTS (SELECT 1 FROM otps WHERE email=? AND purpose='new_device' AND code_hash=? AND expires_at>?)`)
    .bind(t, ch.id, t, u.email, otpHash, t);
  const consumeOtp = c.env.DB.prepare(`DELETE FROM otps WHERE email=? AND purpose='new_device' AND code_hash=?`).bind(u.email, otpHash);
  const insertDevice = c.env.DB.prepare(`INSERT INTO trusted_devices
    (user_id,token_hash,label,ua_hash,first_ip_hash,last_ip_hash,first_seen,last_seen,expires_at,revoked_at)
    SELECT ?,?,?, ?,?,?, ?,?,?,NULL
    WHERE EXISTS (SELECT 1 FROM auth_challenges WHERE id=? AND consumed_at=?)`)
    .bind(u.id, ch.device_token_hash, 'متصفح موثوق', signals.uaHash, signals.ipHash, signals.ipHash, t, t, t + 90 * 86400000, ch.id, t);
  const results = await c.env.DB.batch([claim, consumeOtp, insertDevice]);
  if (!results[0]?.meta || results[0].meta.changes !== 1) throw new HttpError(400, 'challenge_expired');
  // A ticket is returned only to the browser that initiated this challenge.
  const trusted = await c.env.DB.prepare('SELECT id FROM trusted_devices WHERE token_hash=? AND user_id=? AND revoked_at IS NULL').bind(ch.device_token_hash, u.id).first();
  if (!trusted) throw new HttpError(409, 'device_retry');
  const result = await sessionReply(c, u, { deviceTrusted: true }, ticket, trusted.id);
  try {
    await sendMail(c, u.email, 'تم التحقق من جهاز جديد — ERU Hub',
      mailHtml('تم تأكيد جهاز جديد', 'تم تأكيد تسجيل الدخول من متصفح جديد إلى حسابك. لو مش إنت، غيّر كلمة المرور وسجّل الخروج من كل الأجهزة.', '', 'يمكنك مراجعة الأجهزة الموثوقة وإلغاء أي جهاز لا تعرفه من إعدادات الأمان.'),
      'تم تأكيد جهاز جديد على حسابك في ERU Hub. لو مش إنت، غيّر كلمة المرور وسجّل الخروج من كل الأجهزة.');
  } catch (_) {}
  return result;
}

async function authDeviceResend(c) {
  const b = await bodyOf(c);
  const challengeId = typeof b.challengeId === 'string' ? b.challengeId : '';
  if (challengeId.length < 20 || challengeId.length > 100) throw new HttpError(400, 'bad');
  await rate(c, 'deviceresend:' + clientIp(c), 10, 3600e3, 'otp_slow');
  const ch = await c.env.DB.prepare(`SELECT id,user_id FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(await sha256hex(challengeId), Date.now()).first();
  if (!ch) throw new HttpError(400, 'challenge_expired');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  await sendOtp(c, u.email, 'new_device', u.name);
  await c.env.DB.prepare('UPDATE auth_challenges SET expires_at=? WHERE id=? AND user_id=? AND consumed_at IS NULL')
    .bind(Date.now() + 10 * 60e3, ch.id, u.id).run();
  return c.send({ ok: true });
}

// Authenticated device inventory: never expose device tokens or raw IP/UA.
async function authDevices(c) {
  const u = await authUser(c);
  const rows = await c.env.DB.prepare(`SELECT id,label,first_seen,last_seen,expires_at,revoked_at,
    CASE WHEN last_ip_hash IS NULL THEN 0 ELSE 1 END AS has_recent_network
    FROM trusted_devices WHERE user_id=? ORDER BY revoked_at IS NULL DESC,last_seen DESC LIMIT 30`).bind(u.id).all();
  return c.send({ ok: true, devices: rows.results || [] });
}
async function authDeviceRevoke(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const id = Number(b.deviceId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'bad');
  const t = Date.now();
  const r = await c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE id=? AND user_id=? AND revoked_at IS NULL')
    .bind(t, id, u.id).run();
  if (r.meta && r.meta.changes) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash IN (SELECT session_hash FROM session_device_links WHERE device_id=?)').bind(id).run();
  return c.send({ ok: true, revoked: !!(r.meta && r.meta.changes), sessionsRevoked: !!(r.meta && r.meta.changes) });
}

async function authComplete(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const uni = validUni(b.uniId);
  if (await identityBanned(c, 'university_id', uni)) throw new HttpError(403, 'banned');
  const name = b.name ? validName(c, b.name, u) : u.name;
  await c.env.DB.prepare('UPDATE users SET uni_id=?, name=?, profile_done=1 WHERE id=?').bind(uni, name, u.id).run();
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}

/* ===================== Google / GitHub sign-in ===================== */

const OAUTH = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'openid email profile', id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET' },
  github: { auth: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', scope: 'read:user user:email', id: 'GITHUB_CLIENT_ID', secret: 'GITHUB_CLIENT_SECRET' }
};
const safeNext = n => (typeof n === 'string' && /^[A-Za-z0-9_\-./?=&%]{0,200}$/.test(n) && !n.startsWith('//') && !n.includes('..')) ? n : '';
const backToSite = (c, hash) => new Response(null, { status: 302, headers: { Location: siteUrl(c.env) + 'account.html#' + hash, 'Cache-Control': 'no-store' } });

async function oauthStart(c, provider) {
  const cfg = OAUTH[provider];
  if (!cfg || !c.env[cfg.id] || !c.env[cfg.secret]) return backToSite(c, 'error=oauth_off');
  await rate(c, 'oauth:' + clientIp(c), 40, 600e3);
  const state = randomToken(24), next = safeNext(c.url.searchParams.get('next'));
  await c.env.DB.prepare('INSERT INTO oauth_states (state,provider,next,created_at) VALUES (?,?,?,?)').bind(state, provider, next, Date.now()).run();
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE created_at<?').bind(Date.now() - 3600e3).run();
  const q = new URLSearchParams({ client_id: c.env[cfg.id], redirect_uri: `${c.url.origin}/api/auth/${provider}/callback`, response_type: 'code', scope: cfg.scope, state });
  if (provider === 'google') { q.set('prompt', 'select_account'); q.set('access_type', 'online'); }
  return new Response(null, { status: 302, headers: { Location: cfg.auth + '?' + q, 'Cache-Control': 'no-store' } });
}

async function importAvatar(c, userId, url) {
  try {
    if (!url || !/^https:\/\//.test(url)) return false;
    const r = await fetch(url, { redirect: 'follow' });
    const mime = (r.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return false;
    const buf = await r.arrayBuffer();
    if (buf.byteLength < 100 || buf.byteLength > 120 * 1024) return false;
    await c.env.DB.prepare('INSERT INTO avatars (user_id,mime,data,ver) VALUES (?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime, data=excluded.data, ver=ver+1')
      .bind(userId, mime, b64(buf)).run();
    return true;
  } catch (_) { return false; }
}

async function oauthProfile(provider, access) {
  if (provider === 'google') {
    const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + access } });
    const j = await r.json();
    if (!j.sub || !j.email || j.email_verified === false) return null;
    return { id: String(j.sub), email: String(j.email).toLowerCase(), name: j.name || '', login: '', picture: j.picture ? String(j.picture).replace(/=s\d+(-c)?$/, '=s256-c') : '' };
  }
  const h = { Authorization: 'Bearer ' + access, 'User-Agent': 'eru-hub', Accept: 'application/vnd.github+json' };
  const [ur, er] = await Promise.all([fetch('https://api.github.com/user', { headers: h }), fetch('https://api.github.com/user/emails', { headers: h })]);
  const u = await ur.json(), emails = await er.json().catch(() => []);
  const primary = Array.isArray(emails) ? (emails.find(e => e.primary && e.verified) || emails.find(e => e.verified)) : null;
  if (!u.id || !primary) return null;
  return { id: String(u.id), email: String(primary.email).toLowerCase(), name: u.name || u.login || '', login: u.login || '', picture: u.avatar_url ? u.avatar_url + (u.avatar_url.includes('?') ? '&' : '?') + 's=256' : '' };
}

async function oauthUser(c, provider, p) {
  const DB = c.env.DB;
  const ident = await DB.prepare('SELECT user_id FROM identities WHERE provider=? AND provider_id=?').bind(provider, p.id).first();
  let u = ident ? await DB.prepare('SELECT * FROM users WHERE id=?').bind(ident.user_id).first() : null;
  if (!u) u = await byEmail(c, p.email);
  if (u) {
    if (!u.email_verified) { await DB.prepare('UPDATE users SET email_verified=1 WHERE id=?').bind(u.id).run(); u.email_verified = 1; }
    if (!ident) await DB.prepare('INSERT OR IGNORE INTO identities (provider,provider_id,user_id,created_at) VALUES (?,?,?,?)').bind(provider, p.id, u.id, Date.now()).run();
    if (!u.avatar_ver && !u.avatar_ext && p.picture) {
      if (await importAvatar(c, u.id, p.picture)) u.avatar_ver = 1;
      else { await DB.prepare('UPDATE users SET avatar_ext=? WHERE id=?').bind(p.picture, u.id).run(); u.avatar_ext = p.picture; }
      if (u.avatar_ver) await DB.prepare('UPDATE users SET avatar_ver=1 WHERE id=?').bind(u.id).run();
    }
    return u;
  }
  const name = (oneLine(p.name) || p.email.split('@')[0]).slice(0, LIM.name);
  const username = await uniqueUsername(c, p.login || p.email.split('@')[0]);
  const safeName = RESERVED_NAME.test(name) ? 'طالب' : name;
  const ins = await DB.prepare('INSERT INTO users (email,email_verified,username,name,role,profile_done,created_at) VALUES (?,1,?,?,?,0,?)')
    .bind(p.email, username, safeName, 'user', Date.now()).run();
  const id = ins.meta.last_row_id;
  await DB.prepare('INSERT INTO identities (provider,provider_id,user_id,created_at) VALUES (?,?,?,?)').bind(provider, p.id, id, Date.now()).run();
  if (p.picture) {
    if (await importAvatar(c, id, p.picture)) await DB.prepare('UPDATE users SET avatar_ver=1 WHERE id=?').bind(id).run();
    else await DB.prepare('UPDATE users SET avatar_ext=? WHERE id=?').bind(p.picture, id).run();
  }
  return DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
}

async function oauthCallback(c, provider) {
  const cfg = OAUTH[provider], q = c.url.searchParams;
  if (!cfg || !c.env[cfg.id]) return backToSite(c, 'error=oauth_off');
  if (q.get('error')) return backToSite(c, 'error=denied');
  const state = q.get('state') || '', code = q.get('code') || '';
  const st = state ? await c.env.DB.prepare('SELECT * FROM oauth_states WHERE state=? AND provider=?').bind(state, provider).first() : null;
  if (!st || !code) return backToSite(c, 'error=state');
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE state=?').bind(state).run();
  if (Date.now() - st.created_at > 10 * 60e3) return backToSite(c, 'error=state');
  try {
    const tr = await fetch(cfg.token, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: c.env[cfg.id], client_secret: c.env[cfg.secret], code, redirect_uri: `${c.url.origin}/api/auth/${provider}/callback`, grant_type: 'authorization_code' })
    });
    const tj = await tr.json();
    if (!tj.access_token) return backToSite(c, 'error=token');
    const p = await oauthProfile(provider, tj.access_token);
    if (!p) return backToSite(c, 'error=noemail');
    if (await identityBanned(c, 'email', p.email)) return backToSite(c, 'error=banned');
    const u = await oauthUser(c, provider, p);
    if (u.banned || await identityBanned(c, 'university_id', u.uni_id)) return backToSite(c, 'error=banned');
    await applyRole(c, u);
    const loginCode = randomToken(32);
    await c.env.DB.prepare('INSERT INTO login_codes (code_hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha256hex(loginCode), u.id, Date.now() + 120000).run();
    return backToSite(c, `code=${loginCode}&next=${encodeURIComponent(st.next || '')}`);
  } catch (e) {
    console.error('oauth failed', String(e && e.message || e));
    return backToSite(c, 'error=oauth');
  }
}

/* ===================== profile, avatars, public cards ===================== */

async function meGet(c) {
  const u = await authUser(c);
  return c.send({ ok: true, user: selfUser(c, u) });
}
async function meUpdate(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const sets = [], vals = [];
  if (b.name !== undefined) { sets.push('name=?'); vals.push(validName(c, b.name, u)); }
  if (b.bio !== undefined) { const bio = clean(b.bio).replace(/\n{2,}/g, '\n').slice(0, LIM.bio); sets.push('bio=?'); vals.push(bio); }
  if (b.uniId !== undefined) { sets.push('uni_id=?', 'profile_done=1'); vals.push(validUni(b.uniId)); }
  if (b.username !== undefined) {
    const un = String(b.username).toLowerCase().trim();
    if (!/^[a-z0-9_.]{3,20}$/.test(un) || /^[._]|[._]$/.test(un)) throw new HttpError(400, 'username');
    if (un !== u.username) {
      const hit = await c.env.DB.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').bind(un, u.id).first();
      if (hit) throw new HttpError(409, 'username_taken');
      sets.push('username=?'); vals.push(un);
    }
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id=?`).bind(...vals, u.id).run();
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
function sniffImage(a) {
  if (a.length > 12 && a[0] === 0xFF && a[1] === 0xD8 && a[2] === 0xFF) return 'image/jpeg';
  if (a.length > 12 && a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4E && a[3] === 0x47) return 'image/png';
  if (a.length > 12 && a[0] === 0x52 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x46 && a[8] === 0x57 && a[9] === 0x45 && a[10] === 0x42 && a[11] === 0x50) return 'image/webp';
  return '';
}
async function meAvatar(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
  if (!m) throw new HttpError(400, 'image');
  let bytes;
  try { bytes = unb64(m[2]); } catch (_) { throw new HttpError(400, 'image'); }
  if (bytes.length > LIM.avatarBytes) throw new HttpError(413, 'image_big');
  const mime = sniffImage(bytes);
  if (!mime) throw new HttpError(400, 'image');
  await rate(c, 'avatar:' + u.id, 12, 3600e3);
  const ver = (u.avatar_ver || 0) + 1;
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO avatars (user_id,mime,data,ver) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime, data=excluded.data, ver=excluded.ver').bind(u.id, mime, b64(bytes), ver),
    c.env.DB.prepare('UPDATE users SET avatar_ver=?, avatar_ext=NULL WHERE id=?').bind(ver, u.id)
  ]);
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
async function meAvatarRemove(c) {
  const u = await authUser(c);
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM avatars WHERE user_id=?').bind(u.id), c.env.DB.prepare('UPDATE users SET avatar_ver=0, avatar_ext=NULL WHERE id=?').bind(u.id)]);
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
async function avatarGet(c) {
  const id = toInt(c.url.searchParams.get('u'));
  const row = id && await c.env.DB.prepare('SELECT mime,data FROM avatars WHERE user_id=?').bind(id).first();
  if (!row) return new Response('', { status: 404, headers: { ...c.cors, 'Cache-Control': 'public, max-age=300' } });
  return new Response(unb64(row.data), { headers: { ...c.cors, 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' } });
}
async function meDelete(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  if (u.role === 'owner') throw new HttpError(400, 'owner_cannot_delete');
  if (u.pass_hash) { const v = await verifyPassword(String(b.password || ''), u.pass_hash, c.env); if (!v.ok) throw new HttpError(401, 'bad'); }
  else if (b.confirm !== 'DELETE') throw new HttpError(400, 'confirm');
  const dh = 'u' + u.id, DB = c.env.DB;
  await DB.batch([
    DB.prepare(`DELETE FROM messages WHERE user_id=? AND visibility='private'`).bind(u.id),
    DB.prepare(`UPDATE messages SET user_id=NULL, anon=1, nick='حساب محذوف', avatar='👤', device_hash='deleted' WHERE user_id=?`).bind(u.id),
    DB.prepare('DELETE FROM reactions WHERE device_hash=?').bind(dh), DB.prepare('DELETE FROM reports WHERE device_hash=?').bind(dh),
    DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id), DB.prepare('DELETE FROM push_subs WHERE user_id=?').bind(u.id),
    DB.prepare('DELETE FROM avatars WHERE user_id=?').bind(u.id), DB.prepare('DELETE FROM identities WHERE user_id=?').bind(u.id),
    DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)
  ]);
  return c.send({ ok: true });
}
async function userCard(c) {
  const b = await bodyOf(c);
  const id = toInt(b.id) || toInt(c.url.searchParams.get('id'));
  const u = id && await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
  if (!u || u.banned) throw new HttpError(404, 'notfound');
  const viewer = await authUser(c, false);
  const privacy = await c.env.DB.prepare('SELECT profile_visibility,show_uni_id FROM user_privacy_settings WHERE user_id=?').bind(u.id).first();
  if (privacy && privacy.profile_visibility === 'private' && (!viewer || (viewer.id !== u.id && !isAdminRole(viewer.role))))
    throw new HttpError(404, 'notfound');
  const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE user_id=? AND status='approved' AND visibility='public' AND anon=0`).bind(u.id).first();
  return c.send({ ok: true, user: pubUser(c, u, { posts: n.n, uniId: privacy && privacy.show_uni_id ? (u.uni_id || '') : '' }) });
}

/* ===================== the wall: صوت طلاب ERU ===================== */

const ANON_ANIMALS = [['🦊', 'ثعلب', 0], ['🐼', 'باندا', 0], ['🦁', 'أسد', 0], ['🐯', 'نمر', 0], ['🐨', 'كوالا', 0], ['🐸', 'ضفدع', 0], ['🦉', 'بومة', 1], ['🐙', 'أخطبوط', 0],
  ['🦄', 'يونيكورن', 0], ['🐬', 'دولفين', 0], ['🦋', 'فراشة', 1], ['🐧', 'بطريق', 0], ['🦅', 'نسر', 0], ['🐢', 'سلحفاة', 1], ['🐝', 'نحلة', 1], ['🦔', 'قنفذ', 0]];
const ANON_ADJ = ['هادي', 'شاطر', 'رايق', 'مبدع', 'طموح', 'ذكي', 'فضولي', 'مرح', 'شجاع', 'متفائل', 'نشيط', 'أصيل'];
function anonIdentity() {
  const r = crypto.getRandomValues(new Uint32Array(3));
  const a = ANON_ANIMALS[r[0] % ANON_ANIMALS.length], adj = ANON_ADJ[r[1] % ANON_ADJ.length];
  return { nick: `${a[1]} ${a[2] ? adj + 'ة' : adj}`, avatar: a[0], hue: r[2] % 360 };
}

/* one SELECT used everywhere: the message + its author + the quoted message */
const MSG_SQL = `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue,
    COALESCE(up.profile_visibility,'public') AS profile_visibility,
    q.id AS qid, COALESCE(CASE WHEN q.anon=0 AND COALESCE(qp.profile_visibility,'public')<>'private' THEN qu.name END, q.nick, CASE WHEN qp.profile_visibility='private' THEN 'طالب' END) AS qn, substr(q.body,1,90) AS qb
  FROM messages m
  LEFT JOIN users u ON u.id=m.user_id
  LEFT JOIN user_privacy_settings up ON up.user_id=u.id
  LEFT JOIN messages q ON q.id=m.quote_id AND q.status='approved'
  LEFT JOIN users qu ON qu.id=q.user_id
  LEFT JOIN user_privacy_settings qp ON qp.user_id=qu.id`;

function pub(c, m, me, mineR) {
  const privateProfile = m.profile_visibility === 'private' && !(me && (me.id === m.user_id || isAdminRole(me.role)));
  const named = m.user_id && !m.anon && m.un != null && !privateProfile;
  const admin = named ? isAdminRole(m.ur) : !!m.is_admin;
  return {
    id: m.id, parent: m.parent_id, tag: m.tag, body: m.body,
    author: named ? { id: m.user_id, name: m.un, username: m.uu, role: m.ur, avatar: avatarUrl(c, { id: m.user_id, avatar_ver: m.uv, avatar_ext: m.ue }) } : null,
    nick: named ? m.un : (m.is_admin && !m.user_id ? 'الإدارة' : (privateProfile ? 'طالب' : m.nick)), avatar: m.avatar, hue: m.hue,
    admin, owner: named && m.ur === 'owner', anon: !named,
    progress: m.progress || null, pinned: !!m.pinned, replies: m.reply_count,
    reactions: safeJson(m.react_json), my: (mineR && mineR[m.id]) || null,
    mine: !!(me && m.user_id === me.id), ts: m.created_at,
    quote: m.quote_id && m.qn != null ? { id: m.quote_id, nick: m.qn, body: m.qb } : null
  };
}
async function myReactions(c, me, ids) {
  const out = {};
  if (!me || !ids.length) return out;
  const ph = ids.map(() => '?').join(',');
  const r = await c.env.DB.prepare(`SELECT message_id, emoji FROM reactions WHERE device_hash=? AND message_id IN (${ph})`).bind('u' + me.id, ...ids).all();
  for (const x of r.results) out[x.message_id] = x.emoji;
  return out;
}

async function feed(c) {
  const q = c.url.searchParams, b = await bodyOf(c);
  const me = await authUser(c, false);
  const get = k => (b[k] !== undefined ? b[k] : q.get(k));
  const tag = TAGS.includes(get('tag')) ? get('tag') : null;
  const sort = get('sort') === 'top' ? 'top' : 'new';
  const cursor = get('cursor') ? String(get('cursor')) : '';
  const cur = cursor.split('_').map(Number);
  const hasCur = cur.length === 2 && cur.every(Number.isFinite);

  let where = `m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.pinned=0`;
  const p = [];
  if (tag) { where += ' AND m.tag=?'; p.push(tag); }
  if (hasCur) {
    if (sort === 'top') { where += ' AND (m.score<? OR (m.score=? AND m.id<?))'; p.push(cur[0], cur[0], cur[1]); }
    else { where += ' AND (m.pub_at<? OR (m.pub_at=? AND m.id<?))'; p.push(cur[0], cur[0], cur[1]); }
  }
  const order = sort === 'top' ? 'm.score DESC, m.id DESC' : 'm.pub_at DESC, m.id DESC';
  const rows = (await c.env.DB.prepare(`${MSG_SQL} WHERE ${where} ORDER BY ${order} LIMIT ?`).bind(...p, LIM.page + 1).all()).results;
  const more = rows.length > LIM.page;
  if (more) rows.pop();
  let pinned = [];
  if (!cursor) {
    const pw = `m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.pinned=1` + (tag ? ' AND m.tag=?' : '');
    pinned = (await c.env.DB.prepare(`${MSG_SQL} WHERE ${pw} ORDER BY m.pub_at DESC LIMIT 5`).bind(...(tag ? [tag] : [])).all()).results;
  }
  const mineR = await myReactions(c, me, [...pinned, ...rows].map(r => r.id));
  const last = rows[rows.length - 1];
  return c.send({
    pinned: pinned.map(r => pub(c, r, me, mineR)), items: rows.map(r => pub(c, r, me, mineR)),
    next: more && last ? (sort === 'top' ? `${last.score}_${last.id}` : `${last.pub_at}_${last.id}`) : null, serverTime: Date.now()
  });
}
async function repliesList(c) {
  const b = await bodyOf(c);
  const me = await authUser(c, false);
  const parent = toInt(b.parent) || toInt(c.url.searchParams.get('parent'));
  const par = parent && await c.env.DB.prepare('SELECT id,status,visibility,parent_id FROM messages WHERE id=?').bind(parent).first();
  if (!par || par.parent_id !== null || par.status !== 'approved' || par.visibility !== 'public') throw new HttpError(404, 'notfound');
  const rows = (await c.env.DB.prepare(`${MSG_SQL} WHERE m.parent_id=? AND m.status='approved' ORDER BY m.id ASC LIMIT 100`).bind(parent).all()).results;
  const mineR = await myReactions(c, me, rows.map(r => r.id));
  return c.send({ items: rows.map(r => pub(c, r, me, mineR)) });
}
async function whatsNew(c) {
  const b = await bodyOf(c);
  const since = Number(c.url.searchParams.get('since')) || Number(b.since) || 0;
  const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE parent_id IS NULL AND status='approved' AND visibility='public' AND pub_at>?`).bind(since).first();
  return c.send({ n: r.n, serverTime: Date.now() });
}
async function mineList(c) {
  const me = await authUser(c);
  const rows = (await c.env.DB.prepare('SELECT * FROM messages WHERE user_id=? AND parent_id IS NULL ORDER BY created_at DESC LIMIT 30').bind(me.id).all()).results;
  let ar = [];
  if (rows.length) {
    const ph = rows.map(() => '?').join(',');
    ar = (await c.env.DB.prepare(
      `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue FROM messages m LEFT JOIN users u ON u.id=m.user_id
       WHERE m.parent_id IN (${ph}) AND m.is_admin=1 AND m.status='approved' ORDER BY m.id ASC`).bind(...rows.map(r => r.id)).all()).results;
  }
  return c.send({
    items: rows.map(r => ({
      id: r.id, tag: r.tag, body: r.body, ts: r.created_at, visibility: r.visibility, status: r.status, anon: !!r.anon,
      progress: r.progress || null, replies: r.reply_count, reactions: safeJson(r.react_json),
      adminReplies: ar.filter(a => a.parent_id === r.id).map(a => ({ id: a.id, body: a.body, ts: a.created_at, by: a.un || 'الإدارة', avatar: a.user_id ? avatarUrl(c, { id: a.user_id, avatar_ver: a.uv, avatar_ext: a.ue }) : null }))
    }))
  });
}

async function createMessage(c, kind) {
  const me = await authUser(c);
  if (!me.profile_done) throw new HttpError(403, 'profile_incomplete');
  const b = await bodyOf(c);
  const body = clean(b.body);
  if (body.length < 2) throw new HttpError(400, 'short');
  if (body.length > LIM.body) throw new HttpError(400, 'long');
  const isPost = kind === 'post';
  const priv = isPost && b.private === true;
  const admin = isAdminRole(me.role);
  const ih = await ipHash(c), dh = 'u' + me.id;
  const per10 = isPost ? LIM.postsPer10m : LIM.repliesPer10m, perDay = isPost ? LIM.postsPerDay : LIM.repliesPerDay;
  if (!admin) {
    const sql = `SELECT COALESCE(SUM(CASE WHEN created_at>? THEN 1 ELSE 0 END),0) AS s, COUNT(*) AS d FROM messages WHERE %COL%=? AND created_at>? AND is_admin=0 AND ((parent_id IS NULL)=?)`;
    const [a, d] = await c.env.DB.batch([
      c.env.DB.prepare(sql.replace('%COL%', 'ip_hash')).bind(Date.now() - 600000, ih, Date.now() - 864e5, isPost ? 1 : 0),
      c.env.DB.prepare(sql.replace('%COL%', 'device_hash')).bind(Date.now() - 600000, dh, Date.now() - 864e5, isPost ? 1 : 0)
    ]);
    for (const r of [a.results[0], d.results[0]]) { if (r.s >= per10) throw new HttpError(429, 'slow'); if (r.d >= perDay) throw new HttpError(429, 'daily'); }
  }
  const dup = await c.env.DB.prepare('SELECT 1 FROM messages WHERE device_hash=? AND created_at>? AND body=? LIMIT 1').bind(dh, Date.now() - 3600000, body).first();
  if (dup) throw new HttpError(429, 'dup');

  const anon = !admin && b.anon === true;                      // admins always sign their messages (badge)
  const ident = anon ? anonIdentity() : { nick: me.name, avatar: '👤', hue: 210 };
  const tag = TAGS.includes(b.tag) ? b.tag : 'opinion';
  const flagged = needsReview(body) ? 1 : 0;
  let parentId = null, quoteId = null, quote = null, par = null;
  const visibility = priv ? 'private' : 'public';
  if (!isPost) {
    parentId = toInt(b.parent);
    par = parentId && await c.env.DB.prepare('SELECT id,status,visibility,parent_id,user_id,body FROM messages WHERE id=?').bind(parentId).first();
    if (!par || par.parent_id !== null || par.status !== 'approved' || par.visibility !== 'public') throw new HttpError(404, 'notfound');
    const qid = toInt(b.quote);
    if (qid) {
      const qm = await c.env.DB.prepare(`SELECT id,nick,body FROM messages WHERE id=? AND parent_id=? AND status='approved'`).bind(qid, parentId).first();
      if (qm) { quoteId = qm.id; quote = { id: qm.id, nick: qm.nick, body: qm.body.slice(0, 90) }; }
    }
  }
  /* posts wait for review (admins publish at once); private ones go to the inbox; clean replies appear at once */
  const status = admin ? 'approved' : isPost ? 'pending' : (flagged ? 'pending' : 'approved');
  const t = Date.now();
  const pubAt = status === 'approved' && (!isPost || !priv) ? t : null;
  const ins = await c.env.DB.prepare(
    `INSERT INTO messages (parent_id,quote_id,tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,flagged,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(parentId, quoteId, tag, body, ident.nick, ident.avatar, ident.hue, dh, ih, admin ? 1 : 0, visibility, status, flagged, t, pubAt, me.id, anon ? 1 : 0).run();
  const id = ins.meta.last_row_id;

  if (!isPost && status === 'approved') {
    await c.env.DB.prepare('UPDATE messages SET reply_count=reply_count+1, score=score+2 WHERE id=?').bind(parentId).run();
    if (par.user_id && par.user_id !== me.id) {
      await notifyUser(c, par.user_id, admin ? '🛡️ رد من الإدارة على رسالتك' : '💬 حد رد على رسالتك', `${anon ? 'طالب مجهول' : me.name}: ${body.slice(0, 80)}`, siteUrl(c.env) + '#vw', 'replies');
    }
  }
  if ((isPost && !admin) || (flagged && !isPost)) {
    tg(c, `${priv ? '🔒 رسالة خاصة' : isPost ? '📨 رسالة جديدة' : '🚩 رد محتاج مراجعة'} — ${TAG_LABEL[tag]}\n${me.name} (@${me.username})${anon ? ' [مجهول للناس]' : ''}\n\n${body.slice(0, 300)}\n\n${adminLink(c)}`);
  }
  const row = { id, parent_id: parentId, quote_id: quoteId, tag, body, nick: ident.nick, avatar: ident.avatar, hue: ident.hue, is_admin: admin ? 1 : 0, progress: null, pinned: 0, reply_count: 0, react_json: '{}',
    created_at: t, user_id: me.id, anon: anon ? 1 : 0, un: me.name, uu: me.username, ur: me.role, uv: me.avatar_ver, ue: me.avatar_ext, qn: quote && quote.nick, qb: quote && quote.body };
  return c.send({ ok: true, id, status, visibility, message: pub(c, row, me, {}) }, 201);
}

async function react(c) {
  const me = await authUser(c);
  if (!memLimit('r:' + me.id, LIM.reactPerMin, 60000)) throw new HttpError(429, 'slow');
  const b = await bodyOf(c);
  const id = toInt(b.id), want = b.emoji == null ? null : String(b.emoji), dh = 'u' + me.id;
  if (want !== null && !EMOJIS.includes(want)) throw new HttpError(400, 'bad');
  const m = id && await c.env.DB.prepare('SELECT id,parent_id,status,visibility,user_id FROM messages WHERE id=?').bind(id).first();
  if (!m || m.status !== 'approved' || m.visibility !== 'public') throw new HttpError(404, 'notfound');
  const cur = await c.env.DB.prepare('SELECT emoji FROM reactions WHERE message_id=? AND device_hash=?').bind(id, dh).first();
  const old = cur ? cur.emoji : null;
  if (old !== want) {
    const bump = (e, d) => c.env.DB.prepare(
      `UPDATE messages SET react_json=json_set(react_json,'$."${e}"',MAX(0,COALESCE(json_extract(react_json,'$."${e}"'),0)+?)), score=MAX(0,score+?) WHERE id=?`
    ).bind(d, m.parent_id === null ? d : 0, id);
    const st = [];
    if (old) st.push(bump(old, -1));
    if (want) st.push(bump(want, 1));
    if (!want) st.push(c.env.DB.prepare('DELETE FROM reactions WHERE message_id=? AND device_hash=?').bind(id, dh));
    else st.push(c.env.DB.prepare('INSERT INTO reactions (message_id,device_hash,emoji,created_at) VALUES (?,?,?,?) ON CONFLICT(message_id,device_hash) DO UPDATE SET emoji=excluded.emoji').bind(id, dh, want, Date.now()));
    await c.env.DB.batch(st);
  }
  const row = await c.env.DB.prepare('SELECT react_json FROM messages WHERE id=?').bind(id).first();
  return c.send({ ok: true, reactions: safeJson(row.react_json), my: want });
}

async function report(c) {
  const me = await authUser(c);
  const b = await bodyOf(c);
  const id = toInt(b.id), dh = 'u' + me.id;
  const reason = REASONS.includes(b.reason) ? b.reason : 'other';
  const m = id && await c.env.DB.prepare(`SELECT m.*, u.role AS ur FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.id=?`).bind(id).first();
  if (!m || m.status !== 'approved' || m.visibility !== 'public' || m.is_admin || isAdminRole(m.ur)) throw new HttpError(404, 'notfound');
  const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE device_hash=? AND created_at>?').bind(dh, Date.now() - 864e5).first();
  if (n.n >= LIM.reportsPerDay) throw new HttpError(429, 'daily');
  const ins = await c.env.DB.prepare('INSERT OR IGNORE INTO reports (message_id,device_hash,reason,created_at) VALUES (?,?,?,?)').bind(id, dh, reason, Date.now()).run();
  if (!ins.meta.changes) return c.send({ ok: true, dup: true });
  await c.env.DB.prepare('UPDATE messages SET report_count=report_count+1 WHERE id=?').bind(id).run();
  const cnt = (await c.env.DB.prepare('SELECT report_count FROM messages WHERE id=?').bind(id).first()).report_count;
  let hidden = false;
  if (cnt >= LIM.autoHide) { await setStatus(c, { ...m, report_count: cnt }, 'hidden'); hidden = true; }
  if (cnt === 1 || hidden) tg(c, `${hidden ? '🙈 اتخفت أوتوماتيك' : '⚑ بلاغ جديد'} (${cnt}) — ${REASON_LABEL[reason]}\n${m.nick}: ${m.body.slice(0, 200)}\n\n${adminLink(c)}`);
  return c.send({ ok: true, hidden });
}
async function deleteOwn(c) {
  const me = await authUser(c);
  const b = await bodyOf(c);
  const m = await c.env.DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.id)).first();
  if (!m || m.user_id !== me.id) throw new HttpError(404, 'notfound');
  await deleteMessage(c, m);
  return c.send({ ok: true });
}

/* ---------- moderation helpers ---------- */
async function setStatus(c, m, ns) {
  const wasLive = m.status === 'approved' && m.visibility === 'public';
  const nowLive = ns === 'approved' && m.visibility === 'public';
  const st = [c.env.DB.prepare('UPDATE messages SET status=?, pub_at=? WHERE id=?').bind(ns, nowLive && !wasLive ? Date.now() : m.pub_at, m.id)];
  if (m.parent_id && wasLive !== nowLive) {
    const d = nowLive ? 1 : -1;
    st.push(c.env.DB.prepare('UPDATE messages SET reply_count=MAX(0,reply_count+?), score=MAX(0,score+?) WHERE id=?').bind(d, 2 * d, m.parent_id));
  }
  await c.env.DB.batch(st);
}
async function deleteMessage(c, m) {
  const wasLive = m.status === 'approved' && m.visibility === 'public';
  const DB = c.env.DB;
  const st = [
    DB.prepare('DELETE FROM reactions WHERE message_id IN (SELECT id FROM messages WHERE id=? OR parent_id=?)').bind(m.id, m.id),
    DB.prepare('DELETE FROM reports WHERE message_id IN (SELECT id FROM messages WHERE id=? OR parent_id=?)').bind(m.id, m.id),
    DB.prepare('DELETE FROM messages WHERE id=? OR parent_id=?').bind(m.id, m.id)
  ];
  if (m.parent_id && wasLive) st.push(DB.prepare('UPDATE messages SET reply_count=MAX(0,reply_count-1), score=MAX(0,score-2) WHERE id=?').bind(m.parent_id));
  await DB.batch(st);
}

/* ===================== notifications: Web Push + news feed ===================== */

const PUSH_CHUNK = env => Math.min(40, Math.max(1, parseInt(env.PUSH_CHUNK, 10) || 6));
const pushReady = env => !!(env.VAPID_PUBLIC && env.VAPID_PRIVATE);

/* ---- VAPID (RFC 8292) ---- */
let vapidKeyCache = null;
async function vapidSigningKey(env) {
  const pub = unb64u(env.VAPID_PUBLIC);
  if (vapidKeyCache && vapidKeyCache.pub === env.VAPID_PUBLIC) return vapidKeyCache.key;
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: env.VAPID_PRIVATE, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidKeyCache = { pub: env.VAPID_PUBLIC, key };
  return key;
}
const jwtCache = new Map();
async function vapidAuth(env, endpoint) {
  const aud = new URL(endpoint).origin, t = Math.floor(Date.now() / 1000);
  const hit = jwtCache.get(aud);
  if (hit && hit.exp - t > 3600) return hit.header;
  const exp = t + 12 * 3600;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp, sub: env.VAPID_SUBJECT || 'mailto:admin@example.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidSigningKey(env), enc.encode(`${head}.${claims}`));
  const header = `vapid t=${head}.${claims}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
  jwtCache.set(aud, { exp, header });
  return header;
}

/* ---- payload encryption: RFC 8291 (aes128gcm) ---- */
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function newEphemeral() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)) };
}
/* eph / salt can be injected (used by the RFC test vector); in production they are random */
async function encryptPayload(p256dh, authSecret, plaintext, eph, salt) {
  const ua = unb64u(p256dh), auth = unb64u(authSecret);
  salt = salt || crypto.getRandomValues(new Uint8Array(16));
  eph = eph || await newEphemeral();
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.priv, 256));
  const keyInfo = new Uint8Array([...enc.encode('WebPush: info\0'), ...ua, ...eph.pub]);
  const ikm = await hkdf(auth, ecdh, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const data = new Uint8Array(plaintext.length + 1); data.set(plaintext); data[plaintext.length] = 2;   // 0x02 = last record
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, data));
  const out = new Uint8Array(16 + 4 + 1 + eph.pub.length + ct.length);
  out.set(salt, 0); new DataView(out.buffer).setUint32(16, 4096); out[20] = eph.pub.length; out.set(eph.pub, 21); out.set(ct, 21 + eph.pub.length);
  return out;
}

/* returns 'ok' | 'gone' (subscription is dead) | 'retry' */
async function sendOnePush(env, sub, body, eph, opts = {}) {
  try {
    const payload = await encryptPayload(sub.p256dh, sub.auth, body, eph);
    const r = await fetch(sub.endpoint, {
      method: 'POST',
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(opts.ttl || 86400), Urgency: opts.urgency || 'normal', Authorization: await vapidAuth(env, sub.endpoint) },
      body: payload
    });
    if (r.body) r.body.cancel();
    if (r.status >= 200 && r.status < 300) return 'ok';
    if (r.status === 404 || r.status === 410) return 'gone';
    return 'retry';
  } catch (_) { return 'retry'; }
}

/* ---- who gets a job ---- */
function audienceSql(job) {
  const topic = `(',' || topics || ',') LIKE ?`;
  if (String(job.audience).startsWith('user:')) return { sql: `${topic} AND user_id=?`, params: [`%,${job.topic},%`, toInt(String(job.audience).slice(5))] };
  return { sql: topic, params: [`%,${job.topic},%`] };
}
async function processChunk(env, jobId, ids) {
  const DB = env.DB;
  const job = await DB.prepare('SELECT * FROM push_jobs WHERE id=?').bind(jobId).first();
  if (!job || !ids.length) return { sent: 0, failed: 0 };
  const ph = ids.map(() => '?').join(',');
  const subs = (await DB.prepare(`SELECT * FROM push_subs WHERE id IN (${ph})`).bind(...ids).all()).results;
  const body = enc.encode(JSON.stringify({ title: job.title, body: job.body, url: job.url || siteUrl(env), tag: `${job.topic}-${job.id}`, ts: Date.now() })).slice(0, 3000);
  const eph = await newEphemeral();              // one ephemeral key per chunk keeps CPU low
  let sent = 0, failed = 0; const dead = [], bumped = [];
  for (const s of subs) {
    const r = await sendOnePush(env, s, body, eph, { urgency: job.topic === 'news' ? 'high' : 'normal' });
    if (r === 'ok') { sent++; if (s.fails) bumped.push([s.id, 0]); }
    else if (r === 'gone') { failed++; dead.push(s.id); }
    else { failed++; if (s.fails + 1 >= 5) dead.push(s.id); else bumped.push([s.id, s.fails + 1]); }
  }
  failed += ids.length - subs.length;           // subscriptions that disappeared meanwhile
  const st = [DB.prepare(`UPDATE push_jobs SET sent=sent+?, failed=failed+?, status=CASE WHEN sent+?+failed+?>=total THEN 'done' ELSE status END WHERE id=?`).bind(sent, failed, sent, failed, jobId)];
  for (const id of dead) st.push(DB.prepare('DELETE FROM push_subs WHERE id=?').bind(id));
  for (const [id, f] of bumped) st.push(DB.prepare('UPDATE push_subs SET fails=? WHERE id=?').bind(f, id));
  await DB.batch(st);
  return { sent, failed };
}

/* creates the job and fans it out through the Queue (or leaves it to the cron when there is no Queue) */
async function enqueuePush(c, { title, body, url, topic, audience, by }) {
  const env = c.env, DB = env.DB;
  topic = TOPICS.includes(topic) ? topic : 'news'; audience = audience || 'all';
  const job = { title: String(title).slice(0, 90), body: String(body).slice(0, 300), url: url || null, topic, audience };
  const { sql, params } = audienceSql(job);
  const ids = (await DB.prepare(`SELECT id FROM push_subs WHERE ${sql} ORDER BY id LIMIT 20000`).bind(...params).all()).results.map(r => r.id);
  const ins = await DB.prepare('INSERT INTO push_jobs (title,body,url,topic,audience,total,status,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(job.title, job.body, job.url, topic, audience, ids.length, ids.length ? (env.PUSH_QUEUE ? 'sending' : 'queued') : 'done', Date.now(), by || null).run();
  const jobId = ins.meta.last_row_id;
  if (ids.length && env.PUSH_QUEUE) {
    const n = PUSH_CHUNK(env), msgs = [];
    for (let i = 0; i < ids.length; i += n) msgs.push({ body: { jobId, ids: ids.slice(i, i + n) } });
    for (let i = 0; i < msgs.length; i += 100) await env.PUSH_QUEUE.sendBatch(msgs.slice(i, i + 100));
  }
  return { jobId, total: ids.length };
}
async function notifyUser(c, userId, title, body, url, topic) {
  if (!pushReady(c.env) || !userId) return;
  try {
    const key = `n:${userId}:${topic}`;
    if (!memLimit(key, 3, 600000)) return;            // at most 3 per 10 min per user and topic (per isolate)
    await enqueuePush(c, { title, body, url, topic, audience: 'user:' + userId });
  } catch (e) { console.error('notifyUser', String(e && e.message || e)); }
}
async function announce(c, { kind, title, body, url, by, push }) {
  const ann = await c.env.DB.prepare('INSERT INTO announcements (kind,title,body,url,created_at,created_by) VALUES (?,?,?,?,?,?)')
    .bind(kind || 'news', String(title).slice(0, 90), String(body).slice(0, 300), url || null, Date.now(), by || null).run();
  let job = null;
  if (push !== false && pushReady(c.env)) job = await enqueuePush(c, { title, body, url, topic: kind === 'drive' ? 'drive' : 'news', by });
  return { id: ann.meta.last_row_id, job };
}

/* ---- queue consumer + cron fallback ---- */
async function pushQueue(batch, env) {
  for (const msg of batch.messages) {
    try { await processChunk(env, msg.body.jobId, msg.body.ids); msg.ack(); }
    catch (e) { console.error('push chunk', String(e && e.message || e)); msg.retry({ delaySeconds: 30 }); }
  }
}
async function pushCronTick(env) {
  if (env.PUSH_QUEUE || !pushReady(env)) return;
  const job = await env.DB.prepare(`SELECT * FROM push_jobs WHERE status='queued' ORDER BY id LIMIT 1`).first();
  if (!job) return;
  const { sql, params } = audienceSql(job);
  const ids = (await env.DB.prepare(`SELECT id FROM push_subs WHERE id>? AND ${sql} ORDER BY id LIMIT ?`).bind(job.cursor, ...params, PUSH_CHUNK(env)).all()).results.map(r => r.id);
  if (!ids.length) { await env.DB.prepare(`UPDATE push_jobs SET status='done' WHERE id=?`).bind(job.id).run(); return; }
  await env.DB.prepare('UPDATE push_jobs SET cursor=? WHERE id=?').bind(ids[ids.length - 1], job.id).run();
  await processChunk(env, job.id, ids);
}

/* ---- endpoints ---- */
async function appConfig(c) {
  const e = c.env;
  return c.send({
    ok: true, site: siteUrl(e), google: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), github: !!(e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET),
    mail: ['gas', 'brevo', 'resend', 'log'].includes((e.MAIL_PROVIDER || '').toLowerCase()), captcha: e.TURNSTILE_SITEKEY || '', push: pushReady(e), vapid: e.VAPID_PUBLIC || ''
  });
}
async function pushSubscribe(c) {
  const b = await bodyOf(c), me = await authUser(c, false);
  const s = b.sub || {};
  if (!pushReady(c.env)) throw new HttpError(503, 'push_off');
  if (typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 600 || !s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string') throw new HttpError(400, 'bad');
  if (unb64u(s.keys.p256dh).length !== 65 || unb64u(s.keys.auth).length !== 16) throw new HttpError(400, 'bad');
  await rate(c, 'sub:' + clientIp(c), 20, 3600e3);
  const topics = Array.isArray(b.topics) ? b.topics.filter(t => TOPICS.includes(t)).join(',') : 'news,drive,replies,dm';
  await c.env.DB.prepare(
    `INSERT INTO push_subs (endpoint,p256dh,auth,user_id,topics,created_at,ua) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, user_id=COALESCE(excluded.user_id, user_id), fails=0`
  ).bind(s.endpoint, s.keys.p256dh, s.keys.auth, me ? me.id : null, topics, Date.now(), (c.req.headers.get('User-Agent') || '').slice(0, 100)).run();
  return c.send({ ok: true });
}
async function pushUnsubscribe(c) {
  const b = await bodyOf(c);
  if (typeof b.endpoint === 'string') await c.env.DB.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(b.endpoint).run();
  return c.send({ ok: true });
}
async function pushTopics(c) {
  const b = await bodyOf(c);
  if (typeof b.endpoint !== 'string') throw new HttpError(400, 'bad');
  if (Array.isArray(b.topics)) {
    const topics = b.topics.filter(t => TOPICS.includes(t)).join(',');
    await c.env.DB.prepare('UPDATE push_subs SET topics=? WHERE endpoint=?').bind(topics, b.endpoint).run();
    return c.send({ ok: true, topics: topics ? topics.split(',') : [] });
  }
  const r = await c.env.DB.prepare('SELECT topics FROM push_subs WHERE endpoint=?').bind(b.endpoint).first();
  return c.send({ ok: true, subscribed: !!r, topics: r ? (r.topics ? r.topics.split(',') : []) : [] });
}
async function pushTest(c) {
  const me = await authUser(c);
  await rate(c, 'pushtest:' + me.id, 5, 3600e3);
  const r = await enqueuePush(c, { title: '🔔 الإشعارات شغّالة!', body: `أهلاً ${me.name}، هتوصلك أخبار ERU وملفات الدرايف الجديدة هنا.`, url: siteUrl(c.env), topic: 'news', audience: 'user:' + me.id, by: me.id });
  return c.send({ ok: true, total: r.total });
}
async function newsList(c) {
  const rows = (await c.env.DB.prepare('SELECT id,kind,title,body,url,created_at FROM announcements ORDER BY id DESC LIMIT 30').all()).results;
  return c.send({ ok: true, items: rows.map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, url: r.url, ts: r.created_at })) });
}

/* ===================== Google Drive watcher ===================== */
/* A service account that has the Drive folder shared with it (Viewer) is polled by the cron.
   New files / folders anywhere under GDRIVE_FOLDER_ID become a news item + a push notification. */

const driveRoots = env => String(env.GDRIVE_FOLDER_ID || '').split(',').map(s => s.trim()).filter(Boolean);
const driveReady = env => !!(driveRoots(env).length && env.GDRIVE_SA_EMAIL && env.GDRIVE_SA_KEY);

async function kvGet(env, k) { const r = await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first(); return r ? r.v : null; }
async function kvSet(env, k, v) { await env.DB.prepare('INSERT INTO kv (k,v,updated_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at').bind(k, String(v), Date.now()).run(); }

async function pemKey(pem) {
  const body = String(pem).replace(/\\n/g, '\n').replace(/-----(BEGIN|END)[A-Z ]*-----/g, '').replace(/\s+/g, '');
  return crypto.subtle.importKey('pkcs8', unb64(body), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}
async function googleToken(env) {
  const cached = safeJson(await kvGet(env, 'g_token'));
  if (cached.token && cached.exp > Date.now() + 60000) return cached.token;
  const t = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64u(enc.encode(JSON.stringify({ iss: env.GDRIVE_SA_EMAIL, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3500 })));
  const sig = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await pemKey(env.GDRIVE_SA_KEY), enc.encode(`${head}.${claims}`)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('drive token: ' + (j.error_description || j.error || r.status));
  await kvSet(env, 'g_token', JSON.stringify({ token: j.access_token, exp: Date.now() + (j.expires_in || 3500) * 1000 }));
  return j.access_token;
}
async function gGet(env, url, ctr) {
  if (ctr.left-- <= 0) throw new Error('budget');
  const token = await googleToken(env);
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('drive ' + r.status);
  return r.json();
}

/* walks up the folder chain; returns the names below the watched root, or null when the file is outside it */
async function drivePath(env, folderId, roots, ctr) {
  const names = []; let cur = folderId;
  for (let hop = 0; hop < 10 && cur; hop++) {
    if (roots.includes(cur)) return { names: names.reverse(), top: names.length ? names[0] : null };
    let f = await env.DB.prepare('SELECT * FROM drive_folders WHERE id=?').bind(cur).first();
    if (!f) {
      const j = await gGet(env, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cur)}?fields=id,name,parents&supportsAllDrives=true`, ctr);
      f = { id: j.id, name: j.name, parent: (j.parents || [])[0] || null };
      await env.DB.prepare('INSERT OR REPLACE INTO drive_folders (id,name,parent) VALUES (?,?,?)').bind(f.id, f.name, f.parent).run();
    }
    names.push(f.name); cur = f.parent;
  }
  return null;
}

async function driveTick(env, ctxObj) {
  if (!driveReady(env)) return { skipped: 'not_configured' };
  const roots = driveRoots(env), ctr = { left: 34 };
  let page = await kvGet(env, 'drive_page');
  if (!page) {                                        // first run: remember "now", announce nothing
    const j = await gGet(env, 'https://www.googleapis.com/drive/v3/changes/startPageToken?supportsAllDrives=true', ctr);
    await kvSet(env, 'drive_page', j.startPageToken); await kvSet(env, 'drive_started', Date.now());
    return { init: true };
  }
  const fresh = []; let seenCount = 0;
  try {
    for (let guard = 0; guard < 6 && page; guard++) {
      const j = await gGet(env, `https://www.googleapis.com/drive/v3/changes?pageToken=${encodeURIComponent(page)}&pageSize=100&includeRemoved=false&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,parents,trashed,webViewLink))`, ctr);
      for (const ch of j.changes || []) {
        const f = ch.file;
        if (ch.removed || !f || f.trashed) continue;
        const known = await env.DB.prepare('SELECT 1 FROM drive_files WHERE file_id=?').bind(f.id).first();
        if (known) { seenCount++; continue; }
        const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
        const p = (f.parents && f.parents[0]) ? await drivePath(env, f.parents[0], roots, ctr) : null;
        const link = f.webViewLink || (isFolder ? `https://drive.google.com/drive/folders/${f.id}` : `https://drive.google.com/file/d/${f.id}/view`);
        await env.DB.prepare('INSERT OR REPLACE INTO drive_files (file_id,name,is_folder,path,link,seen_at) VALUES (?,?,?,?,?,?)').bind(f.id, f.name, isFolder ? 1 : 0, p ? p.names.join(' › ') : null, link, Date.now()).run();
        if (p) fresh.push({ id: f.id, name: f.name, isFolder, path: p.names, top: p.top, link });
      }
      page = j.nextPageToken || j.newStartPageToken || page;
      await kvSet(env, 'drive_page', page);            // only moved forward after a whole page was handled
      if (!j.nextPageToken) break;
    }
  } catch (e) {
    console.error('driveTick', String(e && e.message || e));
    if (String(e && e.message) !== 'budget') { await kvSet(env, 'drive_error', `${Date.now()}|${String(e.message || e).slice(0, 120)}`); }
  }
  await kvSet(env, 'drive_last', Date.now());
  const made = await announceDriveBatch(ctxObj, env, fresh);
  return { found: fresh.length, announced: made, known: seenCount };
}

async function announceDriveBatch(ctxObj, env, fresh) {
  if (!fresh.length) return 0;
  const groups = new Map();
  for (const f of fresh) { const k = f.top || 'الدرايف'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  let made = 0;
  const c = ctxObj || { env, ctx: { waitUntil() {} } };
  c.env = env;
  for (const [top, items] of [...groups].slice(0, 6)) {
    const files = items.filter(i => !i.isFolder), shown = files.length ? files : items;
    let title, body, url = shown[0].link;
    if (shown.length === 1) {
      const f = shown[0];
      title = f.isFolder ? '📂 فولدر جديد على الدرايف' : '📄 ملف جديد على الدرايف';
      body = `${f.name}${f.path.length ? ' — ' + f.path.join(' › ') : ''}`;
    } else {
      title = `📁 ${shown.length} ملفات جديدة على الدرايف`;
      body = shown.slice(0, 3).map(i => i.name).join('، ') + (shown.length > 3 ? ` و${shown.length - 3} كمان` : '') + (top !== 'الدرايف' ? ` — ${top}` : '');
    }
    await announce(c, { kind: 'drive', title, body, url });
    made++;
  }
  return made;
}

/* ===================== admin ===================== */

function adminRow(c, m, extra) {
  const named = m.user_id && m.un != null;
  return {
    id: m.id, parent: m.parent_id, tag: m.tag, body: m.body,
    nick: named ? m.un : m.nick, username: named ? m.uu : null, avatar: named ? avatarUrl(c, { id: m.user_id, avatar_ver: m.uv, avatar_ext: m.ue }) : null, emoji: m.avatar, hue: m.hue,
    anon: !!m.anon, userId: m.user_id || null, email: named ? m.ue_mail : null, uniId: named ? m.uni : null,
    admin: !!m.is_admin, visibility: m.visibility, status: m.status, flagged: !!m.flagged, pinned: !!m.pinned,
    progress: m.progress || null, replies: m.reply_count, reports: m.report_count, reactions: safeJson(m.react_json), ts: m.created_at, ...extra
  };
}
const ADM_SQL = `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue, u.email AS ue_mail, u.uni_id AS uni FROM messages m LEFT JOIN users u ON u.id=m.user_id`;

async function adminList(c) {
  await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const views = {
    pending: [`${ADM_SQL} WHERE m.status='pending' AND m.visibility='public' ORDER BY m.created_at DESC LIMIT 60`, []],
    private: [`${ADM_SQL} WHERE m.visibility='private' AND m.is_admin=0 ORDER BY m.created_at DESC LIMIT 60`, []],
    reported: [`${ADM_SQL} WHERE m.report_count>0 ORDER BY m.report_count DESC, m.created_at DESC LIMIT 60`, []],
    hidden: [`${ADM_SQL} WHERE m.status='hidden' ORDER BY m.created_at DESC LIMIT 60`, []],
    published: [`${ADM_SQL} WHERE m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.id<? ORDER BY m.id DESC LIMIT 30`, [toInt(b.before) || 2147483647]]
  };
  const v = views[b.view] || views.pending;
  const rows = (await DB.prepare(v[0]).bind(...v[1]).all()).results;
  let reasons = {}, thread = {};
  if (b.view === 'reported' && rows.length) {
    const ph = rows.map(() => '?').join(',');
    const rr = (await DB.prepare(`SELECT message_id, reason, COUNT(*) AS n FROM reports WHERE message_id IN (${ph}) GROUP BY message_id, reason`).bind(...rows.map(r => r.id)).all()).results;
    for (const x of rr) (reasons[x.message_id] = reasons[x.message_id] || []).push(`${REASON_LABEL[x.reason] || x.reason} ×${x.n}`);
  }
  if (b.view === 'private' && rows.length) {
    const ph = rows.map(() => '?').join(',');
    const ar = (await DB.prepare(`SELECT m.*, u.name AS un FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.parent_id IN (${ph}) AND m.is_admin=1 ORDER BY m.id ASC`).bind(...rows.map(r => r.id)).all()).results;
    for (const x of ar) (thread[x.parent_id] = thread[x.parent_id] || []).push({ id: x.id, body: x.body, ts: x.created_at, by: x.un || 'الإدارة' });
  }
  return c.send({ items: rows.map(r => adminRow(c, r, { why: reasons[r.id] || [], mine: thread[r.id] || [] })) });
}
async function adminThread(c) {
  await requireAdmin(c);
  const b = await bodyOf(c);
  const rows = (await c.env.DB.prepare(`${ADM_SQL} WHERE m.parent_id=? ORDER BY m.id ASC LIMIT 150`).bind(toInt(b.id)).all()).results;
  return c.send({ items: rows.map(r => adminRow(c, r, { why: [], mine: [] })) });
}
async function adminSummary(c) {
  await requireAdmin(c);
  const r = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM messages WHERE status='pending' AND visibility='public') AS pending,
            (SELECT COUNT(*) FROM messages WHERE visibility='private' AND status='pending') AS priv,
            (SELECT COUNT(*) FROM messages WHERE report_count>0) AS reported,
            (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM push_subs) AS subs`).first();
  return c.send(r);
}
async function adminAct(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const m = await DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.id)).first();
  if (!m) throw new HttpError(404, 'notfound');
  switch (b.action) {
    case 'approve':
      if (m.visibility === 'private') await DB.prepare(`UPDATE messages SET status='approved' WHERE id=?`).bind(m.id).run();
      else {
        await setStatus(c, m, 'approved');
        if (!m.parent_id && m.user_id) await notifyUser(c, m.user_id, '✅ رسالتك اتنشرت', m.body.slice(0, 80), siteUrl(c.env) + '#vw', 'replies');
      }
      break;
    case 'hide': await setStatus(c, m, 'hidden'); break;
    case 'dismiss':
      await DB.batch([DB.prepare('DELETE FROM reports WHERE message_id=?').bind(m.id), DB.prepare('UPDATE messages SET report_count=0 WHERE id=?').bind(m.id)]);
      if (m.status === 'hidden') await setStatus(c, m, 'approved');
      break;
    case 'publish':
      if (m.parent_id) throw new HttpError(400, 'bad');
      await DB.prepare(`UPDATE messages SET visibility='public', status='approved', pub_at=? WHERE id=?`).bind(Date.now(), m.id).run();
      break;
    case 'pin': case 'unpin':
      if (m.parent_id) throw new HttpError(400, 'bad');
      await DB.prepare('UPDATE messages SET pinned=? WHERE id=?').bind(b.action === 'pin' ? 1 : 0, m.id).run();
      break;
    case 'progress': {
      const v = b.value == null || b.value === '' ? null : String(b.value);
      if (v !== null && !PROGRESS.includes(v)) throw new HttpError(400, 'bad');
      await DB.prepare('UPDATE messages SET progress=? WHERE id=?').bind(v, m.id).run();
      if (v && m.user_id) await notifyUser(c, m.user_id, v === 'done' ? '🎉 اقتراحك اتنفّذ!' : v === 'studying' ? '👀 اقتراحك بيتدرس' : '📝 تحديث على رسالتك', m.body.slice(0, 80), siteUrl(c.env) + '#vw', 'replies');
      break;
    }
    case 'delete': await deleteMessage(c, m); break;
    case 'ban': {
      if (!m.user_id) throw new HttpError(400, 'bad');
      const t = await DB.prepare('SELECT role FROM users WHERE id=?').bind(m.user_id).first();
      if (t && isAdminRole(t.role)) throw new HttpError(403, 'forbidden');
      await DB.batch([DB.prepare('UPDATE users SET banned=1 WHERE id=?').bind(m.user_id), DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(m.user_id)]);
      if (m.status !== 'hidden') await setStatus(c, m, 'hidden');
      break;
    }
    default: throw new HttpError(400, 'bad');
  }
  await audit(c, me, 'msg.' + b.action, m.id);
  return c.send({ ok: true });
}
async function adminReply(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const body = clean(b.body);
  if (body.length < 1 || body.length > LIM.body) throw new HttpError(400, 'short');
  const par = await DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.parent)).first();
  if (!par || par.parent_id !== null) throw new HttpError(404, 'notfound');
  let quoteId = null; const qid = toInt(b.quote);
  if (qid) { const qm = await DB.prepare('SELECT id FROM messages WHERE id=? AND parent_id=?').bind(qid, par.id).first(); if (qm) quoteId = qm.id; }
  const live = par.status === 'approved' && par.visibility === 'public', t = Date.now();
  const ins = await DB.prepare(
    `INSERT INTO messages (parent_id,quote_id,tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,?,?,1,?,'approved',?,?,?,0)`
  ).bind(par.id, quoteId, par.tag, body, me.name, '🛡️', 45, 'u' + me.id, 'admin', par.visibility, t, t, me.id).run();
  if (live) await DB.prepare('UPDATE messages SET reply_count=reply_count+1, score=score+2 WHERE id=?').bind(par.id).run();
  if (par.user_id) await notifyUser(c, par.user_id, `🛡️ رد من ${me.name}`, body.slice(0, 90), siteUrl(c.env) + '#vw', 'replies');
  await audit(c, me, 'msg.reply', par.id);
  return c.send({ ok: true, id: ins.meta.last_row_id });
}
async function adminPost(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  const body = clean(b.body);
  if (body.length < 2 || body.length > LIM.body) throw new HttpError(400, 'short');
  const tag = TAGS.includes(b.tag) ? b.tag : 'opinion', t = Date.now();
  const ins = await c.env.DB.prepare(
    `INSERT INTO messages (tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,pinned,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,1,'public','approved',?,?,?,?,0)`
  ).bind(tag, body, me.name, '🛡️', 45, 'u' + me.id, 'admin', b.pin ? 1 : 0, t, t, me.id).run();
  await audit(c, me, 'msg.post', ins.meta.last_row_id);
  return c.send({ ok: true, id: ins.meta.last_row_id });
}

/* ---------- people ---------- */
function userRow(u, extra) {
  return { id: u.id, name: u.name, username: u.username, email: u.email, uniId: u.uni_id || '', role: u.role, banned: !!u.banned, verified: !!u.email_verified,
    created: u.created_at, lastLogin: u.last_login || null, avatar: null, ...extra };
}
async function adminUsers(c) {
  await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const q = oneLine(b.q || '').slice(0, 60).toLowerCase();
  let rows;
  if (q) {
    const like = `%${q.replace(/[%_]/g, '')}%`;
    rows = (await DB.prepare(`SELECT * FROM users WHERE lower(name) LIKE ? OR email LIKE ? OR username LIKE ? OR lower(uni_id) LIKE ? ORDER BY id DESC LIMIT 40`).bind(like, like, like, like).all()).results;
  } else rows = (await DB.prepare('SELECT * FROM users ORDER BY id DESC LIMIT 40').all()).results;
  const dup = {};
  const ids = [...new Set(rows.map(r => r.uni_id).filter(Boolean))];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    for (const r of (await DB.prepare(`SELECT uni_id, COUNT(*) AS n FROM users WHERE uni_id IN (${ph}) GROUP BY uni_id`).bind(...ids).all()).results) dup[r.uni_id] = r.n;
  }
  return c.send({ items: rows.map(u => userRow(u, { avatar: avatarUrl(c, u), dupUni: (dup[u.uni_id] || 0) > 1 })) });
}
async function adminUserAct(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const u = await DB.prepare('SELECT * FROM users WHERE id=?').bind(toInt(b.id)).first();
  if (!u) throw new HttpError(404, 'notfound');
  if (u.id === me.id && b.action !== 'noop') throw new HttpError(400, 'self');
  if (u.role === 'owner') throw new HttpError(403, 'forbidden');
  const ownerOnly = me.role === 'owner';
  switch (b.action) {
    case 'ban': {
      if (isAdminRole(u.role) && !ownerOnly) throw new HttpError(403, 'forbidden');
      const identityStatements=await identityBanSetStatements(c,u,me);
      await DB.batch([DB.prepare('UPDATE users SET banned=1 WHERE id=?').bind(u.id),DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),...identityStatements]);
      break;
    }
    case 'unban': {
      const identityStatements=await identityBanClearStatements(c,u);
      await DB.batch([DB.prepare('UPDATE users SET banned=0 WHERE id=?').bind(u.id),...identityStatements]);
      break;
    }
    case 'promote': if (!ownerOnly) throw new HttpError(403, 'owner_only'); await DB.prepare(`UPDATE users SET role='admin' WHERE id=?`).bind(u.id).run(); break;
    case 'demote': if (!ownerOnly) throw new HttpError(403, 'owner_only'); await DB.prepare(`UPDATE users SET role='user' WHERE id=?`).bind(u.id).run(); break;
    default: throw new HttpError(400, 'bad');
  }
  await audit(c, me, 'user.' + b.action, u.id);
  return c.send({ ok: true });
}
async function adminAdmins(c) {
  await requireAdmin(c);
  const rows = (await c.env.DB.prepare(`SELECT * FROM users WHERE role IN ('admin','owner') ORDER BY role DESC, id`).all()).results;
  const inv = (await c.env.DB.prepare('SELECT email, created_at FROM admin_invites ORDER BY created_at DESC').all()).results;
  return c.send({ items: rows.map(u => userRow(u, { avatar: avatarUrl(c, u) })), invites: inv.map(i => ({ email: i.email, ts: i.created_at })) });
}
/* owner adds an admin by e-mail / username / university id (or invites an e-mail that has not registered yet) */
async function adminAddAdmin(c) {
  const me = await requireAdmin(c);
  if (me.role !== 'owner') throw new HttpError(403, 'owner_only');
  const b = await bodyOf(c), DB = c.env.DB;
  const id = oneLine(b.ident).toLowerCase();
  if (!id) throw new HttpError(400, 'bad');
  let u = id.includes('@') ? await byEmail(c, id) : await DB.prepare('SELECT * FROM users WHERE username=? OR lower(uni_id)=? LIMIT 1').bind(id, id).first();
  if (u) { if (u.banned) throw new HttpError(400, 'banned'); await DB.prepare(`UPDATE users SET role=CASE WHEN role='owner' THEN role ELSE 'admin' END WHERE id=?`).bind(u.id).run(); await audit(c, me, 'admin.add', u.id); return c.send({ ok: true, user: u.name }); }
  if (!isEmail(id)) throw new HttpError(404, 'notfound');
  await DB.prepare('INSERT OR REPLACE INTO admin_invites (email,invited_by,created_at) VALUES (?,?,?)').bind(id, me.id, Date.now()).run();
  await audit(c, me, 'admin.invite', id);
  return c.send({ ok: true, invited: id });
}
async function adminRemoveInvite(c) {
  const me = await requireAdmin(c);
  if (me.role !== 'owner') throw new HttpError(403, 'owner_only');
  const b = await bodyOf(c);
  await c.env.DB.prepare('DELETE FROM admin_invites WHERE email=?').bind(oneLine(b.email).toLowerCase()).run();
  return c.send({ ok: true });
}

/* ---------- notifications ---------- */
async function adminPushSend(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  const title = oneLine(b.title).slice(0, 90), body = oneLine(b.body).slice(0, 300);
  if (title.length < 2 || body.length < 2) throw new HttpError(400, 'short');
  const url = typeof b.url === 'string' && /^https?:\/\//.test(b.url) ? b.url.slice(0, 400) : null;
  await rate(c, 'pushsend:' + me.id, 20, 3600e3);
  const r = await announce(c, { kind: 'news', title, body, url, by: me.id, push: true });
  await audit(c, me, 'push.send', r.id, { title });
  return c.send({ ok: true, announcement: r.id, job: r.job, pushEnabled: pushReady(c.env) });
}
async function adminPushJobs(c) {
  await requireAdmin(c);
  const jobs = (await c.env.DB.prepare('SELECT id,title,body,topic,audience,total,sent,failed,status,created_at FROM push_jobs ORDER BY id DESC LIMIT 20').all()).results;
  const subs = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
  const ann = (await c.env.DB.prepare('SELECT id,kind,title,body,url,created_at FROM announcements ORDER BY id DESC LIMIT 20').all()).results;
  return c.send({ ok: true, subs: subs.n, jobs: jobs.map(j => ({ ...j, ts: j.created_at })), announcements: ann.map(a => ({ ...a, ts: a.created_at })) });
}
async function adminAnnounceDelete(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  await c.env.DB.prepare('DELETE FROM announcements WHERE id=?').bind(toInt(b.id)).run();
  await audit(c, me, 'announce.delete', b.id);
  return c.send({ ok: true });
}

/* ---------- drive + health ---------- */
async function adminDriveStatus(c) {
  await requireAdmin(c);
  const e = c.env, DB = e.DB;
  const [last, started, err] = await Promise.all([kvGet(e, 'drive_last'), kvGet(e, 'drive_started'), kvGet(e, 'drive_error')]);
  const files = await DB.prepare('SELECT COUNT(*) AS n FROM drive_files WHERE path IS NOT NULL').first();
  const recent = (await DB.prepare('SELECT name,is_folder,path,link,seen_at FROM drive_files WHERE path IS NOT NULL ORDER BY seen_at DESC LIMIT 10').all()).results;
  return c.send({ ok: true, configured: driveReady(e), roots: driveRoots(e).length, last: last ? +last : null, started: started ? +started : null, error: err || null, files: files.n,
    recent: recent.map(r => ({ name: r.name, folder: !!r.is_folder, path: r.path, link: r.link, ts: r.seen_at })) });
}
async function adminDriveCheck(c) {
  const me = await requireAdmin(c);
  await rate(c, 'drivecheck', 12, 600e3);
  const r = await driveTick(c.env, c);
  await audit(c, me, 'drive.check', null, r);
  return c.send({ ok: true, result: r });
}
async function adminStatus(c) {
  await requireAdmin(c);
  const e = c.env;
  return c.send({
    ok: true,
    checks: [
      { key: 'db', label: 'قاعدة البيانات', ok: true },
      { key: 'mail', label: 'إرسال الإيميل (رموز التحقق)', ok: ['gas', 'brevo', 'resend'].includes((e.MAIL_PROVIDER || '').toLowerCase()), hint: 'MAIL_PROVIDER + إعدادات المزوّد' },
      { key: 'google', label: 'الدخول بجوجل', ok: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), hint: 'GOOGLE_CLIENT_ID / SECRET' },
      { key: 'github', label: 'الدخول بجيت هب', ok: !!(e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET), hint: 'GITHUB_CLIENT_ID / SECRET' },
      { key: 'captcha', label: 'كابتشا Turnstile', ok: !!(e.TURNSTILE_SECRET && e.TURNSTILE_SITEKEY), hint: 'TURNSTILE_SECRET + TURNSTILE_SITEKEY' },
      { key: 'vapid', label: 'مفاتيح الإشعارات (VAPID)', ok: pushReady(e), hint: 'VAPID_PUBLIC / VAPID_PRIVATE' },
      { key: 'queue', label: 'طابور الإشعارات (Queue)', ok: !!e.PUSH_QUEUE, hint: 'Binding باسم PUSH_QUEUE (من غيره الإرسال أبطأ)' },
      { key: 'drive', label: 'مراقبة الدرايف', ok: driveReady(e), hint: 'GDRIVE_SA_EMAIL / GDRIVE_SA_KEY / GDRIVE_FOLDER_ID' },
      { key: 'owner', label: 'حساب المالك', ok: ownerEmails(e).length > 0, hint: 'OWNER_EMAIL' },
      { key: 'telegram', label: 'تنبيهات تليجرام', ok: !!(e.BOT_TOKEN && e.CHAT_ID), hint: 'BOT_TOKEN / CHAT_ID (اختياري)' }
    ],
    iterations: pwIterations(e)
  });
}


/* ===================== final exam countdown ===================== */
const DEFAULT_EXAMS = [
  { id: 'ph101', code: 'PH101', name: 'Physics', date: '2026-12-29', time: '', completed: false },
  { id: 'mth102', code: 'MTH102', name: 'Linear Algebra', date: '2027-01-02', time: '', completed: false },
  { id: 'mth101', code: 'MTH101', name: 'Mathematics-1', date: '2027-01-05', time: '', completed: false },
  { id: 'is101', code: 'IS101', name: 'Information Systems', date: '2027-01-09', time: '', completed: false },
  { id: 'hm001', code: 'HM001', name: 'English Language 1', date: '2027-01-12', time: '', completed: false },
  { id: 'cs101', code: 'CS101', name: 'Computer Science', date: '2027-01-16', time: '', completed: false }
];
const EXAM_IDS = new Set(DEFAULT_EXAMS.map(x => x.id));
async function readExamSettings(c) {
  const row = await c.env.DB.prepare('SELECT data, updated_at FROM exam_settings WHERE id=1').first();
  let stored = [];
  if (row && row.data) { try { stored = JSON.parse(row.data); } catch (_) { stored = []; } }
  const byId = new Map(Array.isArray(stored) ? stored.map(x => [x.id, x]) : []);
  const exams = DEFAULT_EXAMS.map(base => {
    const x = byId.get(base.id) || {};
    return { ...base, date: x.date || base.date, time: x.time || '', completed: x.completed === true };
  });
  return { exams, updatedAt: row ? row.updated_at : null };
}
async function examsGet(c) {
  const result = await readExamSettings(c);
  return c.send({ ok: true, ...result });
}
async function adminExamsSave(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  if (!Array.isArray(b.exams) || b.exams.length !== DEFAULT_EXAMS.length) throw new HttpError(400, 'exam_data');
  const incoming = new Map();
  for (const x of b.exams) {
    if (!x || !EXAM_IDS.has(x.id) || incoming.has(x.id)) throw new HttpError(400, 'exam_data');
    const date = String(x.date || '');
    const time = String(x.time || '');
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z')) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw new HttpError(400, 'exam_date');
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'exam_time');
    if (typeof x.completed !== 'boolean') throw new HttpError(400, 'exam_status');
    incoming.set(x.id, { id: x.id, date, time, completed: x.completed });
  }
  if (incoming.size !== DEFAULT_EXAMS.length) throw new HttpError(400, 'exam_data');
  const exams = DEFAULT_EXAMS.map(base => ({ ...base, ...incoming.get(base.id) }));
  const updatedAt = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO exam_settings (id,data,updated_at,updated_by) VALUES (1,?,?,?)
     ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by`
  ).bind(JSON.stringify(exams), updatedAt, me.id).run();
  await audit(c, me, 'exams.update', null, { count: exams.length });
  return c.send({ ok: true, exams, updatedAt });
}


/* ===================== private messaging + privacy ===================== */
const DM_TTL = 86400000;
const DM_REACTIONS = new Set(['👍','❤️','😂','😮','😢','🙏']);

async function appealRequest(c) {
  const b=await bodyOf(c),email=oneLine(b.email).toLowerCase();
  if(!isEmail(email)) throw new HttpError(400,'email');
  const appealSalt=c.env.HASH_SALT||c.env.OTP_SECRET;
  if(!appealSalt) throw new HttpError(503,'server');
  const key=await hmacHex(appealSalt,email);
  await rate(c,'appeal-ip:'+clientIp(c),5,3600000,'slow');
  await rate(c,'appeal-email:'+key,3,3600000,'slow');
  const u=await byEmail(c,email);
  if(u&&u.banned) {
    try { await sendOtp(c,email,'appeal',u.name); }
    catch(e) { console.error('appeal otp',String(e&&e.code||'error')); }
  }
  return c.send({ok:true});
}
async function appealSubmit(c) {
  const b=await bodyOf(c),email=oneLine(b.email).toLowerCase(),reason=clean(b.reason||'');
  if(!isEmail(email)||!/^[0-9]{6}$/.test(String(b.code||''))||reason.length<20||reason.length>1000)
    throw new HttpError(400,'appeal_data');
  await rate(c,'appeal-submit-ip:'+clientIp(c),5,3600000,'slow');
  await checkOtp(c,email,'appeal',b.code);
  const u=await byEmail(c,email);
  if(!u||!u.banned) return c.send({ok:true});
  const t=Date.now();
  const pending=await c.env.DB.prepare("SELECT id FROM ban_appeals WHERE user_id=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(u.id).first();
  if(pending) {
    await c.env.DB.prepare("UPDATE ban_appeals SET reason=?,email=?,updated_at=? WHERE id=? AND status='pending'").bind(reason,email,t,pending.id).run();
  } else {
    try {
      await c.env.DB.prepare("INSERT INTO ban_appeals (user_id,email,reason,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)").bind(u.id,email,reason,t,t).run();
    } catch(e) {
      const raced=await c.env.DB.prepare("SELECT id FROM ban_appeals WHERE user_id=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(u.id).first();
      if(!raced) throw e;
      await c.env.DB.prepare("UPDATE ban_appeals SET reason=?,email=?,updated_at=? WHERE id=? AND status='pending'").bind(reason,email,t,raced.id).run();
    }
  }
  return c.send({ok:true});
}
async function adminAppeals(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||50,100)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,user_id,email,reason,status,admin_note,created_at,updated_at,reviewed_by,reviewed_at FROM ban_appeals WHERE (?=0 OR id<?) ORDER BY id DESC LIMIT ?").bind(before,before,limit).all();
  return c.send({ok:true,appeals:r.results||[]});
}
async function adminAppealReview(c) {
  const me=await requireAdmin(c),b=await bodyOf(c),id=toInt(b.appealId),status=String(b.status||''),note=clean(b.adminNote||'');
  if(!id||!['approved','rejected'].includes(status)||note.length>500) throw new HttpError(400,'appeal_review');
  const row=await c.env.DB.prepare("SELECT id,user_id,status FROM ban_appeals WHERE id=?").bind(id).first();
  if(!row) throw new HttpError(404,'appeal_not_found');
  if(row.status!=='pending') throw new HttpError(409,'appeal_reviewed');
  const t=Date.now();
  const statements=[c.env.DB.prepare("UPDATE ban_appeals SET status=?,admin_note=?,updated_at=?,reviewed_by=?,reviewed_at=? WHERE id=? AND status='pending'").bind(status,note,t,me.id,t,id)];
  if(status==='approved'&&row.user_id) {
    const appealedUser=await c.env.DB.prepare('SELECT email,uni_id FROM users WHERE id=?').bind(row.user_id).first();
    if(appealedUser) statements.push(c.env.DB.prepare("UPDATE users SET banned=0 WHERE id=?").bind(row.user_id),...await identityBanClearStatements(c,appealedUser));
  }
  const results=await c.env.DB.batch(statements);
  if(!results[0]||!results[0].meta||results[0].meta.changes!==1) throw new HttpError(409,'appeal_reviewed');
  await audit(c,me,'ban.appeal.'+status,String(id),{userId:row.user_id});
  return c.send({ok:true,status});
}
async function notificationsList(c) {
  const me=await authUser(c),b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||40,60)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,kind,title,body,url,created_at,read_at FROM notifications WHERE user_id=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT ?")
    .bind(me.id,before,before,limit).all();
  return c.send({ok:true,items:(r.results||[]).map(x=>({id:x.id,kind:x.kind,title:x.title,body:x.body,url:x.url,createdAt:x.created_at,readAt:x.read_at}))});
}
async function notificationsRead(c) {
  const me=await authUser(c),b=await bodyOf(c),t=Date.now();
  if(b.all===true) {
    const r=await c.env.DB.prepare("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL").bind(t,me.id).run();
    return c.send({ok:true,updated:Number(r.meta&&r.meta.changes)||0});
  }
  const id=toInt(b.id);
  if(!id) throw new HttpError(400,'notification');
  const r=await c.env.DB.prepare("UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL").bind(t,id,me.id).run();
  return c.send({ok:true,updated:Number(r.meta&&r.meta.changes)||0});
}
async function dmPrivacyGet(c) {
  const me=await authUser(c);
  const row=await c.env.DB.prepare("SELECT show_uni_id,profile_visibility,dm_policy FROM user_privacy_settings WHERE user_id=?").bind(me.id).first();
  return c.send({ok:true,privacy:{showUniId:!!(row&&row.show_uni_id),profileVisibility:row?row.profile_visibility:'public',dmPolicy:row?row.dm_policy:'requests'}});
}
async function dmNotificationPrefsGet(c) {
  const me=await authUser(c);
  const row=await c.env.DB.prepare("SELECT dm_enabled FROM notification_preferences WHERE user_id=?").bind(me.id).first();
  return c.send({ok:true,preferences:{dmEnabled:row?!!row.dm_enabled:true}});
}
async function dmNotificationPrefsSet(c) {
  const me=await authUser(c),b=await bodyOf(c);
  if(typeof b.dmEnabled!=='boolean') throw new HttpError(400,'preferences');
  const t=Date.now();
  await c.env.DB.prepare("INSERT INTO notification_preferences (user_id,dm_enabled,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET dm_enabled=excluded.dm_enabled,updated_at=excluded.updated_at")
    .bind(me.id,b.dmEnabled?1:0,t).run();
  return c.send({ok:true,preferences:{dmEnabled:b.dmEnabled}});
}
async function dmPrivacy(c) {
  const b=await bodyOf(c);
  if(b.profileVisibility===undefined&&b.dmPolicy===undefined&&b.showUniId===undefined) return dmPrivacyGet(c);
  return dmPrivacySave(c);
}
async function dmPrivacySave(c) {
  const me=await authUser(c),b=await bodyOf(c),t=Date.now();
  const current=await c.env.DB.prepare("SELECT show_uni_id,profile_visibility,dm_policy FROM user_privacy_settings WHERE user_id=?").bind(me.id).first();
  const pv=b.profileVisibility===undefined?(current?.profile_visibility||'public'):String(b.profileVisibility);
  const dp=b.dmPolicy===undefined?(current?.dm_policy||'requests'):String(b.dmPolicy);
  if(!['public','private'].includes(pv)||!['everyone','requests','closed'].includes(dp)) throw new HttpError(400,'privacy_value');
  const show=b.showUniId===undefined?(current?Number(current.show_uni_id)||0:0):(b.showUniId===true||b.showUniId===1?1:0);
  await c.env.DB.prepare("INSERT INTO user_privacy_settings (user_id,show_uni_id,profile_visibility,dm_policy,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET show_uni_id=excluded.show_uni_id,profile_visibility=excluded.profile_visibility,dm_policy=excluded.dm_policy,updated_at=excluded.updated_at").bind(me.id,show,pv,dp,t).run();
  return c.send({ok:true,privacy:{showUniId:!!show,profileVisibility:pv,dmPolicy:dp}});
}
async function dmBlocked(db,a,b) {
  return !!(await db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?) LIMIT 1").bind(a,b,b,a).first());
}
async function dmOtherUser(db,cid,uid) {
  const row=await db.prepare("SELECT user_id FROM dm_members WHERE conversation_id=? AND user_id<>? LIMIT 1").bind(cid,uid).first();
  if(!row) throw new HttpError(404,'conversation_unavailable');
  return row.user_id;
}
async function dmNotify(c,uid,kind,title,url,payload) {
  try {
    const pref=await c.env.DB.prepare("SELECT dm_enabled FROM notification_preferences WHERE user_id=?").bind(uid).first();
    if(pref&&pref.dm_enabled===0) return;
    await c.env.DB.prepare("INSERT OR IGNORE INTO notifications (user_id,kind,title,body,url,payload_json,created_at) VALUES (?,?,?,'',?,?,?)")
      .bind(uid,kind,title,url,JSON.stringify(payload||{}),Date.now()).run();
    await notifyUser(c,uid,title,'لديك إشعار جديد في الرسائل الخاصة',url,'dm');
  } catch(e) { console.error('dm notification',String(e&&e.message||e)); }
}
async function dmRequest(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,t=Date.now();
  await rate(c,'dm-request:'+me.id,8,3600000);
  const username=String(b.username||'').trim().toLowerCase(),body=clean(b.body||'');
  if(!/^[a-z0-9_.]{3,20}$/.test(username)||username===me.username) throw new HttpError(400,'recipient');
  if(!body||body.length>1000) throw new HttpError(400,'message');
  const recipient=await db.prepare("SELECT id,username FROM users WHERE username=? COLLATE NOCASE AND banned=0").bind(username).first();
  if(!recipient) throw new HttpError(404,'recipient_not_found');
  if(await dmBlocked(db,me.id,recipient.id)) throw new HttpError(403,'dm_unavailable');
  const p=await db.prepare("SELECT dm_policy FROM user_privacy_settings WHERE user_id=?").bind(recipient.id).first();
  const policy=p?p.dm_policy:'requests';
  if(policy==='closed') throw new HttpError(403,'dm_closed');
  const low=Math.min(me.id,recipient.id),high=Math.max(me.id,recipient.id);
  const old=await db.prepare("SELECT id,status FROM dm_conversations WHERE user_low_id=? AND user_high_id=? AND status IN ('request','accepted') LIMIT 1").bind(low,high).first();
  if(old) {
    if(old.status==='accepted') return c.send({ok:true,conversationId:old.id,status:'accepted',existing:true});
    const own=await db.prepare("SELECT state FROM dm_members WHERE conversation_id=? AND user_id=?").bind(old.id,me.id).first();
    throw new HttpError(409,own&&own.state==='pending'?'incoming_request_exists':'request_pending',{conversationId:old.id});
  }
  const accepted=policy==='everyone';
  let ins;
  try {
    ins=await db.prepare("INSERT INTO dm_conversations (user_low_id,user_high_id,status,created_at,updated_at,accepted_at,last_message_at) VALUES (?,?,?,?,?,?,?)")
      .bind(low,high,accepted?'accepted':'request',t,t,accepted?t:null,t).run();
  } catch(e) {
    const raced=await db.prepare("SELECT id,status FROM dm_conversations WHERE user_low_id=? AND user_high_id=? AND status IN ('request','accepted') LIMIT 1").bind(low,high).first();
    if(raced&&raced.status==='accepted') return c.send({ok:true,conversationId:raced.id,status:'accepted',existing:true});
    if(raced) throw new HttpError(409,'request_pending',{conversationId:raced.id});
    throw e;
  }
  const cid=Number(ins.meta&&ins.meta.last_row_id);
  if(!cid) throw new HttpError(500,'dm_create');
  try {
    await db.batch([
      db.prepare("INSERT INTO dm_members (conversation_id,user_id,state,joined_at) VALUES (?,?,?,?),(?,?,?,?)")
        .bind(cid,me.id,'accepted',t,cid,recipient.id,accepted?'accepted':'pending',t),
      db.prepare("INSERT INTO dm_messages (conversation_id,sender_id,body,created_at,expires_at) VALUES (?,?,?,?,?)")
        .bind(cid,me.id,body,t,accepted?t+DM_TTL:null)
    ]);
  } catch(e) {
    await db.prepare("DELETE FROM dm_conversations WHERE id=?").bind(cid).run();
    throw e;
  }
  await dmNotify(c,recipient.id,'dm_request','طلب مراسلة جديد','chat.html?c='+cid,{conversationId:cid});
  return c.send({ok:true,conversationId:cid,status:accepted?'accepted':'request'});
}
async function dmRespond(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,t=Date.now();
  const id=toInt(b.conversationId),action=String(b.action||'');
  if(!id||!['accept','reject'].includes(action)) throw new HttpError(400,'request');
  const row=await db.prepare("SELECT dc.status,dm.state FROM dm_conversations dc JOIN dm_members dm ON dm.conversation_id=dc.id AND dm.user_id=? WHERE dc.id=?")
    .bind(me.id,id).first();
  if(!row||row.status!=='request'||row.state!=='pending') throw new HttpError(404,'request_not_found');
  const other=await dmOtherUser(db,id,me.id);
  if(action==='accept') {
    await db.batch([
      db.prepare("UPDATE dm_conversations SET status='accepted',accepted_at=?,updated_at=? WHERE id=? AND status='request' AND EXISTS (SELECT 1 FROM dm_members WHERE conversation_id=? AND user_id=? AND state='pending')").bind(t,t,id,id,me.id),
      db.prepare("UPDATE dm_members SET state='accepted' WHERE conversation_id=? AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='accepted')").bind(id,id),
      db.prepare("UPDATE dm_messages SET expires_at=? WHERE conversation_id=? AND expires_at IS NULL AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='accepted')").bind(t+DM_TTL,id,id)
    ]);
  } else {
    await db.batch([
      db.prepare("UPDATE dm_conversations SET status='rejected',rejected_at=?,updated_at=? WHERE id=? AND status='request'").bind(t,t,id),
      db.prepare("UPDATE dm_members SET state='rejected' WHERE conversation_id=? AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='rejected')").bind(id,id),
      // A request that is never accepted has no 24-hour expiry; remove its opening message on rejection.
      db.prepare("DELETE FROM dm_messages WHERE conversation_id=? AND expires_at IS NULL AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='rejected')").bind(id,id)
    ]);
  }
  const after=await db.prepare("SELECT status FROM dm_conversations WHERE id=?").bind(id).first();
  const expected=action==='accept'?'accepted':'rejected';
  if(!after||after.status!==expected) throw new HttpError(409,'request_changed');
  await dmNotify(c,other,action==='accept'?'dm_accepted':'dm_rejected',action==='accept'?'تم قبول طلب المراسلة':'لم يتم قبول طلب المراسلة','chat.html?c='+id,{conversationId:id});
  return c.send({ok:true,status:expected,expiresAt:action==='accept'?t+DM_TTL:null});
}
async function dmConversations(c) {
  const me=await authUser(c),t=Date.now();
  const rows=await c.env.DB.prepare("SELECT dc.id,dc.status,dc.created_at,dc.accepted_at,dc.last_message_at,mine.state AS my_state,other.id AS other_id,other.username AS other_username,other.name AS other_name,other.avatar_ver AS av,other.avatar_ext AS ae,(SELECT COUNT(*) FROM dm_messages m WHERE m.conversation_id=dc.id AND m.sender_id<>? AND m.deleted_at IS NULL AND m.expires_at>?) AS unread FROM dm_conversations dc JOIN dm_members mine ON mine.conversation_id=dc.id AND mine.user_id=? JOIN dm_members om ON om.conversation_id=dc.id AND om.user_id<>mine.user_id JOIN users other ON other.id=om.user_id WHERE (dc.status='request' OR (dc.status='accepted' AND dc.accepted_at+86400000>?)) AND mine.state IN ('accepted','pending') ORDER BY COALESCE(dc.last_message_at,dc.created_at) DESC LIMIT 100")
    .bind(me.id,t,t,me.id).all();
  return c.send({ok:true,conversations:(rows.results||[]).map(r=>({id:r.id,status:r.status,myState:r.my_state,createdAt:r.created_at,acceptedAt:r.accepted_at,lastMessageAt:r.last_message_at,unread:r.unread,other:{id:r.other_id,username:r.other_username,name:r.other_name,avatar:r.av>0?'/api/avatar?u='+r.other_id+'&v='+r.av:r.ae||null}}))});
}
async function dmActiveConversation(c,uid,cid) {
  const row=await c.env.DB.prepare("SELECT dc.* FROM dm_conversations dc JOIN dm_members dm ON dm.conversation_id=dc.id AND dm.user_id=? AND dm.state='accepted' WHERE dc.id=? AND dc.status='accepted' AND dc.accepted_at IS NOT NULL AND dc.accepted_at+?>?")
    .bind(uid,cid,DM_TTL,Date.now()).first();
  if(!row) throw new HttpError(404,'conversation_unavailable');
  if(await dmBlocked(c.env.DB,uid,await dmOtherUser(c.env.DB,cid,uid))) throw new HttpError(403,'dm_unavailable');
  return row;
}
async function dmMessages(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),before=toInt(b.before);
  if(!id) throw new HttpError(400,'conversation');
  const conv=await dmActiveConversation(c,me.id,id),t=Date.now();
  await db.batch([
    db.prepare("UPDATE dm_members SET last_read_at=? WHERE conversation_id=? AND user_id=?").bind(t,id,me.id),
    db.prepare("UPDATE dm_messages SET read_at=? WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL AND deleted_at IS NULL AND expires_at>?").bind(t,id,me.id,t)
  ]);
  const rows=await db.prepare("SELECT m.id,m.sender_id,m.body,m.created_at,m.delivered_at,m.read_at,(SELECT COUNT(*) FROM dm_message_reactions r WHERE r.message_id=m.id) AS reaction_count,(SELECT r.emoji FROM dm_message_reactions r WHERE r.message_id=m.id AND r.user_id=?) AS my_reaction FROM dm_messages m WHERE m.conversation_id=? AND m.deleted_at IS NULL AND m.expires_at>? AND (?=0 OR m.id<?) ORDER BY m.id DESC LIMIT 50")
    .bind(me.id,id,t,before,before).all();
  return c.send({ok:true,conversationId:id,expiresAt:conv.accepted_at+DM_TTL,messages:(rows.results||[]).reverse().map(m=>({id:m.id,senderId:m.sender_id,body:m.body,createdAt:m.created_at,deliveredAt:m.delivered_at,readAt:m.read_at,reactionCount:m.reaction_count,myReaction:m.my_reaction||null}))});
}
async function dmSend(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),body=clean(b.body||'');
  if(!id) throw new HttpError(400,'conversation');
  if(!body||body.length>4000) throw new HttpError(400,'message');
  await rate(c,'dm-send:'+me.id,35,300000);
  const conv=await dmActiveConversation(c,me.id,id),t=Date.now(),expiry=conv.accepted_at+DM_TTL,other=await dmOtherUser(db,id,me.id);
  const ins=await db.prepare("INSERT INTO dm_messages (conversation_id,sender_id,body,created_at,expires_at) VALUES (?,?,?,?,?)").bind(id,me.id,body,t,expiry).run();
  const mid=Number(ins.meta&&ins.meta.last_row_id);
  await db.prepare("UPDATE dm_conversations SET last_message_at=?,updated_at=? WHERE id=? AND status='accepted'").bind(t,t,id).run();
  await dmNotify(c,other,'dm_message','رسالة جديدة','chat.html?c='+id,{conversationId:id,messageId:mid});
  return c.send({ok:true,message:{id:mid,senderId:me.id,body,createdAt:t,expiresAt:expiry}});
}
async function dmReact(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,cid=toInt(b.conversationId),mid=toInt(b.messageId),emoji=String(b.emoji||'');
  if(!cid||!mid) throw new HttpError(400,'reaction');
  await dmActiveConversation(c,me.id,cid);
  const msg=await db.prepare("SELECT id FROM dm_messages WHERE id=? AND conversation_id=? AND deleted_at IS NULL AND expires_at>?").bind(mid,cid,Date.now()).first();
  if(!msg) throw new HttpError(404,'message_not_found');
  if(!emoji) await db.prepare("DELETE FROM dm_message_reactions WHERE message_id=? AND user_id=?").bind(mid,me.id).run();
  else {
    if(!DM_REACTIONS.has(emoji)) throw new HttpError(400,'emoji');
    await db.prepare("INSERT INTO dm_message_reactions (message_id,user_id,emoji,created_at) VALUES (?,?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji,created_at=excluded.created_at").bind(mid,me.id,emoji,Date.now()).run();
  }
  return c.send({ok:true});
}
async function dmBlock(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,other=toInt(b.userId);
  if(!other||other===me.id) throw new HttpError(400,'user');
  if(!await db.prepare("SELECT id FROM users WHERE id=? AND banned=0").bind(other).first()) throw new HttpError(404,'user');
  const low=Math.min(me.id,other),high=Math.max(me.id,other);
  if(b.action==='unblock') {
    await db.prepare("DELETE FROM user_blocks WHERE blocker_user_id=? AND blocked_user_id=?").bind(me.id,other).run();
    return c.send({ok:true,blocked:false});
  }
  await db.prepare("INSERT OR IGNORE INTO user_blocks (blocker_user_id,blocked_user_id,created_at) VALUES (?,?,?)").bind(me.id,other,Date.now()).run();
  await db.batch([
    db.prepare("UPDATE dm_conversations SET status='blocked',updated_at=? WHERE status IN ('request','accepted') AND user_low_id=? AND user_high_id=?").bind(Date.now(),low,high),
    db.prepare("UPDATE dm_members SET state='left' WHERE user_id IN (?,?) AND conversation_id IN (SELECT id FROM dm_conversations WHERE status='blocked' AND user_low_id=? AND user_high_id=?)").bind(me.id,other,low,high),
    // Pending request messages have no expiry until acceptance, so purge them when the pair is blocked.
    db.prepare("DELETE FROM dm_messages WHERE expires_at IS NULL AND conversation_id IN (SELECT id FROM dm_conversations WHERE status='blocked' AND user_low_id=? AND user_high_id=?)").bind(low,high)
  ]);
  return c.send({ok:true,blocked:true});
}
async function dmReport(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),mid=toInt(b.messageId)||null,reason=clean(b.reason||'');
  if(!id||reason.length<8||reason.length>500) throw new HttpError(400,'report');
  await rate(c,'dm-report:'+me.id,5,3600000);
  if(!await db.prepare("SELECT 1 FROM dm_members WHERE conversation_id=? AND user_id=?").bind(id,me.id).first()) throw new HttpError(404,'conversation_unavailable');
  const now=Date.now();
  if(mid&&!await db.prepare("SELECT id FROM dm_messages WHERE id=? AND conversation_id=? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at>?)").bind(mid,id,now).first()) throw new HttpError(404,'message_not_found');
  const rows=await db.prepare("SELECT id,sender_id,substr(body,1,300) AS body,created_at FROM dm_messages WHERE conversation_id=? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at>?) ORDER BY id DESC LIMIT 10").bind(id,now).all();
  const snapshot=JSON.stringify({conversationId:id,reportedMessageId:mid,messages:(rows.results||[]).reverse().map(m=>({id:m.id,senderId:m.sender_id,body:m.body,createdAt:m.created_at}))});
  const r=await db.prepare("INSERT INTO dm_reports (conversation_id,reporter_user_id,message_id,reason,snapshot_json,created_at) VALUES (?,?,?,?,?,?)").bind(id,me.id,mid,reason,snapshot,Date.now()).run();
  return c.send({ok:true,reportId:r.meta.last_row_id});
}
async function dmAdminReports(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||30,100)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,conversation_id,reporter_user_id,message_id,reason,status,created_at FROM dm_reports WHERE (?=0 OR id<?) ORDER BY id DESC LIMIT ?").bind(before,before,limit).all();
  return c.send({ok:true,reports:r.results||[]});
}
async function dmAdminReviewReport(c) {
  const me=await requireAdmin(c),b=await bodyOf(c),id=toInt(b.reportId),status=String(b.status||'');
  if(!id||!['reviewing','resolved','dismissed'].includes(status)) throw new HttpError(400,'report_status');
  const r=await c.env.DB.prepare("UPDATE dm_reports SET status=?,reviewed_at=?,reviewed_by=? WHERE id=?")
    .bind(status,Date.now(),me.id,id).run();
  if(!r.meta||!r.meta.changes) throw new HttpError(404,'report_not_found');
  await audit(c,me,'dm.report.review',String(id),{status});
  return c.send({ok:true,status});
}
async function dmAdminReport(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),id=toInt(b.reportId);
  if(!id) throw new HttpError(400,'report');
  const r=await c.env.DB.prepare("SELECT id,conversation_id,reporter_user_id,message_id,reason,snapshot_json,status,created_at,reviewed_at,reviewed_by FROM dm_reports WHERE id=?").bind(id).first();
  if(!r) throw new HttpError(404,'report_not_found');
  let snapshot={}; try{snapshot=JSON.parse(r.snapshot_json||'{}');}catch(_){}
  return c.send({ok:true,report:{...r,snapshot}});
}

async function dmCleanupTick(env) {
  const t=Date.now();
  await env.DB.prepare("DELETE FROM dm_messages WHERE expires_at IS NOT NULL AND expires_at<=?").bind(t).run();
  await env.DB.prepare("UPDATE dm_conversations SET status='closed',updated_at=? WHERE status='accepted' AND accepted_at IS NOT NULL AND accepted_at+86400000<=?").bind(t,t).run();
}

/* ===================== router ===================== */

const ROUTES = {
  'GET /api/health': c => c.send({ ok: true, v: 3 }),
  'POST /api/exams': examsGet, 'POST /api/admin/exams': adminExamsSave,
  'GET /api/config': appConfig, 'POST /api/config': appConfig,
  'GET /api/avatar': avatarGet,
  'GET /api/news': newsList, 'POST /api/news': newsList,
  'POST /api/auth/register': authRegister, 'POST /api/auth/verify': authVerify, 'POST /api/auth/resend': authResend,
  'POST /api/auth/login': authLogin, 'POST /api/auth/forgot': authForgot, 'POST /api/auth/reset': authReset,
  'POST /api/auth/device-verify': authDeviceVerify, 'POST /api/auth/device-resend': authDeviceResend,
  'POST /api/auth/devices': authDevices, 'POST /api/auth/device-revoke': authDeviceRevoke,
  'POST /api/auth/logout': authLogout, 'POST /api/auth/logout-all': authLogoutAll, 'POST /api/auth/exchange': authExchange, 'POST /api/auth/complete': authComplete,
  'POST /api/appeals/request': appealRequest, 'POST /api/appeals/submit': appealSubmit,
  'POST /api/admin/appeals': adminAppeals, 'POST /api/admin/appeals/review': adminAppealReview,
  'POST /api/notifications': notificationsList, 'POST /api/notifications/read': notificationsRead,
  'POST /api/me': meGet, 'GET /api/me/privacy': dmPrivacyGet, 'POST /api/me/privacy': dmPrivacy, 'GET /api/me/notification-preferences': dmNotificationPrefsGet, 'POST /api/me/notification-preferences': dmNotificationPrefsSet,
  'POST /api/dm/request': dmRequest, 'POST /api/dm/respond': dmRespond,
  'POST /api/dm/conversations': dmConversations, 'POST /api/dm/messages': dmMessages,
  'POST /api/dm/send': dmSend, 'POST /api/dm/react': dmReact, 'POST /api/dm/block': dmBlock,
  'POST /api/dm/report': dmReport, 'POST /api/admin/dm/reports': dmAdminReports,
  'POST /api/admin/dm/report': dmAdminReport, 'POST /api/admin/dm/report/review': dmAdminReviewReport, 'POST /api/me/update': meUpdate, 'POST /api/me/avatar': meAvatar, 'POST /api/me/avatar/remove': meAvatarRemove, 'POST /api/me/delete': meDelete,
  'POST /api/user': userCard, 'GET /api/user': userCard,
  'GET /api/feed': feed, 'POST /api/feed': feed, 'GET /api/replies': repliesList, 'POST /api/replies': repliesList,
  'GET /api/new': whatsNew, 'POST /api/new': whatsNew, 'POST /api/mine': mineList,
  'POST /api/post': c => createMessage(c, 'post'), 'POST /api/reply': c => createMessage(c, 'reply'),
  'POST /api/react': react, 'POST /api/report': report, 'POST /api/delete': deleteOwn,
  'POST /api/push/subscribe': pushSubscribe, 'POST /api/push/unsubscribe': pushUnsubscribe, 'POST /api/push/topics': pushTopics, 'POST /api/push/test': pushTest,
  'POST /api/admin/list': adminList, 'POST /api/admin/thread': adminThread, 'POST /api/admin/summary': adminSummary, 'POST /api/admin/act': adminAct,
  'POST /api/admin/reply': adminReply, 'POST /api/admin/post': adminPost, 'POST /api/admin/users': adminUsers, 'POST /api/admin/user-act': adminUserAct,
  'POST /api/admin/admins': adminAdmins, 'POST /api/admin/add-admin': adminAddAdmin, 'POST /api/admin/remove-invite': adminRemoveInvite,
  'POST /api/admin/push-send': adminPushSend, 'POST /api/admin/push-jobs': adminPushJobs, 'POST /api/admin/announce-delete': adminAnnounceDelete,
  'POST /api/admin/drive-status': adminDriveStatus, 'POST /api/admin/drive-check': adminDriveCheck, 'POST /api/admin/status': adminStatus,
  'POST /api/admin/security/events': sentinelList, 'POST /api/admin/security/review': sentinelReview
};

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });
    const c = { req, env, ctx, url, send, cors };
    try {
      if (!env.DB) throw new HttpError(500, 'nodb');
      const path = url.pathname.replace(/\/+$/, '');
      const oa = /^\/api\/auth\/(google|github)\/(start|callback)$/.exec(path);
      if (req.method === 'GET' && oa) return oa[2] === 'start' ? await oauthStart(c, oa[1]) : await oauthCallback(c, oa[1]);
      const fn = ROUTES[`${req.method} ${path}`];
      if (!fn) throw new HttpError(404, 'notfound');
      return await fn(c);
    } catch (e) {
      if (e instanceof HttpError) return send({ error: e.code, ...(e.extra || {}) }, e.status);
      console.error(e && e.stack || e);
      return send({ error: 'server' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([driveTick(env, { env, ctx }), pushCronTick(env), dmCleanupTick(env)]).then(r => {
      for (const x of r) if (x.status === 'rejected') console.error('cron', String(x.reason && x.reason.message || x.reason));
    }));
  },
  async queue(batch, env) { await pushQueue(batch, env); }
};);
  if (p.length !== 4 || p[0] !== 'p1' || !/^\\d+$/.test(p[1])) return { ok: false };
  const iter = Number(p[1]);
  // Reject malformed or excessive work factors before invoking PBKDF2.
  if (!Number.isSafeInteger(iter) || iter < 10000 || iter > 100000) return { ok: false };
  let salt, expected;
  try {
    salt = unb64(p[2]);
    expected = unb64(p[3]);
  } catch (_) {
    return { ok: false };
  }
  if (salt.length !== 16 || expected.length !== 32) return { ok: false };
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, await pwKey(password, env), 256);
  return { ok: safeEq(b64(bits), p[3]), iter };
}
function checkPasswordPolicy(pw, email) {
  if (typeof pw !== 'string' || pw.length < 8) throw new HttpError(400, 'pw_short');
  if (pw.length > 128) throw new HttpError(400, 'pw_long');
  if (COMMON_PW.has(pw.toLowerCase()) || (email && pw.toLowerCase() === String(email).toLowerCase())) throw new HttpError(400, 'pw_weak');
  if (/^(.)\1+$/.test(pw)) throw new HttpError(400, 'pw_weak');
}

/* ---------- sessions ---------- */
async function createSession(c, userId) {
  const token = randomToken(32), t = Date.now();
  await c.env.DB.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at,ua) VALUES (?,?,?,?,?)')
    .bind(await sha256hex(token), userId, t, t + LIM.sessionDays * 86400000, (c.req.headers.get('User-Agent') || '').slice(0, 120)).run();
  await c.env.DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(t, userId).run();
  if (Math.random() < 0.05) await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(t).run();
  return token;
}
async function tokenOf(c) {
  const h = (c.req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (h) return h;
  const b = await bodyOf(c);
  return typeof b.t === 'string' ? b.t : '';
}
/* returns the logged-in user row (or null / throws when required) */
async function authUser(c, required = true) {
  if (c._user !== undefined) { if (!c._user && required) throw new HttpError(401, 'auth'); return c._user; }
  const tok = await tokenOf(c);
  let u = null;
  if (tok && tok.length >= 32 && tok.length <= 80) {
    const row = await c.env.DB.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`).bind(await sha256hex(tok), Date.now()).first();
    if (row && !row.banned) u = row;
  }
  c._user = u;
  if (!u && required) throw new HttpError(401, 'auth');
  return u;
}
async function requireAdmin(c) {
  const u = await authUser(c);
  if (!isAdminRole(u.role)) {
    await sentinelEvent(c, 'permission_denied', 'high', u.id, {
      method: c.req.method, route: new URL(c.req.url).pathname
    });
    throw new HttpError(403, 'forbidden');
  }
  return u;
}
/* ===================== security sentinel ===================== */
const SENTINEL_TYPES = new Set([
  'login_failed', 'login_rate_limited', 'otp_rate_limited', 'captcha_failed',
  'permission_denied', 'new_device_challenge', 'device_verify_failed',
  'admin_action_denied', 'upload_rejected', 'csrf_rejected'
]);
const SENTINEL_SEVERITY = new Set(['low', 'medium', 'high', 'critical']);

function sentinelSafeDetails(input) {
  const allowed = ['reason', 'method', 'route', 'provider', 'resource', 'count'];
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const k of allowed) {
    const v = input[k];
    if (typeof v === 'string') out[k] = v.replace(/[\r\n\0]/g, ' ').slice(0, 100);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(v, 1000000));
  }
  return out;
}

async function sentinelEvent(c, type, severity = 'medium', actorUserId = null, details = {}) {
  try {
    if (!SENTINEL_TYPES.has(type)) return;
    if (!SENTINEL_SEVERITY.has(severity)) severity = 'medium';
    const salt = c.env.HASH_SALT || c.env.OTP_SECRET;
    if (!salt) return;
    const ip = String(clientIp(c) || '').slice(0, 100);
    const ua = String(c.req.headers.get('User-Agent') || '').slice(0, 500);
    const ipHash = ip ? await hmacHex(salt, 'sentinel-ip|' + ip) : null;
    const uaHash = ua ? await hmacHex(salt, 'sentinel-ua|' + ua) : null;
    const path = String(new URL(c.req.url).pathname || '').slice(0, 180);
    const requestId = randomToken(12);
    const cleanDetails = JSON.stringify(sentinelSafeDetails(details));
    const actor = Number.isSafeInteger(Number(actorUserId)) && Number(actorUserId) > 0
      ? Number(actorUserId) : null;
    const now = Date.now();
    const prior = await c.env.DB.prepare(`SELECT id FROM security_events
      WHERE event_type=? AND ip_hash IS ? AND path=? AND actor_user_id IS ? AND created_at>?
      ORDER BY created_at DESC LIMIT 1`)
      .bind(type, ipHash, path, actor, now - 30000).first();
    if (prior) return;
    await c.env.DB.prepare(`INSERT INTO security_events
      (event_type,severity,actor_user_id,ip_hash,country,region,ua_hash,path,request_id,details_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(type, severity, actor, ipHash,
        String(c.req.raw.cf?.country || '').slice(0, 8) || null,
        String(c.req.raw.cf?.region || '').slice(0, 80) || null,
        uaHash, path, requestId, cleanDetails, now).run();
  } catch (_) {
    // Telemetry is best-effort and must never break the request.
  }
}

async function sentinelRequireOwner(c) {
  const u = await authUser(c);
  if (!u || u.role !== 'owner') {
    await sentinelEvent(c, 'admin_action_denied', 'high', u ? u.id : null, {
      method: c.req.method, route: new URL(c.req.url).pathname
    });
    throw new HttpError(403, 'forbidden');
  }
  return u;
}

async function sentinelList(c) {
  await sentinelRequireOwner(c);
  const b = await bodyOf(c);
  const limit = Math.max(1, Math.min(Number(b.limit) || 30, 100));
  const before = Number.isSafeInteger(Number(b.before)) && Number(b.before) > 0 ? Number(b.before) : null;
  const severity = SENTINEL_SEVERITY.has(b.severity) ? b.severity : null;
  const type = SENTINEL_TYPES.has(b.type) ? b.type : null;
  const where = ['1=1'], args = [];
  if (before) { where.push('id < ?'); args.push(before); }
  if (severity) { where.push('severity = ?'); args.push(severity); }
  if (type) { where.push('event_type = ?'); args.push(type); }
  args.push(limit);
  const rows = await c.env.DB.prepare(`SELECT id,event_type,severity,actor_user_id,country,region,path,
    request_id,details_json,created_at,reviewed_at,reviewed_by FROM security_events
    WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).bind(...args).all();
  const stats = await c.env.DB.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN reviewed_at IS NULL THEN 1 ELSE 0 END) AS unreviewed,
    SUM(CASE WHEN severity IN ('high','critical') AND reviewed_at IS NULL THEN 1 ELSE 0 END) AS urgent
    FROM security_events WHERE created_at > ?`).bind(Date.now() - 7 * 86400000).first();
  return c.send({ ok: true, events: rows.results || [], stats: stats || {} });
}

async function sentinelReview(c) {
  const owner = await sentinelRequireOwner(c);
  const b = await bodyOf(c);
  const id = Number(b.eventId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'bad');
  const result = await c.env.DB.prepare(`UPDATE security_events SET reviewed_at=?, reviewed_by=?
    WHERE id=? AND reviewed_at IS NULL`).bind(Date.now(), owner.id, id).run();
  return c.send({ ok: true, reviewed: !!(result.meta && result.meta.changes) });
}

async function audit(c, u, action, target, meta) {
  try { await c.env.DB.prepare('INSERT INTO audit (user_id,action,target,meta,created_at) VALUES (?,?,?,?,?)').bind(u ? u.id : null, action, target == null ? null : String(target), meta ? JSON.stringify(meta).slice(0, 500) : null, Date.now()).run(); } catch (_) {}
}

/* ===================== accounts (email + password) ===================== */

const ownerEmails = env => String(env.OWNER_EMAIL || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

function avatarUrl(c, u) {
  if (u.avatar_ver > 0) return `${new URL(c.req.url).origin}/api/avatar?u=${u.id}&v=${u.avatar_ver}`;
  return u.avatar_ext || null;
}
function selfUser(c, u) {
  return {
    id: u.id, email: u.email, name: u.name, username: u.username, role: u.role, bio: u.bio || '',
    avatar: avatarUrl(c, u), uniId: u.uni_id || '', profileDone: !!u.profile_done, verified: !!u.email_verified,
    hasPassword: !!u.pass_hash, joined: u.created_at
  };
}
function pubUser(c, u, extra) {
  return { id: u.id, name: u.name, username: u.username, role: u.role, bio: u.bio || '', avatar: avatarUrl(c, u), joined: u.created_at, ...extra };
}
const byEmail = (c, email) => c.env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();

/* owners / invited admins get their role the moment the e-mail is verified */
async function applyRole(c, u) {
  let role = u.role;
  if (ownerEmails(c.env).includes(u.email)) role = 'owner';
  else if (role === 'user') {
    const inv = await c.env.DB.prepare('SELECT email FROM admin_invites WHERE email=?').bind(u.email).first();
    if (inv) { role = 'admin'; await c.env.DB.prepare('DELETE FROM admin_invites WHERE email=?').bind(u.email).run(); }
  }
  if (role !== u.role) { await c.env.DB.prepare('UPDATE users SET role=? WHERE id=?').bind(role, u.id).run(); u.role = role; }
  return u;
}
async function uniqueUsername(c, base) {
  base = slug(base).slice(0, 16) || 'student';
  if (base.length < 3) base += 'user';
  for (let i = 0; i < 8; i++) {
    const cand = i === 0 ? base : base + String(Math.floor(100 + Math.random() * 9000));
    const hit = await c.env.DB.prepare('SELECT 1 FROM users WHERE username=?').bind(cand).first();
    if (!hit) return cand;
  }
  return base + randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x');
}
function validUni(v) {
  const s = oneLine(v);
  if (!/^[A-Za-z0-9\-\/]{4,20}$/.test(s)) throw new HttpError(400, 'uni');
  return s;
}
function validName(c, v, u) {
  const n = oneLine(v).slice(0, LIM.name);
  if (n.length < 2) throw new HttpError(400, 'name');
  if (RESERVED_NAME.test(n) && !(u && isAdminRole(u.role))) throw new HttpError(400, 'name_reserved');
  return n;
}

/* ---------- one-time codes ---------- */
async function sendOtp(c, email, purpose, name) {
  const ip = clientIp(c);
  await rate(c, `otp:${purpose}:${email}`, 5, 3600e3, 'otp_slow');
  await rate(c, `otpip:${ip}`, 25, 3600e3, 'otp_slow');
  const prev = await c.env.DB.prepare('SELECT created_at FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (prev && Date.now() - prev.created_at < 45000) throw new HttpError(429, 'otp_wait', { wait: Math.ceil((45000 - (Date.now() - prev.created_at)) / 1000) });
  const code = randomCode();
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const hash = await hmacHex(key, `${email}|${purpose}|${code}`);
  const expiresAt = Date.now() + LIM.otpTtl;
  await c.env.DB.prepare('INSERT OR REPLACE INTO otps (email,purpose,code_hash,expires_at,attempts,created_at) VALUES (?,?,?,?,0,?)')
    .bind(email, purpose, hash, expiresAt, Date.now()).run();
  const copy = purpose === 'verify'
    ? { subject: 'تأكيد البريد الإلكتروني — ERU Hub', title: 'أكّد بريدك الإلكتروني', body: `أهلاً ${name || ''}، اكتب الرمز ده في الموقع عشان نأكد إن البريد بتاعك.` }
    : purpose === 'new_device'
      ? { subject: 'تسجيل دخول من جهاز جديد — ERU Hub', title: 'تأكيد جهاز جديد', body: `أهلاً ${name || ''}، فيه محاولة تسجيل دخول لحسابك من متصفح أو جهاز جديد. استخدم الرمز داخل ERU Hub لو إنت صاحب المحاولة.` }
      : purpose === 'appeal'
        ? { subject: 'طلب مراجعة إيقاف الحساب — ERU Hub', title: 'تأكيد طلب المراجعة', body: 'استخدم الرمز ده لتأكيد ملكيتك للبريد وإرسال طلب مراجعة إيقاف الحساب.' }
        : { subject: 'استعادة كلمة المرور — ERU Hub', title: 'استعادة كلمة المرور', body: 'اكتب الرمز ده في الموقع عشان تختار كلمة مرور جديدة.' };
  try {
    await sendMail(c, email, copy.subject, mailHtml(copy.title, copy.body, code, 'الرمز صالح 10 دقايق. لا تشاركه مع أي شخص، حتى لو ادّعى إنه من إدارة ERU Hub.'), `${code}\\nالرمز صالح 10 دقايق.`);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, purpose, hash).run();
    throw e;
  }
  return { hash, expiresAt };
}

async function checkOtp(c, email, purpose, code, consume = true) {
  const row = await c.env.DB.prepare('SELECT * FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (!row || row.expires_at <= Date.now()) throw new HttpError(400, 'otp');
  if (row.attempts >= LIM.otpTries) throw new HttpError(429, 'otp_locked');
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const want = await hmacHex(key, `${email}|${purpose}|${String(code || '').replace(/\D/g, '')}`);
  if (!safeEq(want, row.code_hash)) {
    await c.env.DB.prepare('UPDATE otps SET attempts=attempts+1 WHERE email=? AND purpose=? AND code_hash=? AND expires_at>? AND attempts<?')
      .bind(email, purpose, row.code_hash, Date.now(), LIM.otpTries).run();
    throw new HttpError(400, 'otp');
  }
  if (consume) {
    // Compare-and-delete prevents two concurrent reset requests from accepting one OTP.
    const deleted = await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=? AND expires_at>?')
      .bind(email, purpose, row.code_hash, Date.now()).run();
    if (!deleted.meta || deleted.meta.changes !== 1) throw new HttpError(400, 'otp');
  }
  return row.code_hash;
}

async function sessionReply(c, u, extra, trustedToken, trustedDeviceId) {
  await applyRole(c, u);
  const token = await createSession(c, u.id);
  if (trustedDeviceId) await c.env.DB.prepare('INSERT OR REPLACE INTO session_device_links (session_hash,device_id,created_at) VALUES (?,?,?)').bind(await sha256hex(token), trustedDeviceId, Date.now()).run();
  const result = { ok: true, token, user: selfUser(c, u), ...extra };
  if (trustedToken) result.trustedDeviceToken = trustedToken;
  return c.send(result);
}

async function identityHash(c,type,value) {
  const normalized=type==='email'?String(value||'').trim().toLowerCase():oneLine(value||'').toLowerCase();
  if(!normalized) return null;
  const key=c.env.HASH_SALT||c.env.OTP_SECRET;
  if(!key) throw new HttpError(503,'server');
  return hmacHex(key,type+':'+normalized);
}
async function identityBanned(c,type,value) {
  const hash=await identityHash(c,type,value);
  if(!hash) return false;
  const row=await c.env.DB.prepare("SELECT id FROM identity_bans WHERE identifier_type=? AND identifier_hash=? AND active=1 AND (expires_at IS NULL OR expires_at>?) LIMIT 1")
    .bind(type,hash,Date.now()).first();
  return !!row;
}
async function identityBanSetStatements(c,u,actor) {
  const entries=[];
  if(u.email) entries.push(['email',u.email]);
  if(u.uni_id) {
    const dup=await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(uni_id)=lower(?)").bind(u.uni_id).first();
    if(dup&&dup.n===1) entries.push(['university_id',u.uni_id]);
  }
  const t=Date.now(),st=[];
  for(const [type,value] of entries) {
    const hash=await identityHash(c,type,value);
    st.push(c.env.DB.prepare("INSERT OR IGNORE INTO identity_bans (identifier_type,identifier_hash,reason,active,created_by,created_at) VALUES (?,?, 'account_ban',1,?,?)")
      .bind(type,hash,actor.id,t));
  }
  return st;
}
async function identityBanClearStatements(c,u) {
  const entries=[];
  if(u.email) entries.push(['email',u.email]);
  if(u.uni_id) {
    const dup=await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(uni_id)=lower(?)").bind(u.uni_id).first();
    if(dup&&dup.n===1) entries.push(['university_id',u.uni_id]);
  }
  const t=Date.now(),st=[];
  for(const [type,value] of entries) {
    const hash=await identityHash(c,type,value);
    st.push(c.env.DB.prepare("UPDATE identity_bans SET active=0,revoked_at=? WHERE identifier_type=? AND identifier_hash=? AND active=1 AND reason='account_ban'")
      .bind(t,type,hash));
  }
  return st;
}

/* ---------- endpoints ---------- */
async function authRegister(c) {
  const b = await bodyOf(c);
  await captcha(c, b.cf);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const name = validName(c, b.name, null);
  const uni = validUni(b.uniId);
  checkPasswordPolicy(b.password, email);
  await rate(c, 'reg:' + clientIp(c), 8, 3600e3);

  if (await identityBanned(c, 'email', email) || await identityBanned(c, 'university_id', uni)) throw new HttpError(403, 'banned');
  const existingUser = await byEmail(c, email);
  if (existingUser && existingUser.email_verified) throw new HttpError(409, 'exists');
  if (existingUser && existingUser.banned) throw new HttpError(403, 'banned');
  const previous = await c.env.DB.prepare('SELECT username FROM pending_registrations WHERE email=?').bind(email).first();
  const passHash = await hashPassword(b.password, c.env);
  let username = (existingUser && existingUser.username) || (previous && previous.username) || await uniqueUsername(c, email.split('@')[0]);
  for (let i = 0; i < 12; i++) {
    const collision = await c.env.DB.prepare('SELECT 1 FROM pending_registrations WHERE username=? AND email<>?').bind(username, email).first();
    if (!collision) break;
    if (i === 11) throw new HttpError(409, 'exists');
    username = await uniqueUsername(c, email.split('@')[0] + randomToken(3));
  }

  // No users row is created or modified until the email OTP is verified.
  const otp = await sendOtp(c, email, 'verify', name);
  const t = Date.now();
  try {
    await c.env.DB.prepare(`INSERT INTO pending_registrations
      (email,username,name,pass_hash,uni_id,otp_hash,attempts,expires_at,resend_after,created_at,updated_at)
      VALUES (?,?,?,?,?,?,0,?,?,?,?)
      ON CONFLICT(email) DO UPDATE SET username=excluded.username,name=excluded.name,
      pass_hash=excluded.pass_hash,uni_id=excluded.uni_id,otp_hash=excluded.otp_hash,
      attempts=0,expires_at=excluded.expires_at,resend_after=excluded.resend_after,updated_at=excluded.updated_at`)
      .bind(email, username, name, passHash, uni, otp.hash, otp.expiresAt, t + 45000, t, t).run();
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, 'verify', otp.hash).run();
    console.error('pending registration save failed', String(e && e.message || e));
    throw new HttpError(503, 'server');
  }
  return c.send({ ok: true, step: 'verify', email }, 201);
}

async function authVerify(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  await rate(c, 'verifyip:' + clientIp(c), 30, 3600e3);
  const verifiedOtpHash = await checkOtp(c, email, 'verify', b.code, false);
  const pending = await c.env.DB.prepare('SELECT * FROM pending_registrations WHERE email=?').bind(email).first();
  let u = await byEmail(c, email);
  if (pending) {
    if (!safeEq(pending.otp_hash, verifiedOtpHash)) throw new HttpError(400, 'otp');
    if (pending.expires_at < Date.now()) {
      await c.env.DB.prepare('DELETE FROM pending_registrations WHERE email=?').bind(email).run();
      throw new HttpError(400, 'otp');
    }
    if (u && (u.banned || u.email_verified)) throw new HttpError(u.banned ? 403 : 409, u.banned ? 'banned' : 'exists');
    const t = Date.now();
    const claim = c.env.DB.prepare(`UPDATE pending_registrations SET otp_hash='consumed'
      WHERE email=? AND otp_hash=? AND expires_at>?`).bind(email, verifiedOtpHash, t);
    const stmts = [claim];
    if (u) {
      stmts.push(c.env.DB.prepare(`UPDATE users SET name=?,pass_hash=?,uni_id=?,profile_done=1,email_verified=1
        WHERE id=? AND email_verified=0 AND EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')`)
        .bind(pending.name, pending.pass_hash, pending.uni_id, u.id, email));
    } else {
      stmts.push(c.env.DB.prepare(`INSERT INTO users (email,email_verified,username,name,pass_hash,uni_id,role,profile_done,created_at)
        SELECT ?,1,?,?,?,?,'user',1,? WHERE EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')
        AND NOT EXISTS (SELECT 1 FROM users WHERE email=?)`)
        .bind(email, pending.username, pending.name, pending.pass_hash, pending.uni_id, t, email, email));
    }
    stmts.push(c.env.DB.prepare(`DELETE FROM otps WHERE email=? AND purpose='verify'
      AND EXISTS (SELECT 1 FROM pending_registrations WHERE email=? AND otp_hash='consumed')`).bind(email, email));
    stmts.push(c.env.DB.prepare(`DELETE FROM pending_registrations WHERE email=? AND otp_hash='consumed'`).bind(email));
    const results = await c.env.DB.batch(stmts);
    if (!results[0] || !results[0].meta || results[0].meta.changes !== 1) throw new HttpError(400, 'otp');
    u = await byEmail(c, email);
  } else {
    // Backward compatibility for unverified accounts created before this migration.
    if (!u) throw new HttpError(404, 'notfound');
    if (u.banned || await identityBanned(c, 'email', u.email) || await identityBanned(c, 'university_id', u.uni_id)) throw new HttpError(403, 'banned');
    if (u.email_verified) throw new HttpError(409, 'exists');
    const result = await c.env.DB.prepare('UPDATE users SET email_verified=1 WHERE id=? AND email_verified=0').bind(u.id).run();
    if (!result.meta || result.meta.changes !== 1) throw new HttpError(409, 'exists');
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=?').bind(email, 'verify').run();
    u.email_verified = 1;
  }
  if (!u || !u.email_verified) throw new HttpError(409, 'verify_retry');
  u.email_verified = 1;
  return sessionReply(c, u);
}

async function authResend(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  const purpose = b.purpose === 'reset' ? 'reset' : 'verify';
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const u = await byEmail(c, email);
  if (purpose === 'reset') {
    if (u && !u.banned) await sendOtp(c, email, purpose, u.name);
  } else if (u && !u.banned && !u.email_verified) {
    await sendOtp(c, email, 'verify', u.name);
  } else if (!u) {
    const pending = await c.env.DB.prepare('SELECT name FROM pending_registrations WHERE email=? AND expires_at>?').bind(email, Date.now()).first();
    if (pending) {
      const otp = await sendOtp(c, email, 'verify', pending.name);
      await c.env.DB.prepare('UPDATE pending_registrations SET otp_hash=?,attempts=0,expires_at=?,resend_after=?,updated_at=? WHERE email=?')
        .bind(otp.hash, otp.expiresAt, Date.now() + 45000, Date.now(), email).run();
    }
  }
  return c.send({ ok: true });
}

async function deviceHash(c, value) {
  return sha256hex(String(value || ''));
}
async function clientSignalHashes(c) {
  const ua = (c.req.headers.get('User-Agent') || '').slice(0, 500);
  const ip = clientIp(c);
  const salt = c.env.HASH_SALT || c.env.OTP_SECRET || 'eru-signal';
  return {
    uaHash: await hmacHex(salt, 'ua|' + ua),
    ipHash: await hmacHex(salt, 'ip|' + ip)
  };
}
async function trustedDevice(c, userId, rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 100) return null;
  const hash = await deviceHash(c, rawToken);
  const row = await c.env.DB.prepare(`SELECT * FROM trusted_devices
    WHERE user_id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>?`)
    .bind(userId, hash, Date.now()).first();
  if (!row) return null;
  const signals = await clientSignalHashes(c);
  if (!row.ua_hash || !safeEq(row.ua_hash, signals.uaHash)) return null;
  await c.env.DB.prepare('UPDATE trusted_devices SET last_seen=?,last_ip_hash=?,ua_hash=? WHERE id=?')
    .bind(Date.now(), signals.ipHash, signals.uaHash, row.id).run();
  return row;
}


let DUMMY_HASH = null;
async function authLogin(c) {
  const b = await bodyOf(c);
  const id = oneLine(b.id).toLowerCase();
  const pw = typeof b.password === 'string' ? b.password : '';
  if (!id || !pw || pw.length > 128) throw new HttpError(400, 'bad');
  await rate(c, 'login:' + clientIp(c), 40, 600e3, 'login_slow');
  await rate(c, 'loginid:' + id, 10, 600e3, 'login_slow');
  const u = id.includes('@') ? await byEmail(c, id) : await c.env.DB.prepare('SELECT * FROM users WHERE username=?').bind(id).first();
  if (!u || !u.pass_hash) {
    DUMMY_HASH = DUMMY_HASH || await hashPassword('dummy-password-for-timing', c.env);
    await verifyPassword(pw, DUMMY_HASH, c.env);
    throw new HttpError(401, u && !u.pass_hash ? 'oauth_only' : 'bad');
  }
  const v = await verifyPassword(pw, u.pass_hash, c.env);
  if (!v.ok) throw new HttpError(401, 'bad');
  if (u.banned) throw new HttpError(403, 'banned');
  if (!u.email_verified) {
    try { await sendOtp(c, u.email, 'verify', u.name); } catch (e) { if (!(e instanceof HttpError)) throw e; }
    throw new HttpError(403, 'unverified', { email: u.email });
  }

  const known = await trustedDevice(c, u.id, b.deviceToken);
  if (known) return sessionReply(c, u, { deviceTrusted: true }, null, known.id);
  return beginDeviceChallenge(c, u);
}
async function beginDeviceChallenge(c, u) {
  await rate(c, 'newdevice:' + u.id, 8, 3600e3, 'login_slow');
  const challengeId = randomToken(24);
  const deviceTicket = randomToken(32);
  const challengeHash = await sha256hex(challengeId);
  const ticketHash = await sha256hex(deviceTicket);
  const signals = await clientSignalHashes(c);
  const t = Date.now();
  await c.env.DB.prepare(`INSERT INTO auth_challenges
    (challenge_hash,user_id,device_token_hash,ip_hash,ua_hash,purpose,attempts,expires_at,created_at)
    VALUES (?,?,?,?,?,'new_device',0,?,?)`)
    .bind(challengeHash, u.id, ticketHash, signals.ipHash, signals.uaHash, t + 10 * 60e3, t).run();
  await sentinelEvent(c, 'new_device_challenge', 'medium', u.id, { reason: 'untrusted_device' });
  try {
    await sendOtp(c, u.email, 'new_device', u.name);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM auth_challenges WHERE challenge_hash=?').bind(challengeHash).run();
    throw e;
  }
  const at = u.email.indexOf('@');
  const emailHint = at > 1 ? u.email.slice(0, 2) + '***' + u.email.slice(at) : '***';
  return c.send({ ok: true, step: 'device_verification', challengeId, deviceTicket, emailHint }, 202);
}

async function authForgot(c) {
  const b = await bodyOf(c);
  await captcha(c, b.cf);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const u = await byEmail(c, email);
  if (u && !u.banned) {
    try { await sendOtp(c, email, 'reset', u.name); }
    catch (e) { if (!(e instanceof HttpError) || e.code === 'mail' || e.code === 'mail_unconfigured') throw e; }
  }
  return c.send({ ok: true });   // same answer whether or not the account exists
}
async function authReset(c) {
  const b = await bodyOf(c);
  const email = oneLine(b.email).toLowerCase();
  await rate(c, 'resetip:' + clientIp(c), 30, 3600e3);
  checkPasswordPolicy(b.password, email);
  await checkOtp(c, email, 'reset', b.code);
  const u = await byEmail(c, email);
  if (!u) throw new HttpError(404, 'notfound');
  if (u.banned) throw new HttpError(403, 'banned');
  const hash = await hashPassword(b.password, c.env);
  const resetAt = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET pass_hash=?, email_verified=1 WHERE id=?').bind(hash, u.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),
    c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(resetAt, u.id),
    c.env.DB.prepare("UPDATE auth_challenges SET consumed_at=? WHERE user_id=? AND purpose='new_device' AND consumed_at IS NULL").bind(resetAt, u.id)
  ]);
  u.email_verified = 1;
  return sessionReply(c, u);
}
async function authLogout(c) {
  const tok = await tokenOf(c);
  if (tok) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256hex(tok)).run();
  return c.send({ ok: true });
}
async function authLogoutAll(c) {
  const u = await authUser(c);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),
    c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(Date.now(), u.id)
  ]);
  return c.send({ ok: true });
}

async function authExchange(c) {
  const b = await bodyOf(c);
  const code = typeof b.code === 'string' ? b.code : '';
  if (code.length < 20 || code.length > 80) throw new HttpError(400, 'bad');
  const h = await sha256hex(code);
  const row = await c.env.DB.prepare('SELECT * FROM login_codes WHERE code_hash=?').bind(h).first();
  if (!row) throw new HttpError(400, 'bad');
  const del = await c.env.DB.prepare('DELETE FROM login_codes WHERE code_hash=? AND expires_at>?').bind(h, Date.now()).run();
  if (!del.meta || del.meta.changes !== 1) throw new HttpError(400, 'bad');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(row.user_id).first();
  if (!u || u.banned || !u.email_verified || await identityBanned(c, 'email', u.email) || await identityBanned(c, 'university_id', u.uni_id)) throw new HttpError(403, 'banned');
  const known = await trustedDevice(c, u.id, b.deviceToken);
  if (known) return sessionReply(c, u, { deviceTrusted: true }, null, known.id);
  return beginDeviceChallenge(c, u);
}



/* first login with Google / GitHub: ask for the university id */
async function authDeviceVerify(c) {
  const b = await bodyOf(c);
  const challengeId = typeof b.challengeId === 'string' ? b.challengeId : '';
  if (challengeId.length < 20 || challengeId.length > 100) throw new HttpError(400, 'bad');
  await rate(c, 'deviceverify:' + clientIp(c), 30, 3600e3, 'otp_slow');
  const challengeHash = await sha256hex(challengeId);
  const ch = await c.env.DB.prepare(`SELECT * FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(challengeHash, Date.now()).first();
  if (!ch || !ch.device_token_hash) {
    await sentinelEvent(c, 'device_verify_failed', 'medium', ch ? ch.user_id : null, { reason: 'challenge_expired' });
    throw new HttpError(400, 'challenge_expired');
  }
  const ticket = typeof b.deviceTicket === 'string' ? b.deviceTicket : '';
  if (ticket.length < 32 || !safeEq(await sha256hex(ticket), ch.device_token_hash)) {
    await sentinelEvent(c, 'device_verify_failed', 'high', ch.user_id, { reason: 'ticket_mismatch' });
    throw new HttpError(400, 'challenge_expired');
  }
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  let otpHash;
  try { otpHash = await checkOtp(c, u.email, 'new_device', b.code, false); }
  catch (e) {
    await sentinelEvent(c, 'device_verify_failed', 'medium', u.id, { reason: e.code === 'otp_locked' ? 'otp_locked' : 'invalid_otp' });
    throw e;
  }
  const signals = await clientSignalHashes(c);
  const t = Date.now();
  const claim = c.env.DB.prepare(`UPDATE auth_challenges SET consumed_at=?
    WHERE id=? AND consumed_at IS NULL AND expires_at>?
    AND EXISTS (SELECT 1 FROM otps WHERE email=? AND purpose='new_device' AND code_hash=? AND expires_at>?)`)
    .bind(t, ch.id, t, u.email, otpHash, t);
  const consumeOtp = c.env.DB.prepare(`DELETE FROM otps WHERE email=? AND purpose='new_device' AND code_hash=?`).bind(u.email, otpHash);
  const insertDevice = c.env.DB.prepare(`INSERT INTO trusted_devices
    (user_id,token_hash,label,ua_hash,first_ip_hash,last_ip_hash,first_seen,last_seen,expires_at,revoked_at)
    SELECT ?,?,?, ?,?,?, ?,?,?,NULL
    WHERE EXISTS (SELECT 1 FROM auth_challenges WHERE id=? AND consumed_at=?)`)
    .bind(u.id, ch.device_token_hash, 'متصفح موثوق', signals.uaHash, signals.ipHash, signals.ipHash, t, t, t + 90 * 86400000, ch.id, t);
  const results = await c.env.DB.batch([claim, consumeOtp, insertDevice]);
  if (!results[0]?.meta || results[0].meta.changes !== 1) throw new HttpError(400, 'challenge_expired');
  // A ticket is returned only to the browser that initiated this challenge.
  const trusted = await c.env.DB.prepare('SELECT id FROM trusted_devices WHERE token_hash=? AND user_id=? AND revoked_at IS NULL').bind(ch.device_token_hash, u.id).first();
  if (!trusted) throw new HttpError(409, 'device_retry');
  const result = await sessionReply(c, u, { deviceTrusted: true }, ticket, trusted.id);
  try {
    await sendMail(c, u.email, 'تم التحقق من جهاز جديد — ERU Hub',
      mailHtml('تم تأكيد جهاز جديد', 'تم تأكيد تسجيل الدخول من متصفح جديد إلى حسابك. لو مش إنت، غيّر كلمة المرور وسجّل الخروج من كل الأجهزة.', '', 'يمكنك مراجعة الأجهزة الموثوقة وإلغاء أي جهاز لا تعرفه من إعدادات الأمان.'),
      'تم تأكيد جهاز جديد على حسابك في ERU Hub. لو مش إنت، غيّر كلمة المرور وسجّل الخروج من كل الأجهزة.');
  } catch (_) {}
  return result;
}

async function authDeviceResend(c) {
  const b = await bodyOf(c);
  const challengeId = typeof b.challengeId === 'string' ? b.challengeId : '';
  if (challengeId.length < 20 || challengeId.length > 100) throw new HttpError(400, 'bad');
  await rate(c, 'deviceresend:' + clientIp(c), 10, 3600e3, 'otp_slow');
  const ch = await c.env.DB.prepare(`SELECT id,user_id FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(await sha256hex(challengeId), Date.now()).first();
  if (!ch) throw new HttpError(400, 'challenge_expired');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  await sendOtp(c, u.email, 'new_device', u.name);
  await c.env.DB.prepare('UPDATE auth_challenges SET expires_at=? WHERE id=? AND user_id=? AND consumed_at IS NULL')
    .bind(Date.now() + 10 * 60e3, ch.id, u.id).run();
  return c.send({ ok: true });
}

// Authenticated device inventory: never expose device tokens or raw IP/UA.
async function authDevices(c) {
  const u = await authUser(c);
  const rows = await c.env.DB.prepare(`SELECT id,label,first_seen,last_seen,expires_at,revoked_at,
    CASE WHEN last_ip_hash IS NULL THEN 0 ELSE 1 END AS has_recent_network
    FROM trusted_devices WHERE user_id=? ORDER BY revoked_at IS NULL DESC,last_seen DESC LIMIT 30`).bind(u.id).all();
  return c.send({ ok: true, devices: rows.results || [] });
}
async function authDeviceRevoke(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const id = Number(b.deviceId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'bad');
  const t = Date.now();
  const r = await c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE id=? AND user_id=? AND revoked_at IS NULL')
    .bind(t, id, u.id).run();
  if (r.meta && r.meta.changes) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash IN (SELECT session_hash FROM session_device_links WHERE device_id=?)').bind(id).run();
  return c.send({ ok: true, revoked: !!(r.meta && r.meta.changes), sessionsRevoked: !!(r.meta && r.meta.changes) });
}

async function authComplete(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const uni = validUni(b.uniId);
  if (await identityBanned(c, 'university_id', uni)) throw new HttpError(403, 'banned');
  const name = b.name ? validName(c, b.name, u) : u.name;
  await c.env.DB.prepare('UPDATE users SET uni_id=?, name=?, profile_done=1 WHERE id=?').bind(uni, name, u.id).run();
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}

/* ===================== Google / GitHub sign-in ===================== */

const OAUTH = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'openid email profile', id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET' },
  github: { auth: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', scope: 'read:user user:email', id: 'GITHUB_CLIENT_ID', secret: 'GITHUB_CLIENT_SECRET' }
};
const safeNext = n => (typeof n === 'string' && /^[A-Za-z0-9_\-./?=&%]{0,200}$/.test(n) && !n.startsWith('//') && !n.includes('..')) ? n : '';
const backToSite = (c, hash) => new Response(null, { status: 302, headers: { Location: siteUrl(c.env) + 'account.html#' + hash, 'Cache-Control': 'no-store' } });

async function oauthStart(c, provider) {
  const cfg = OAUTH[provider];
  if (!cfg || !c.env[cfg.id] || !c.env[cfg.secret]) return backToSite(c, 'error=oauth_off');
  await rate(c, 'oauth:' + clientIp(c), 40, 600e3);
  const state = randomToken(24), next = safeNext(c.url.searchParams.get('next'));
  await c.env.DB.prepare('INSERT INTO oauth_states (state,provider,next,created_at) VALUES (?,?,?,?)').bind(state, provider, next, Date.now()).run();
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE created_at<?').bind(Date.now() - 3600e3).run();
  const q = new URLSearchParams({ client_id: c.env[cfg.id], redirect_uri: `${c.url.origin}/api/auth/${provider}/callback`, response_type: 'code', scope: cfg.scope, state });
  if (provider === 'google') { q.set('prompt', 'select_account'); q.set('access_type', 'online'); }
  return new Response(null, { status: 302, headers: { Location: cfg.auth + '?' + q, 'Cache-Control': 'no-store' } });
}

async function importAvatar(c, userId, url) {
  try {
    if (!url || !/^https:\/\//.test(url)) return false;
    const r = await fetch(url, { redirect: 'follow' });
    const mime = (r.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return false;
    const buf = await r.arrayBuffer();
    if (buf.byteLength < 100 || buf.byteLength > 120 * 1024) return false;
    await c.env.DB.prepare('INSERT INTO avatars (user_id,mime,data,ver) VALUES (?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime, data=excluded.data, ver=ver+1')
      .bind(userId, mime, b64(buf)).run();
    return true;
  } catch (_) { return false; }
}

async function oauthProfile(provider, access) {
  if (provider === 'google') {
    const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + access } });
    const j = await r.json();
    if (!j.sub || !j.email || j.email_verified === false) return null;
    return { id: String(j.sub), email: String(j.email).toLowerCase(), name: j.name || '', login: '', picture: j.picture ? String(j.picture).replace(/=s\d+(-c)?$/, '=s256-c') : '' };
  }
  const h = { Authorization: 'Bearer ' + access, 'User-Agent': 'eru-hub', Accept: 'application/vnd.github+json' };
  const [ur, er] = await Promise.all([fetch('https://api.github.com/user', { headers: h }), fetch('https://api.github.com/user/emails', { headers: h })]);
  const u = await ur.json(), emails = await er.json().catch(() => []);
  const primary = Array.isArray(emails) ? (emails.find(e => e.primary && e.verified) || emails.find(e => e.verified)) : null;
  if (!u.id || !primary) return null;
  return { id: String(u.id), email: String(primary.email).toLowerCase(), name: u.name || u.login || '', login: u.login || '', picture: u.avatar_url ? u.avatar_url + (u.avatar_url.includes('?') ? '&' : '?') + 's=256' : '' };
}

async function oauthUser(c, provider, p) {
  const DB = c.env.DB;
  const ident = await DB.prepare('SELECT user_id FROM identities WHERE provider=? AND provider_id=?').bind(provider, p.id).first();
  let u = ident ? await DB.prepare('SELECT * FROM users WHERE id=?').bind(ident.user_id).first() : null;
  if (!u) u = await byEmail(c, p.email);
  if (u) {
    if (!u.email_verified) { await DB.prepare('UPDATE users SET email_verified=1 WHERE id=?').bind(u.id).run(); u.email_verified = 1; }
    if (!ident) await DB.prepare('INSERT OR IGNORE INTO identities (provider,provider_id,user_id,created_at) VALUES (?,?,?,?)').bind(provider, p.id, u.id, Date.now()).run();
    if (!u.avatar_ver && !u.avatar_ext && p.picture) {
      if (await importAvatar(c, u.id, p.picture)) u.avatar_ver = 1;
      else { await DB.prepare('UPDATE users SET avatar_ext=? WHERE id=?').bind(p.picture, u.id).run(); u.avatar_ext = p.picture; }
      if (u.avatar_ver) await DB.prepare('UPDATE users SET avatar_ver=1 WHERE id=?').bind(u.id).run();
    }
    return u;
  }
  const name = (oneLine(p.name) || p.email.split('@')[0]).slice(0, LIM.name);
  const username = await uniqueUsername(c, p.login || p.email.split('@')[0]);
  const safeName = RESERVED_NAME.test(name) ? 'طالب' : name;
  const ins = await DB.prepare('INSERT INTO users (email,email_verified,username,name,role,profile_done,created_at) VALUES (?,1,?,?,?,0,?)')
    .bind(p.email, username, safeName, 'user', Date.now()).run();
  const id = ins.meta.last_row_id;
  await DB.prepare('INSERT INTO identities (provider,provider_id,user_id,created_at) VALUES (?,?,?,?)').bind(provider, p.id, id, Date.now()).run();
  if (p.picture) {
    if (await importAvatar(c, id, p.picture)) await DB.prepare('UPDATE users SET avatar_ver=1 WHERE id=?').bind(id).run();
    else await DB.prepare('UPDATE users SET avatar_ext=? WHERE id=?').bind(p.picture, id).run();
  }
  return DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
}

async function oauthCallback(c, provider) {
  const cfg = OAUTH[provider], q = c.url.searchParams;
  if (!cfg || !c.env[cfg.id]) return backToSite(c, 'error=oauth_off');
  if (q.get('error')) return backToSite(c, 'error=denied');
  const state = q.get('state') || '', code = q.get('code') || '';
  const st = state ? await c.env.DB.prepare('SELECT * FROM oauth_states WHERE state=? AND provider=?').bind(state, provider).first() : null;
  if (!st || !code) return backToSite(c, 'error=state');
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE state=?').bind(state).run();
  if (Date.now() - st.created_at > 10 * 60e3) return backToSite(c, 'error=state');
  try {
    const tr = await fetch(cfg.token, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: c.env[cfg.id], client_secret: c.env[cfg.secret], code, redirect_uri: `${c.url.origin}/api/auth/${provider}/callback`, grant_type: 'authorization_code' })
    });
    const tj = await tr.json();
    if (!tj.access_token) return backToSite(c, 'error=token');
    const p = await oauthProfile(provider, tj.access_token);
    if (!p) return backToSite(c, 'error=noemail');
    if (await identityBanned(c, 'email', p.email)) return backToSite(c, 'error=banned');
    const u = await oauthUser(c, provider, p);
    if (u.banned || await identityBanned(c, 'university_id', u.uni_id)) return backToSite(c, 'error=banned');
    await applyRole(c, u);
    const loginCode = randomToken(32);
    await c.env.DB.prepare('INSERT INTO login_codes (code_hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha256hex(loginCode), u.id, Date.now() + 120000).run();
    return backToSite(c, `code=${loginCode}&next=${encodeURIComponent(st.next || '')}`);
  } catch (e) {
    console.error('oauth failed', String(e && e.message || e));
    return backToSite(c, 'error=oauth');
  }
}

/* ===================== profile, avatars, public cards ===================== */

async function meGet(c) {
  const u = await authUser(c);
  return c.send({ ok: true, user: selfUser(c, u) });
}
async function meUpdate(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const sets = [], vals = [];
  if (b.name !== undefined) { sets.push('name=?'); vals.push(validName(c, b.name, u)); }
  if (b.bio !== undefined) { const bio = clean(b.bio).replace(/\n{2,}/g, '\n').slice(0, LIM.bio); sets.push('bio=?'); vals.push(bio); }
  if (b.uniId !== undefined) { sets.push('uni_id=?', 'profile_done=1'); vals.push(validUni(b.uniId)); }
  if (b.username !== undefined) {
    const un = String(b.username).toLowerCase().trim();
    if (!/^[a-z0-9_.]{3,20}$/.test(un) || /^[._]|[._]$/.test(un)) throw new HttpError(400, 'username');
    if (un !== u.username) {
      const hit = await c.env.DB.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').bind(un, u.id).first();
      if (hit) throw new HttpError(409, 'username_taken');
      sets.push('username=?'); vals.push(un);
    }
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id=?`).bind(...vals, u.id).run();
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
function sniffImage(a) {
  if (a.length > 12 && a[0] === 0xFF && a[1] === 0xD8 && a[2] === 0xFF) return 'image/jpeg';
  if (a.length > 12 && a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4E && a[3] === 0x47) return 'image/png';
  if (a.length > 12 && a[0] === 0x52 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x46 && a[8] === 0x57 && a[9] === 0x45 && a[10] === 0x42 && a[11] === 0x50) return 'image/webp';
  return '';
}
async function meAvatar(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
  if (!m) throw new HttpError(400, 'image');
  let bytes;
  try { bytes = unb64(m[2]); } catch (_) { throw new HttpError(400, 'image'); }
  if (bytes.length > LIM.avatarBytes) throw new HttpError(413, 'image_big');
  const mime = sniffImage(bytes);
  if (!mime) throw new HttpError(400, 'image');
  await rate(c, 'avatar:' + u.id, 12, 3600e3);
  const ver = (u.avatar_ver || 0) + 1;
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO avatars (user_id,mime,data,ver) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime, data=excluded.data, ver=excluded.ver').bind(u.id, mime, b64(bytes), ver),
    c.env.DB.prepare('UPDATE users SET avatar_ver=?, avatar_ext=NULL WHERE id=?').bind(ver, u.id)
  ]);
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
async function meAvatarRemove(c) {
  const u = await authUser(c);
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM avatars WHERE user_id=?').bind(u.id), c.env.DB.prepare('UPDATE users SET avatar_ver=0, avatar_ext=NULL WHERE id=?').bind(u.id)]);
  const nu = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(u.id).first();
  return c.send({ ok: true, user: selfUser(c, nu) });
}
async function avatarGet(c) {
  const id = toInt(c.url.searchParams.get('u'));
  const row = id && await c.env.DB.prepare('SELECT mime,data FROM avatars WHERE user_id=?').bind(id).first();
  if (!row) return new Response('', { status: 404, headers: { ...c.cors, 'Cache-Control': 'public, max-age=300' } });
  return new Response(unb64(row.data), { headers: { ...c.cors, 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' } });
}
async function meDelete(c) {
  const u = await authUser(c);
  const b = await bodyOf(c);
  if (u.role === 'owner') throw new HttpError(400, 'owner_cannot_delete');
  if (u.pass_hash) { const v = await verifyPassword(String(b.password || ''), u.pass_hash, c.env); if (!v.ok) throw new HttpError(401, 'bad'); }
  else if (b.confirm !== 'DELETE') throw new HttpError(400, 'confirm');
  const dh = 'u' + u.id, DB = c.env.DB;
  await DB.batch([
    DB.prepare(`DELETE FROM messages WHERE user_id=? AND visibility='private'`).bind(u.id),
    DB.prepare(`UPDATE messages SET user_id=NULL, anon=1, nick='حساب محذوف', avatar='👤', device_hash='deleted' WHERE user_id=?`).bind(u.id),
    DB.prepare('DELETE FROM reactions WHERE device_hash=?').bind(dh), DB.prepare('DELETE FROM reports WHERE device_hash=?').bind(dh),
    DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id), DB.prepare('DELETE FROM push_subs WHERE user_id=?').bind(u.id),
    DB.prepare('DELETE FROM avatars WHERE user_id=?').bind(u.id), DB.prepare('DELETE FROM identities WHERE user_id=?').bind(u.id),
    DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)
  ]);
  return c.send({ ok: true });
}
async function userCard(c) {
  const b = await bodyOf(c);
  const id = toInt(b.id) || toInt(c.url.searchParams.get('id'));
  const u = id && await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
  if (!u || u.banned) throw new HttpError(404, 'notfound');
  const viewer = await authUser(c, false);
  const privacy = await c.env.DB.prepare('SELECT profile_visibility,show_uni_id FROM user_privacy_settings WHERE user_id=?').bind(u.id).first();
  if (privacy && privacy.profile_visibility === 'private' && (!viewer || (viewer.id !== u.id && !isAdminRole(viewer.role))))
    throw new HttpError(404, 'notfound');
  const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE user_id=? AND status='approved' AND visibility='public' AND anon=0`).bind(u.id).first();
  return c.send({ ok: true, user: pubUser(c, u, { posts: n.n, uniId: privacy && privacy.show_uni_id ? (u.uni_id || '') : '' }) });
}

/* ===================== the wall: صوت طلاب ERU ===================== */

const ANON_ANIMALS = [['🦊', 'ثعلب', 0], ['🐼', 'باندا', 0], ['🦁', 'أسد', 0], ['🐯', 'نمر', 0], ['🐨', 'كوالا', 0], ['🐸', 'ضفدع', 0], ['🦉', 'بومة', 1], ['🐙', 'أخطبوط', 0],
  ['🦄', 'يونيكورن', 0], ['🐬', 'دولفين', 0], ['🦋', 'فراشة', 1], ['🐧', 'بطريق', 0], ['🦅', 'نسر', 0], ['🐢', 'سلحفاة', 1], ['🐝', 'نحلة', 1], ['🦔', 'قنفذ', 0]];
const ANON_ADJ = ['هادي', 'شاطر', 'رايق', 'مبدع', 'طموح', 'ذكي', 'فضولي', 'مرح', 'شجاع', 'متفائل', 'نشيط', 'أصيل'];
function anonIdentity() {
  const r = crypto.getRandomValues(new Uint32Array(3));
  const a = ANON_ANIMALS[r[0] % ANON_ANIMALS.length], adj = ANON_ADJ[r[1] % ANON_ADJ.length];
  return { nick: `${a[1]} ${a[2] ? adj + 'ة' : adj}`, avatar: a[0], hue: r[2] % 360 };
}

/* one SELECT used everywhere: the message + its author + the quoted message */
const MSG_SQL = `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue,
    COALESCE(up.profile_visibility,'public') AS profile_visibility,
    q.id AS qid, COALESCE(CASE WHEN q.anon=0 AND COALESCE(qp.profile_visibility,'public')<>'private' THEN qu.name END, q.nick, CASE WHEN qp.profile_visibility='private' THEN 'طالب' END) AS qn, substr(q.body,1,90) AS qb
  FROM messages m
  LEFT JOIN users u ON u.id=m.user_id
  LEFT JOIN user_privacy_settings up ON up.user_id=u.id
  LEFT JOIN messages q ON q.id=m.quote_id AND q.status='approved'
  LEFT JOIN users qu ON qu.id=q.user_id
  LEFT JOIN user_privacy_settings qp ON qp.user_id=qu.id`;

function pub(c, m, me, mineR) {
  const privateProfile = m.profile_visibility === 'private' && !(me && (me.id === m.user_id || isAdminRole(me.role)));
  const named = m.user_id && !m.anon && m.un != null && !privateProfile;
  const admin = named ? isAdminRole(m.ur) : !!m.is_admin;
  return {
    id: m.id, parent: m.parent_id, tag: m.tag, body: m.body,
    author: named ? { id: m.user_id, name: m.un, username: m.uu, role: m.ur, avatar: avatarUrl(c, { id: m.user_id, avatar_ver: m.uv, avatar_ext: m.ue }) } : null,
    nick: named ? m.un : (m.is_admin && !m.user_id ? 'الإدارة' : (privateProfile ? 'طالب' : m.nick)), avatar: m.avatar, hue: m.hue,
    admin, owner: named && m.ur === 'owner', anon: !named,
    progress: m.progress || null, pinned: !!m.pinned, replies: m.reply_count,
    reactions: safeJson(m.react_json), my: (mineR && mineR[m.id]) || null,
    mine: !!(me && m.user_id === me.id), ts: m.created_at,
    quote: m.quote_id && m.qn != null ? { id: m.quote_id, nick: m.qn, body: m.qb } : null
  };
}
async function myReactions(c, me, ids) {
  const out = {};
  if (!me || !ids.length) return out;
  const ph = ids.map(() => '?').join(',');
  const r = await c.env.DB.prepare(`SELECT message_id, emoji FROM reactions WHERE device_hash=? AND message_id IN (${ph})`).bind('u' + me.id, ...ids).all();
  for (const x of r.results) out[x.message_id] = x.emoji;
  return out;
}

async function feed(c) {
  const q = c.url.searchParams, b = await bodyOf(c);
  const me = await authUser(c, false);
  const get = k => (b[k] !== undefined ? b[k] : q.get(k));
  const tag = TAGS.includes(get('tag')) ? get('tag') : null;
  const sort = get('sort') === 'top' ? 'top' : 'new';
  const cursor = get('cursor') ? String(get('cursor')) : '';
  const cur = cursor.split('_').map(Number);
  const hasCur = cur.length === 2 && cur.every(Number.isFinite);

  let where = `m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.pinned=0`;
  const p = [];
  if (tag) { where += ' AND m.tag=?'; p.push(tag); }
  if (hasCur) {
    if (sort === 'top') { where += ' AND (m.score<? OR (m.score=? AND m.id<?))'; p.push(cur[0], cur[0], cur[1]); }
    else { where += ' AND (m.pub_at<? OR (m.pub_at=? AND m.id<?))'; p.push(cur[0], cur[0], cur[1]); }
  }
  const order = sort === 'top' ? 'm.score DESC, m.id DESC' : 'm.pub_at DESC, m.id DESC';
  const rows = (await c.env.DB.prepare(`${MSG_SQL} WHERE ${where} ORDER BY ${order} LIMIT ?`).bind(...p, LIM.page + 1).all()).results;
  const more = rows.length > LIM.page;
  if (more) rows.pop();
  let pinned = [];
  if (!cursor) {
    const pw = `m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.pinned=1` + (tag ? ' AND m.tag=?' : '');
    pinned = (await c.env.DB.prepare(`${MSG_SQL} WHERE ${pw} ORDER BY m.pub_at DESC LIMIT 5`).bind(...(tag ? [tag] : [])).all()).results;
  }
  const mineR = await myReactions(c, me, [...pinned, ...rows].map(r => r.id));
  const last = rows[rows.length - 1];
  return c.send({
    pinned: pinned.map(r => pub(c, r, me, mineR)), items: rows.map(r => pub(c, r, me, mineR)),
    next: more && last ? (sort === 'top' ? `${last.score}_${last.id}` : `${last.pub_at}_${last.id}`) : null, serverTime: Date.now()
  });
}
async function repliesList(c) {
  const b = await bodyOf(c);
  const me = await authUser(c, false);
  const parent = toInt(b.parent) || toInt(c.url.searchParams.get('parent'));
  const par = parent && await c.env.DB.prepare('SELECT id,status,visibility,parent_id FROM messages WHERE id=?').bind(parent).first();
  if (!par || par.parent_id !== null || par.status !== 'approved' || par.visibility !== 'public') throw new HttpError(404, 'notfound');
  const rows = (await c.env.DB.prepare(`${MSG_SQL} WHERE m.parent_id=? AND m.status='approved' ORDER BY m.id ASC LIMIT 100`).bind(parent).all()).results;
  const mineR = await myReactions(c, me, rows.map(r => r.id));
  return c.send({ items: rows.map(r => pub(c, r, me, mineR)) });
}
async function whatsNew(c) {
  const b = await bodyOf(c);
  const since = Number(c.url.searchParams.get('since')) || Number(b.since) || 0;
  const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE parent_id IS NULL AND status='approved' AND visibility='public' AND pub_at>?`).bind(since).first();
  return c.send({ n: r.n, serverTime: Date.now() });
}
async function mineList(c) {
  const me = await authUser(c);
  const rows = (await c.env.DB.prepare('SELECT * FROM messages WHERE user_id=? AND parent_id IS NULL ORDER BY created_at DESC LIMIT 30').bind(me.id).all()).results;
  let ar = [];
  if (rows.length) {
    const ph = rows.map(() => '?').join(',');
    ar = (await c.env.DB.prepare(
      `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue FROM messages m LEFT JOIN users u ON u.id=m.user_id
       WHERE m.parent_id IN (${ph}) AND m.is_admin=1 AND m.status='approved' ORDER BY m.id ASC`).bind(...rows.map(r => r.id)).all()).results;
  }
  return c.send({
    items: rows.map(r => ({
      id: r.id, tag: r.tag, body: r.body, ts: r.created_at, visibility: r.visibility, status: r.status, anon: !!r.anon,
      progress: r.progress || null, replies: r.reply_count, reactions: safeJson(r.react_json),
      adminReplies: ar.filter(a => a.parent_id === r.id).map(a => ({ id: a.id, body: a.body, ts: a.created_at, by: a.un || 'الإدارة', avatar: a.user_id ? avatarUrl(c, { id: a.user_id, avatar_ver: a.uv, avatar_ext: a.ue }) : null }))
    }))
  });
}

async function createMessage(c, kind) {
  const me = await authUser(c);
  if (!me.profile_done) throw new HttpError(403, 'profile_incomplete');
  const b = await bodyOf(c);
  const body = clean(b.body);
  if (body.length < 2) throw new HttpError(400, 'short');
  if (body.length > LIM.body) throw new HttpError(400, 'long');
  const isPost = kind === 'post';
  const priv = isPost && b.private === true;
  const admin = isAdminRole(me.role);
  const ih = await ipHash(c), dh = 'u' + me.id;
  const per10 = isPost ? LIM.postsPer10m : LIM.repliesPer10m, perDay = isPost ? LIM.postsPerDay : LIM.repliesPerDay;
  if (!admin) {
    const sql = `SELECT COALESCE(SUM(CASE WHEN created_at>? THEN 1 ELSE 0 END),0) AS s, COUNT(*) AS d FROM messages WHERE %COL%=? AND created_at>? AND is_admin=0 AND ((parent_id IS NULL)=?)`;
    const [a, d] = await c.env.DB.batch([
      c.env.DB.prepare(sql.replace('%COL%', 'ip_hash')).bind(Date.now() - 600000, ih, Date.now() - 864e5, isPost ? 1 : 0),
      c.env.DB.prepare(sql.replace('%COL%', 'device_hash')).bind(Date.now() - 600000, dh, Date.now() - 864e5, isPost ? 1 : 0)
    ]);
    for (const r of [a.results[0], d.results[0]]) { if (r.s >= per10) throw new HttpError(429, 'slow'); if (r.d >= perDay) throw new HttpError(429, 'daily'); }
  }
  const dup = await c.env.DB.prepare('SELECT 1 FROM messages WHERE device_hash=? AND created_at>? AND body=? LIMIT 1').bind(dh, Date.now() - 3600000, body).first();
  if (dup) throw new HttpError(429, 'dup');

  const anon = !admin && b.anon === true;                      // admins always sign their messages (badge)
  const ident = anon ? anonIdentity() : { nick: me.name, avatar: '👤', hue: 210 };
  const tag = TAGS.includes(b.tag) ? b.tag : 'opinion';
  const flagged = needsReview(body) ? 1 : 0;
  let parentId = null, quoteId = null, quote = null, par = null;
  const visibility = priv ? 'private' : 'public';
  if (!isPost) {
    parentId = toInt(b.parent);
    par = parentId && await c.env.DB.prepare('SELECT id,status,visibility,parent_id,user_id,body FROM messages WHERE id=?').bind(parentId).first();
    if (!par || par.parent_id !== null || par.status !== 'approved' || par.visibility !== 'public') throw new HttpError(404, 'notfound');
    const qid = toInt(b.quote);
    if (qid) {
      const qm = await c.env.DB.prepare(`SELECT id,nick,body FROM messages WHERE id=? AND parent_id=? AND status='approved'`).bind(qid, parentId).first();
      if (qm) { quoteId = qm.id; quote = { id: qm.id, nick: qm.nick, body: qm.body.slice(0, 90) }; }
    }
  }
  /* posts wait for review (admins publish at once); private ones go to the inbox; clean replies appear at once */
  const status = admin ? 'approved' : isPost ? 'pending' : (flagged ? 'pending' : 'approved');
  const t = Date.now();
  const pubAt = status === 'approved' && (!isPost || !priv) ? t : null;
  const ins = await c.env.DB.prepare(
    `INSERT INTO messages (parent_id,quote_id,tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,flagged,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(parentId, quoteId, tag, body, ident.nick, ident.avatar, ident.hue, dh, ih, admin ? 1 : 0, visibility, status, flagged, t, pubAt, me.id, anon ? 1 : 0).run();
  const id = ins.meta.last_row_id;

  if (!isPost && status === 'approved') {
    await c.env.DB.prepare('UPDATE messages SET reply_count=reply_count+1, score=score+2 WHERE id=?').bind(parentId).run();
    if (par.user_id && par.user_id !== me.id) {
      await notifyUser(c, par.user_id, admin ? '🛡️ رد من الإدارة على رسالتك' : '💬 حد رد على رسالتك', `${anon ? 'طالب مجهول' : me.name}: ${body.slice(0, 80)}`, siteUrl(c.env) + '#vw', 'replies');
    }
  }
  if ((isPost && !admin) || (flagged && !isPost)) {
    tg(c, `${priv ? '🔒 رسالة خاصة' : isPost ? '📨 رسالة جديدة' : '🚩 رد محتاج مراجعة'} — ${TAG_LABEL[tag]}\n${me.name} (@${me.username})${anon ? ' [مجهول للناس]' : ''}\n\n${body.slice(0, 300)}\n\n${adminLink(c)}`);
  }
  const row = { id, parent_id: parentId, quote_id: quoteId, tag, body, nick: ident.nick, avatar: ident.avatar, hue: ident.hue, is_admin: admin ? 1 : 0, progress: null, pinned: 0, reply_count: 0, react_json: '{}',
    created_at: t, user_id: me.id, anon: anon ? 1 : 0, un: me.name, uu: me.username, ur: me.role, uv: me.avatar_ver, ue: me.avatar_ext, qn: quote && quote.nick, qb: quote && quote.body };
  return c.send({ ok: true, id, status, visibility, message: pub(c, row, me, {}) }, 201);
}

async function react(c) {
  const me = await authUser(c);
  if (!memLimit('r:' + me.id, LIM.reactPerMin, 60000)) throw new HttpError(429, 'slow');
  const b = await bodyOf(c);
  const id = toInt(b.id), want = b.emoji == null ? null : String(b.emoji), dh = 'u' + me.id;
  if (want !== null && !EMOJIS.includes(want)) throw new HttpError(400, 'bad');
  const m = id && await c.env.DB.prepare('SELECT id,parent_id,status,visibility,user_id FROM messages WHERE id=?').bind(id).first();
  if (!m || m.status !== 'approved' || m.visibility !== 'public') throw new HttpError(404, 'notfound');
  const cur = await c.env.DB.prepare('SELECT emoji FROM reactions WHERE message_id=? AND device_hash=?').bind(id, dh).first();
  const old = cur ? cur.emoji : null;
  if (old !== want) {
    const bump = (e, d) => c.env.DB.prepare(
      `UPDATE messages SET react_json=json_set(react_json,'$."${e}"',MAX(0,COALESCE(json_extract(react_json,'$."${e}"'),0)+?)), score=MAX(0,score+?) WHERE id=?`
    ).bind(d, m.parent_id === null ? d : 0, id);
    const st = [];
    if (old) st.push(bump(old, -1));
    if (want) st.push(bump(want, 1));
    if (!want) st.push(c.env.DB.prepare('DELETE FROM reactions WHERE message_id=? AND device_hash=?').bind(id, dh));
    else st.push(c.env.DB.prepare('INSERT INTO reactions (message_id,device_hash,emoji,created_at) VALUES (?,?,?,?) ON CONFLICT(message_id,device_hash) DO UPDATE SET emoji=excluded.emoji').bind(id, dh, want, Date.now()));
    await c.env.DB.batch(st);
  }
  const row = await c.env.DB.prepare('SELECT react_json FROM messages WHERE id=?').bind(id).first();
  return c.send({ ok: true, reactions: safeJson(row.react_json), my: want });
}

async function report(c) {
  const me = await authUser(c);
  const b = await bodyOf(c);
  const id = toInt(b.id), dh = 'u' + me.id;
  const reason = REASONS.includes(b.reason) ? b.reason : 'other';
  const m = id && await c.env.DB.prepare(`SELECT m.*, u.role AS ur FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.id=?`).bind(id).first();
  if (!m || m.status !== 'approved' || m.visibility !== 'public' || m.is_admin || isAdminRole(m.ur)) throw new HttpError(404, 'notfound');
  const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE device_hash=? AND created_at>?').bind(dh, Date.now() - 864e5).first();
  if (n.n >= LIM.reportsPerDay) throw new HttpError(429, 'daily');
  const ins = await c.env.DB.prepare('INSERT OR IGNORE INTO reports (message_id,device_hash,reason,created_at) VALUES (?,?,?,?)').bind(id, dh, reason, Date.now()).run();
  if (!ins.meta.changes) return c.send({ ok: true, dup: true });
  await c.env.DB.prepare('UPDATE messages SET report_count=report_count+1 WHERE id=?').bind(id).run();
  const cnt = (await c.env.DB.prepare('SELECT report_count FROM messages WHERE id=?').bind(id).first()).report_count;
  let hidden = false;
  if (cnt >= LIM.autoHide) { await setStatus(c, { ...m, report_count: cnt }, 'hidden'); hidden = true; }
  if (cnt === 1 || hidden) tg(c, `${hidden ? '🙈 اتخفت أوتوماتيك' : '⚑ بلاغ جديد'} (${cnt}) — ${REASON_LABEL[reason]}\n${m.nick}: ${m.body.slice(0, 200)}\n\n${adminLink(c)}`);
  return c.send({ ok: true, hidden });
}
async function deleteOwn(c) {
  const me = await authUser(c);
  const b = await bodyOf(c);
  const m = await c.env.DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.id)).first();
  if (!m || m.user_id !== me.id) throw new HttpError(404, 'notfound');
  await deleteMessage(c, m);
  return c.send({ ok: true });
}

/* ---------- moderation helpers ---------- */
async function setStatus(c, m, ns) {
  const wasLive = m.status === 'approved' && m.visibility === 'public';
  const nowLive = ns === 'approved' && m.visibility === 'public';
  const st = [c.env.DB.prepare('UPDATE messages SET status=?, pub_at=? WHERE id=?').bind(ns, nowLive && !wasLive ? Date.now() : m.pub_at, m.id)];
  if (m.parent_id && wasLive !== nowLive) {
    const d = nowLive ? 1 : -1;
    st.push(c.env.DB.prepare('UPDATE messages SET reply_count=MAX(0,reply_count+?), score=MAX(0,score+?) WHERE id=?').bind(d, 2 * d, m.parent_id));
  }
  await c.env.DB.batch(st);
}
async function deleteMessage(c, m) {
  const wasLive = m.status === 'approved' && m.visibility === 'public';
  const DB = c.env.DB;
  const st = [
    DB.prepare('DELETE FROM reactions WHERE message_id IN (SELECT id FROM messages WHERE id=? OR parent_id=?)').bind(m.id, m.id),
    DB.prepare('DELETE FROM reports WHERE message_id IN (SELECT id FROM messages WHERE id=? OR parent_id=?)').bind(m.id, m.id),
    DB.prepare('DELETE FROM messages WHERE id=? OR parent_id=?').bind(m.id, m.id)
  ];
  if (m.parent_id && wasLive) st.push(DB.prepare('UPDATE messages SET reply_count=MAX(0,reply_count-1), score=MAX(0,score-2) WHERE id=?').bind(m.parent_id));
  await DB.batch(st);
}

/* ===================== notifications: Web Push + news feed ===================== */

const PUSH_CHUNK = env => Math.min(40, Math.max(1, parseInt(env.PUSH_CHUNK, 10) || 6));
const pushReady = env => !!(env.VAPID_PUBLIC && env.VAPID_PRIVATE);

/* ---- VAPID (RFC 8292) ---- */
let vapidKeyCache = null;
async function vapidSigningKey(env) {
  const pub = unb64u(env.VAPID_PUBLIC);
  if (vapidKeyCache && vapidKeyCache.pub === env.VAPID_PUBLIC) return vapidKeyCache.key;
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: env.VAPID_PRIVATE, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidKeyCache = { pub: env.VAPID_PUBLIC, key };
  return key;
}
const jwtCache = new Map();
async function vapidAuth(env, endpoint) {
  const aud = new URL(endpoint).origin, t = Math.floor(Date.now() / 1000);
  const hit = jwtCache.get(aud);
  if (hit && hit.exp - t > 3600) return hit.header;
  const exp = t + 12 * 3600;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp, sub: env.VAPID_SUBJECT || 'mailto:admin@example.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidSigningKey(env), enc.encode(`${head}.${claims}`));
  const header = `vapid t=${head}.${claims}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
  jwtCache.set(aud, { exp, header });
  return header;
}

/* ---- payload encryption: RFC 8291 (aes128gcm) ---- */
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function newEphemeral() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)) };
}
/* eph / salt can be injected (used by the RFC test vector); in production they are random */
async function encryptPayload(p256dh, authSecret, plaintext, eph, salt) {
  const ua = unb64u(p256dh), auth = unb64u(authSecret);
  salt = salt || crypto.getRandomValues(new Uint8Array(16));
  eph = eph || await newEphemeral();
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.priv, 256));
  const keyInfo = new Uint8Array([...enc.encode('WebPush: info\0'), ...ua, ...eph.pub]);
  const ikm = await hkdf(auth, ecdh, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const data = new Uint8Array(plaintext.length + 1); data.set(plaintext); data[plaintext.length] = 2;   // 0x02 = last record
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, data));
  const out = new Uint8Array(16 + 4 + 1 + eph.pub.length + ct.length);
  out.set(salt, 0); new DataView(out.buffer).setUint32(16, 4096); out[20] = eph.pub.length; out.set(eph.pub, 21); out.set(ct, 21 + eph.pub.length);
  return out;
}

/* returns 'ok' | 'gone' (subscription is dead) | 'retry' */
async function sendOnePush(env, sub, body, eph, opts = {}) {
  try {
    const payload = await encryptPayload(sub.p256dh, sub.auth, body, eph);
    const r = await fetch(sub.endpoint, {
      method: 'POST',
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(opts.ttl || 86400), Urgency: opts.urgency || 'normal', Authorization: await vapidAuth(env, sub.endpoint) },
      body: payload
    });
    if (r.body) r.body.cancel();
    if (r.status >= 200 && r.status < 300) return 'ok';
    if (r.status === 404 || r.status === 410) return 'gone';
    return 'retry';
  } catch (_) { return 'retry'; }
}

/* ---- who gets a job ---- */
function audienceSql(job) {
  const topic = `(',' || topics || ',') LIKE ?`;
  if (String(job.audience).startsWith('user:')) return { sql: `${topic} AND user_id=?`, params: [`%,${job.topic},%`, toInt(String(job.audience).slice(5))] };
  return { sql: topic, params: [`%,${job.topic},%`] };
}
async function processChunk(env, jobId, ids) {
  const DB = env.DB;
  const job = await DB.prepare('SELECT * FROM push_jobs WHERE id=?').bind(jobId).first();
  if (!job || !ids.length) return { sent: 0, failed: 0 };
  const ph = ids.map(() => '?').join(',');
  const subs = (await DB.prepare(`SELECT * FROM push_subs WHERE id IN (${ph})`).bind(...ids).all()).results;
  const body = enc.encode(JSON.stringify({ title: job.title, body: job.body, url: job.url || siteUrl(env), tag: `${job.topic}-${job.id}`, ts: Date.now() })).slice(0, 3000);
  const eph = await newEphemeral();              // one ephemeral key per chunk keeps CPU low
  let sent = 0, failed = 0; const dead = [], bumped = [];
  for (const s of subs) {
    const r = await sendOnePush(env, s, body, eph, { urgency: job.topic === 'news' ? 'high' : 'normal' });
    if (r === 'ok') { sent++; if (s.fails) bumped.push([s.id, 0]); }
    else if (r === 'gone') { failed++; dead.push(s.id); }
    else { failed++; if (s.fails + 1 >= 5) dead.push(s.id); else bumped.push([s.id, s.fails + 1]); }
  }
  failed += ids.length - subs.length;           // subscriptions that disappeared meanwhile
  const st = [DB.prepare(`UPDATE push_jobs SET sent=sent+?, failed=failed+?, status=CASE WHEN sent+?+failed+?>=total THEN 'done' ELSE status END WHERE id=?`).bind(sent, failed, sent, failed, jobId)];
  for (const id of dead) st.push(DB.prepare('DELETE FROM push_subs WHERE id=?').bind(id));
  for (const [id, f] of bumped) st.push(DB.prepare('UPDATE push_subs SET fails=? WHERE id=?').bind(f, id));
  await DB.batch(st);
  return { sent, failed };
}

/* creates the job and fans it out through the Queue (or leaves it to the cron when there is no Queue) */
async function enqueuePush(c, { title, body, url, topic, audience, by }) {
  const env = c.env, DB = env.DB;
  topic = TOPICS.includes(topic) ? topic : 'news'; audience = audience || 'all';
  const job = { title: String(title).slice(0, 90), body: String(body).slice(0, 300), url: url || null, topic, audience };
  const { sql, params } = audienceSql(job);
  const ids = (await DB.prepare(`SELECT id FROM push_subs WHERE ${sql} ORDER BY id LIMIT 20000`).bind(...params).all()).results.map(r => r.id);
  const ins = await DB.prepare('INSERT INTO push_jobs (title,body,url,topic,audience,total,status,created_at,created_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(job.title, job.body, job.url, topic, audience, ids.length, ids.length ? (env.PUSH_QUEUE ? 'sending' : 'queued') : 'done', Date.now(), by || null).run();
  const jobId = ins.meta.last_row_id;
  if (ids.length && env.PUSH_QUEUE) {
    const n = PUSH_CHUNK(env), msgs = [];
    for (let i = 0; i < ids.length; i += n) msgs.push({ body: { jobId, ids: ids.slice(i, i + n) } });
    for (let i = 0; i < msgs.length; i += 100) await env.PUSH_QUEUE.sendBatch(msgs.slice(i, i + 100));
  }
  return { jobId, total: ids.length };
}
async function notifyUser(c, userId, title, body, url, topic) {
  if (!pushReady(c.env) || !userId) return;
  try {
    const key = `n:${userId}:${topic}`;
    if (!memLimit(key, 3, 600000)) return;            // at most 3 per 10 min per user and topic (per isolate)
    await enqueuePush(c, { title, body, url, topic, audience: 'user:' + userId });
  } catch (e) { console.error('notifyUser', String(e && e.message || e)); }
}
async function announce(c, { kind, title, body, url, by, push }) {
  const ann = await c.env.DB.prepare('INSERT INTO announcements (kind,title,body,url,created_at,created_by) VALUES (?,?,?,?,?,?)')
    .bind(kind || 'news', String(title).slice(0, 90), String(body).slice(0, 300), url || null, Date.now(), by || null).run();
  let job = null;
  if (push !== false && pushReady(c.env)) job = await enqueuePush(c, { title, body, url, topic: kind === 'drive' ? 'drive' : 'news', by });
  return { id: ann.meta.last_row_id, job };
}

/* ---- queue consumer + cron fallback ---- */
async function pushQueue(batch, env) {
  for (const msg of batch.messages) {
    try { await processChunk(env, msg.body.jobId, msg.body.ids); msg.ack(); }
    catch (e) { console.error('push chunk', String(e && e.message || e)); msg.retry({ delaySeconds: 30 }); }
  }
}
async function pushCronTick(env) {
  if (env.PUSH_QUEUE || !pushReady(env)) return;
  const job = await env.DB.prepare(`SELECT * FROM push_jobs WHERE status='queued' ORDER BY id LIMIT 1`).first();
  if (!job) return;
  const { sql, params } = audienceSql(job);
  const ids = (await env.DB.prepare(`SELECT id FROM push_subs WHERE id>? AND ${sql} ORDER BY id LIMIT ?`).bind(job.cursor, ...params, PUSH_CHUNK(env)).all()).results.map(r => r.id);
  if (!ids.length) { await env.DB.prepare(`UPDATE push_jobs SET status='done' WHERE id=?`).bind(job.id).run(); return; }
  await env.DB.prepare('UPDATE push_jobs SET cursor=? WHERE id=?').bind(ids[ids.length - 1], job.id).run();
  await processChunk(env, job.id, ids);
}

/* ---- endpoints ---- */
async function appConfig(c) {
  const e = c.env;
  return c.send({
    ok: true, site: siteUrl(e), google: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), github: !!(e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET),
    mail: ['gas', 'brevo', 'resend', 'log'].includes((e.MAIL_PROVIDER || '').toLowerCase()), captcha: e.TURNSTILE_SITEKEY || '', push: pushReady(e), vapid: e.VAPID_PUBLIC || ''
  });
}
async function pushSubscribe(c) {
  const b = await bodyOf(c), me = await authUser(c, false);
  const s = b.sub || {};
  if (!pushReady(c.env)) throw new HttpError(503, 'push_off');
  if (typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 600 || !s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string') throw new HttpError(400, 'bad');
  if (unb64u(s.keys.p256dh).length !== 65 || unb64u(s.keys.auth).length !== 16) throw new HttpError(400, 'bad');
  await rate(c, 'sub:' + clientIp(c), 20, 3600e3);
  const topics = Array.isArray(b.topics) ? b.topics.filter(t => TOPICS.includes(t)).join(',') : 'news,drive,replies,dm';
  await c.env.DB.prepare(
    `INSERT INTO push_subs (endpoint,p256dh,auth,user_id,topics,created_at,ua) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, user_id=COALESCE(excluded.user_id, user_id), fails=0`
  ).bind(s.endpoint, s.keys.p256dh, s.keys.auth, me ? me.id : null, topics, Date.now(), (c.req.headers.get('User-Agent') || '').slice(0, 100)).run();
  return c.send({ ok: true });
}
async function pushUnsubscribe(c) {
  const b = await bodyOf(c);
  if (typeof b.endpoint === 'string') await c.env.DB.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(b.endpoint).run();
  return c.send({ ok: true });
}
async function pushTopics(c) {
  const b = await bodyOf(c);
  if (typeof b.endpoint !== 'string') throw new HttpError(400, 'bad');
  if (Array.isArray(b.topics)) {
    const topics = b.topics.filter(t => TOPICS.includes(t)).join(',');
    await c.env.DB.prepare('UPDATE push_subs SET topics=? WHERE endpoint=?').bind(topics, b.endpoint).run();
    return c.send({ ok: true, topics: topics ? topics.split(',') : [] });
  }
  const r = await c.env.DB.prepare('SELECT topics FROM push_subs WHERE endpoint=?').bind(b.endpoint).first();
  return c.send({ ok: true, subscribed: !!r, topics: r ? (r.topics ? r.topics.split(',') : []) : [] });
}
async function pushTest(c) {
  const me = await authUser(c);
  await rate(c, 'pushtest:' + me.id, 5, 3600e3);
  const r = await enqueuePush(c, { title: '🔔 الإشعارات شغّالة!', body: `أهلاً ${me.name}، هتوصلك أخبار ERU وملفات الدرايف الجديدة هنا.`, url: siteUrl(c.env), topic: 'news', audience: 'user:' + me.id, by: me.id });
  return c.send({ ok: true, total: r.total });
}
async function newsList(c) {
  const rows = (await c.env.DB.prepare('SELECT id,kind,title,body,url,created_at FROM announcements ORDER BY id DESC LIMIT 30').all()).results;
  return c.send({ ok: true, items: rows.map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, url: r.url, ts: r.created_at })) });
}

/* ===================== Google Drive watcher ===================== */
/* A service account that has the Drive folder shared with it (Viewer) is polled by the cron.
   New files / folders anywhere under GDRIVE_FOLDER_ID become a news item + a push notification. */

const driveRoots = env => String(env.GDRIVE_FOLDER_ID || '').split(',').map(s => s.trim()).filter(Boolean);
const driveReady = env => !!(driveRoots(env).length && env.GDRIVE_SA_EMAIL && env.GDRIVE_SA_KEY);

async function kvGet(env, k) { const r = await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first(); return r ? r.v : null; }
async function kvSet(env, k, v) { await env.DB.prepare('INSERT INTO kv (k,v,updated_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at').bind(k, String(v), Date.now()).run(); }

async function pemKey(pem) {
  const body = String(pem).replace(/\\n/g, '\n').replace(/-----(BEGIN|END)[A-Z ]*-----/g, '').replace(/\s+/g, '');
  return crypto.subtle.importKey('pkcs8', unb64(body), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}
async function googleToken(env) {
  const cached = safeJson(await kvGet(env, 'g_token'));
  if (cached.token && cached.exp > Date.now() + 60000) return cached.token;
  const t = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64u(enc.encode(JSON.stringify({ iss: env.GDRIVE_SA_EMAIL, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3500 })));
  const sig = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await pemKey(env.GDRIVE_SA_KEY), enc.encode(`${head}.${claims}`)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('drive token: ' + (j.error_description || j.error || r.status));
  await kvSet(env, 'g_token', JSON.stringify({ token: j.access_token, exp: Date.now() + (j.expires_in || 3500) * 1000 }));
  return j.access_token;
}
async function gGet(env, url, ctr) {
  if (ctr.left-- <= 0) throw new Error('budget');
  const token = await googleToken(env);
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('drive ' + r.status);
  return r.json();
}

/* walks up the folder chain; returns the names below the watched root, or null when the file is outside it */
async function drivePath(env, folderId, roots, ctr) {
  const names = []; let cur = folderId;
  for (let hop = 0; hop < 10 && cur; hop++) {
    if (roots.includes(cur)) return { names: names.reverse(), top: names.length ? names[0] : null };
    let f = await env.DB.prepare('SELECT * FROM drive_folders WHERE id=?').bind(cur).first();
    if (!f) {
      const j = await gGet(env, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cur)}?fields=id,name,parents&supportsAllDrives=true`, ctr);
      f = { id: j.id, name: j.name, parent: (j.parents || [])[0] || null };
      await env.DB.prepare('INSERT OR REPLACE INTO drive_folders (id,name,parent) VALUES (?,?,?)').bind(f.id, f.name, f.parent).run();
    }
    names.push(f.name); cur = f.parent;
  }
  return null;
}

async function driveTick(env, ctxObj) {
  if (!driveReady(env)) return { skipped: 'not_configured' };
  const roots = driveRoots(env), ctr = { left: 34 };
  let page = await kvGet(env, 'drive_page');
  if (!page) {                                        // first run: remember "now", announce nothing
    const j = await gGet(env, 'https://www.googleapis.com/drive/v3/changes/startPageToken?supportsAllDrives=true', ctr);
    await kvSet(env, 'drive_page', j.startPageToken); await kvSet(env, 'drive_started', Date.now());
    return { init: true };
  }
  const fresh = []; let seenCount = 0;
  try {
    for (let guard = 0; guard < 6 && page; guard++) {
      const j = await gGet(env, `https://www.googleapis.com/drive/v3/changes?pageToken=${encodeURIComponent(page)}&pageSize=100&includeRemoved=false&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,parents,trashed,webViewLink))`, ctr);
      for (const ch of j.changes || []) {
        const f = ch.file;
        if (ch.removed || !f || f.trashed) continue;
        const known = await env.DB.prepare('SELECT 1 FROM drive_files WHERE file_id=?').bind(f.id).first();
        if (known) { seenCount++; continue; }
        const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
        const p = (f.parents && f.parents[0]) ? await drivePath(env, f.parents[0], roots, ctr) : null;
        const link = f.webViewLink || (isFolder ? `https://drive.google.com/drive/folders/${f.id}` : `https://drive.google.com/file/d/${f.id}/view`);
        await env.DB.prepare('INSERT OR REPLACE INTO drive_files (file_id,name,is_folder,path,link,seen_at) VALUES (?,?,?,?,?,?)').bind(f.id, f.name, isFolder ? 1 : 0, p ? p.names.join(' › ') : null, link, Date.now()).run();
        if (p) fresh.push({ id: f.id, name: f.name, isFolder, path: p.names, top: p.top, link });
      }
      page = j.nextPageToken || j.newStartPageToken || page;
      await kvSet(env, 'drive_page', page);            // only moved forward after a whole page was handled
      if (!j.nextPageToken) break;
    }
  } catch (e) {
    console.error('driveTick', String(e && e.message || e));
    if (String(e && e.message) !== 'budget') { await kvSet(env, 'drive_error', `${Date.now()}|${String(e.message || e).slice(0, 120)}`); }
  }
  await kvSet(env, 'drive_last', Date.now());
  const made = await announceDriveBatch(ctxObj, env, fresh);
  return { found: fresh.length, announced: made, known: seenCount };
}

async function announceDriveBatch(ctxObj, env, fresh) {
  if (!fresh.length) return 0;
  const groups = new Map();
  for (const f of fresh) { const k = f.top || 'الدرايف'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  let made = 0;
  const c = ctxObj || { env, ctx: { waitUntil() {} } };
  c.env = env;
  for (const [top, items] of [...groups].slice(0, 6)) {
    const files = items.filter(i => !i.isFolder), shown = files.length ? files : items;
    let title, body, url = shown[0].link;
    if (shown.length === 1) {
      const f = shown[0];
      title = f.isFolder ? '📂 فولدر جديد على الدرايف' : '📄 ملف جديد على الدرايف';
      body = `${f.name}${f.path.length ? ' — ' + f.path.join(' › ') : ''}`;
    } else {
      title = `📁 ${shown.length} ملفات جديدة على الدرايف`;
      body = shown.slice(0, 3).map(i => i.name).join('، ') + (shown.length > 3 ? ` و${shown.length - 3} كمان` : '') + (top !== 'الدرايف' ? ` — ${top}` : '');
    }
    await announce(c, { kind: 'drive', title, body, url });
    made++;
  }
  return made;
}

/* ===================== admin ===================== */

function adminRow(c, m, extra) {
  const named = m.user_id && m.un != null;
  return {
    id: m.id, parent: m.parent_id, tag: m.tag, body: m.body,
    nick: named ? m.un : m.nick, username: named ? m.uu : null, avatar: named ? avatarUrl(c, { id: m.user_id, avatar_ver: m.uv, avatar_ext: m.ue }) : null, emoji: m.avatar, hue: m.hue,
    anon: !!m.anon, userId: m.user_id || null, email: named ? m.ue_mail : null, uniId: named ? m.uni : null,
    admin: !!m.is_admin, visibility: m.visibility, status: m.status, flagged: !!m.flagged, pinned: !!m.pinned,
    progress: m.progress || null, replies: m.reply_count, reports: m.report_count, reactions: safeJson(m.react_json), ts: m.created_at, ...extra
  };
}
const ADM_SQL = `SELECT m.*, u.name AS un, u.username AS uu, u.role AS ur, u.avatar_ver AS uv, u.avatar_ext AS ue, u.email AS ue_mail, u.uni_id AS uni FROM messages m LEFT JOIN users u ON u.id=m.user_id`;

async function adminList(c) {
  await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const views = {
    pending: [`${ADM_SQL} WHERE m.status='pending' AND m.visibility='public' ORDER BY m.created_at DESC LIMIT 60`, []],
    private: [`${ADM_SQL} WHERE m.visibility='private' AND m.is_admin=0 ORDER BY m.created_at DESC LIMIT 60`, []],
    reported: [`${ADM_SQL} WHERE m.report_count>0 ORDER BY m.report_count DESC, m.created_at DESC LIMIT 60`, []],
    hidden: [`${ADM_SQL} WHERE m.status='hidden' ORDER BY m.created_at DESC LIMIT 60`, []],
    published: [`${ADM_SQL} WHERE m.parent_id IS NULL AND m.status='approved' AND m.visibility='public' AND m.id<? ORDER BY m.id DESC LIMIT 30`, [toInt(b.before) || 2147483647]]
  };
  const v = views[b.view] || views.pending;
  const rows = (await DB.prepare(v[0]).bind(...v[1]).all()).results;
  let reasons = {}, thread = {};
  if (b.view === 'reported' && rows.length) {
    const ph = rows.map(() => '?').join(',');
    const rr = (await DB.prepare(`SELECT message_id, reason, COUNT(*) AS n FROM reports WHERE message_id IN (${ph}) GROUP BY message_id, reason`).bind(...rows.map(r => r.id)).all()).results;
    for (const x of rr) (reasons[x.message_id] = reasons[x.message_id] || []).push(`${REASON_LABEL[x.reason] || x.reason} ×${x.n}`);
  }
  if (b.view === 'private' && rows.length) {
    const ph = rows.map(() => '?').join(',');
    const ar = (await DB.prepare(`SELECT m.*, u.name AS un FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.parent_id IN (${ph}) AND m.is_admin=1 ORDER BY m.id ASC`).bind(...rows.map(r => r.id)).all()).results;
    for (const x of ar) (thread[x.parent_id] = thread[x.parent_id] || []).push({ id: x.id, body: x.body, ts: x.created_at, by: x.un || 'الإدارة' });
  }
  return c.send({ items: rows.map(r => adminRow(c, r, { why: reasons[r.id] || [], mine: thread[r.id] || [] })) });
}
async function adminThread(c) {
  await requireAdmin(c);
  const b = await bodyOf(c);
  const rows = (await c.env.DB.prepare(`${ADM_SQL} WHERE m.parent_id=? ORDER BY m.id ASC LIMIT 150`).bind(toInt(b.id)).all()).results;
  return c.send({ items: rows.map(r => adminRow(c, r, { why: [], mine: [] })) });
}
async function adminSummary(c) {
  await requireAdmin(c);
  const r = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM messages WHERE status='pending' AND visibility='public') AS pending,
            (SELECT COUNT(*) FROM messages WHERE visibility='private' AND status='pending') AS priv,
            (SELECT COUNT(*) FROM messages WHERE report_count>0) AS reported,
            (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM push_subs) AS subs`).first();
  return c.send(r);
}
async function adminAct(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const m = await DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.id)).first();
  if (!m) throw new HttpError(404, 'notfound');
  switch (b.action) {
    case 'approve':
      if (m.visibility === 'private') await DB.prepare(`UPDATE messages SET status='approved' WHERE id=?`).bind(m.id).run();
      else {
        await setStatus(c, m, 'approved');
        if (!m.parent_id && m.user_id) await notifyUser(c, m.user_id, '✅ رسالتك اتنشرت', m.body.slice(0, 80), siteUrl(c.env) + '#vw', 'replies');
      }
      break;
    case 'hide': await setStatus(c, m, 'hidden'); break;
    case 'dismiss':
      await DB.batch([DB.prepare('DELETE FROM reports WHERE message_id=?').bind(m.id), DB.prepare('UPDATE messages SET report_count=0 WHERE id=?').bind(m.id)]);
      if (m.status === 'hidden') await setStatus(c, m, 'approved');
      break;
    case 'publish':
      if (m.parent_id) throw new HttpError(400, 'bad');
      await DB.prepare(`UPDATE messages SET visibility='public', status='approved', pub_at=? WHERE id=?`).bind(Date.now(), m.id).run();
      break;
    case 'pin': case 'unpin':
      if (m.parent_id) throw new HttpError(400, 'bad');
      await DB.prepare('UPDATE messages SET pinned=? WHERE id=?').bind(b.action === 'pin' ? 1 : 0, m.id).run();
      break;
    case 'progress': {
      const v = b.value == null || b.value === '' ? null : String(b.value);
      if (v !== null && !PROGRESS.includes(v)) throw new HttpError(400, 'bad');
      await DB.prepare('UPDATE messages SET progress=? WHERE id=?').bind(v, m.id).run();
      if (v && m.user_id) await notifyUser(c, m.user_id, v === 'done' ? '🎉 اقتراحك اتنفّذ!' : v === 'studying' ? '👀 اقتراحك بيتدرس' : '📝 تحديث على رسالتك', m.body.slice(0, 80), siteUrl(c.env) + '#vw', 'replies');
      break;
    }
    case 'delete': await deleteMessage(c, m); break;
    case 'ban': {
      if (!m.user_id) throw new HttpError(400, 'bad');
      const t = await DB.prepare('SELECT role FROM users WHERE id=?').bind(m.user_id).first();
      if (t && isAdminRole(t.role)) throw new HttpError(403, 'forbidden');
      await DB.batch([DB.prepare('UPDATE users SET banned=1 WHERE id=?').bind(m.user_id), DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(m.user_id)]);
      if (m.status !== 'hidden') await setStatus(c, m, 'hidden');
      break;
    }
    default: throw new HttpError(400, 'bad');
  }
  await audit(c, me, 'msg.' + b.action, m.id);
  return c.send({ ok: true });
}
async function adminReply(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const body = clean(b.body);
  if (body.length < 1 || body.length > LIM.body) throw new HttpError(400, 'short');
  const par = await DB.prepare('SELECT * FROM messages WHERE id=?').bind(toInt(b.parent)).first();
  if (!par || par.parent_id !== null) throw new HttpError(404, 'notfound');
  let quoteId = null; const qid = toInt(b.quote);
  if (qid) { const qm = await DB.prepare('SELECT id FROM messages WHERE id=? AND parent_id=?').bind(qid, par.id).first(); if (qm) quoteId = qm.id; }
  const live = par.status === 'approved' && par.visibility === 'public', t = Date.now();
  const ins = await DB.prepare(
    `INSERT INTO messages (parent_id,quote_id,tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,?,?,1,?,'approved',?,?,?,0)`
  ).bind(par.id, quoteId, par.tag, body, me.name, '🛡️', 45, 'u' + me.id, 'admin', par.visibility, t, t, me.id).run();
  if (live) await DB.prepare('UPDATE messages SET reply_count=reply_count+1, score=score+2 WHERE id=?').bind(par.id).run();
  if (par.user_id) await notifyUser(c, par.user_id, `🛡️ رد من ${me.name}`, body.slice(0, 90), siteUrl(c.env) + '#vw', 'replies');
  await audit(c, me, 'msg.reply', par.id);
  return c.send({ ok: true, id: ins.meta.last_row_id });
}
async function adminPost(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  const body = clean(b.body);
  if (body.length < 2 || body.length > LIM.body) throw new HttpError(400, 'short');
  const tag = TAGS.includes(b.tag) ? b.tag : 'opinion', t = Date.now();
  const ins = await c.env.DB.prepare(
    `INSERT INTO messages (tag,body,nick,avatar,hue,device_hash,ip_hash,is_admin,visibility,status,pinned,created_at,pub_at,user_id,anon)
     VALUES (?,?,?,?,?,?,?,1,'public','approved',?,?,?,?,0)`
  ).bind(tag, body, me.name, '🛡️', 45, 'u' + me.id, 'admin', b.pin ? 1 : 0, t, t, me.id).run();
  await audit(c, me, 'msg.post', ins.meta.last_row_id);
  return c.send({ ok: true, id: ins.meta.last_row_id });
}

/* ---------- people ---------- */
function userRow(u, extra) {
  return { id: u.id, name: u.name, username: u.username, email: u.email, uniId: u.uni_id || '', role: u.role, banned: !!u.banned, verified: !!u.email_verified,
    created: u.created_at, lastLogin: u.last_login || null, avatar: null, ...extra };
}
async function adminUsers(c) {
  await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const q = oneLine(b.q || '').slice(0, 60).toLowerCase();
  let rows;
  if (q) {
    const like = `%${q.replace(/[%_]/g, '')}%`;
    rows = (await DB.prepare(`SELECT * FROM users WHERE lower(name) LIKE ? OR email LIKE ? OR username LIKE ? OR lower(uni_id) LIKE ? ORDER BY id DESC LIMIT 40`).bind(like, like, like, like).all()).results;
  } else rows = (await DB.prepare('SELECT * FROM users ORDER BY id DESC LIMIT 40').all()).results;
  const dup = {};
  const ids = [...new Set(rows.map(r => r.uni_id).filter(Boolean))];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    for (const r of (await DB.prepare(`SELECT uni_id, COUNT(*) AS n FROM users WHERE uni_id IN (${ph}) GROUP BY uni_id`).bind(...ids).all()).results) dup[r.uni_id] = r.n;
  }
  return c.send({ items: rows.map(u => userRow(u, { avatar: avatarUrl(c, u), dupUni: (dup[u.uni_id] || 0) > 1 })) });
}
async function adminUserAct(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c), DB = c.env.DB;
  const u = await DB.prepare('SELECT * FROM users WHERE id=?').bind(toInt(b.id)).first();
  if (!u) throw new HttpError(404, 'notfound');
  if (u.id === me.id && b.action !== 'noop') throw new HttpError(400, 'self');
  if (u.role === 'owner') throw new HttpError(403, 'forbidden');
  const ownerOnly = me.role === 'owner';
  switch (b.action) {
    case 'ban': {
      if (isAdminRole(u.role) && !ownerOnly) throw new HttpError(403, 'forbidden');
      const identityStatements=await identityBanSetStatements(c,u,me);
      await DB.batch([DB.prepare('UPDATE users SET banned=1 WHERE id=?').bind(u.id),DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),...identityStatements]);
      break;
    }
    case 'unban': {
      const identityStatements=await identityBanClearStatements(c,u);
      await DB.batch([DB.prepare('UPDATE users SET banned=0 WHERE id=?').bind(u.id),...identityStatements]);
      break;
    }
    case 'promote': if (!ownerOnly) throw new HttpError(403, 'owner_only'); await DB.prepare(`UPDATE users SET role='admin' WHERE id=?`).bind(u.id).run(); break;
    case 'demote': if (!ownerOnly) throw new HttpError(403, 'owner_only'); await DB.prepare(`UPDATE users SET role='user' WHERE id=?`).bind(u.id).run(); break;
    default: throw new HttpError(400, 'bad');
  }
  await audit(c, me, 'user.' + b.action, u.id);
  return c.send({ ok: true });
}
async function adminAdmins(c) {
  await requireAdmin(c);
  const rows = (await c.env.DB.prepare(`SELECT * FROM users WHERE role IN ('admin','owner') ORDER BY role DESC, id`).all()).results;
  const inv = (await c.env.DB.prepare('SELECT email, created_at FROM admin_invites ORDER BY created_at DESC').all()).results;
  return c.send({ items: rows.map(u => userRow(u, { avatar: avatarUrl(c, u) })), invites: inv.map(i => ({ email: i.email, ts: i.created_at })) });
}
/* owner adds an admin by e-mail / username / university id (or invites an e-mail that has not registered yet) */
async function adminAddAdmin(c) {
  const me = await requireAdmin(c);
  if (me.role !== 'owner') throw new HttpError(403, 'owner_only');
  const b = await bodyOf(c), DB = c.env.DB;
  const id = oneLine(b.ident).toLowerCase();
  if (!id) throw new HttpError(400, 'bad');
  let u = id.includes('@') ? await byEmail(c, id) : await DB.prepare('SELECT * FROM users WHERE username=? OR lower(uni_id)=? LIMIT 1').bind(id, id).first();
  if (u) { if (u.banned) throw new HttpError(400, 'banned'); await DB.prepare(`UPDATE users SET role=CASE WHEN role='owner' THEN role ELSE 'admin' END WHERE id=?`).bind(u.id).run(); await audit(c, me, 'admin.add', u.id); return c.send({ ok: true, user: u.name }); }
  if (!isEmail(id)) throw new HttpError(404, 'notfound');
  await DB.prepare('INSERT OR REPLACE INTO admin_invites (email,invited_by,created_at) VALUES (?,?,?)').bind(id, me.id, Date.now()).run();
  await audit(c, me, 'admin.invite', id);
  return c.send({ ok: true, invited: id });
}
async function adminRemoveInvite(c) {
  const me = await requireAdmin(c);
  if (me.role !== 'owner') throw new HttpError(403, 'owner_only');
  const b = await bodyOf(c);
  await c.env.DB.prepare('DELETE FROM admin_invites WHERE email=?').bind(oneLine(b.email).toLowerCase()).run();
  return c.send({ ok: true });
}

/* ---------- notifications ---------- */
async function adminPushSend(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  const title = oneLine(b.title).slice(0, 90), body = oneLine(b.body).slice(0, 300);
  if (title.length < 2 || body.length < 2) throw new HttpError(400, 'short');
  const url = typeof b.url === 'string' && /^https?:\/\//.test(b.url) ? b.url.slice(0, 400) : null;
  await rate(c, 'pushsend:' + me.id, 20, 3600e3);
  const r = await announce(c, { kind: 'news', title, body, url, by: me.id, push: true });
  await audit(c, me, 'push.send', r.id, { title });
  return c.send({ ok: true, announcement: r.id, job: r.job, pushEnabled: pushReady(c.env) });
}
async function adminPushJobs(c) {
  await requireAdmin(c);
  const jobs = (await c.env.DB.prepare('SELECT id,title,body,topic,audience,total,sent,failed,status,created_at FROM push_jobs ORDER BY id DESC LIMIT 20').all()).results;
  const subs = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
  const ann = (await c.env.DB.prepare('SELECT id,kind,title,body,url,created_at FROM announcements ORDER BY id DESC LIMIT 20').all()).results;
  return c.send({ ok: true, subs: subs.n, jobs: jobs.map(j => ({ ...j, ts: j.created_at })), announcements: ann.map(a => ({ ...a, ts: a.created_at })) });
}
async function adminAnnounceDelete(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  await c.env.DB.prepare('DELETE FROM announcements WHERE id=?').bind(toInt(b.id)).run();
  await audit(c, me, 'announce.delete', b.id);
  return c.send({ ok: true });
}

/* ---------- drive + health ---------- */
async function adminDriveStatus(c) {
  await requireAdmin(c);
  const e = c.env, DB = e.DB;
  const [last, started, err] = await Promise.all([kvGet(e, 'drive_last'), kvGet(e, 'drive_started'), kvGet(e, 'drive_error')]);
  const files = await DB.prepare('SELECT COUNT(*) AS n FROM drive_files WHERE path IS NOT NULL').first();
  const recent = (await DB.prepare('SELECT name,is_folder,path,link,seen_at FROM drive_files WHERE path IS NOT NULL ORDER BY seen_at DESC LIMIT 10').all()).results;
  return c.send({ ok: true, configured: driveReady(e), roots: driveRoots(e).length, last: last ? +last : null, started: started ? +started : null, error: err || null, files: files.n,
    recent: recent.map(r => ({ name: r.name, folder: !!r.is_folder, path: r.path, link: r.link, ts: r.seen_at })) });
}
async function adminDriveCheck(c) {
  const me = await requireAdmin(c);
  await rate(c, 'drivecheck', 12, 600e3);
  const r = await driveTick(c.env, c);
  await audit(c, me, 'drive.check', null, r);
  return c.send({ ok: true, result: r });
}
async function adminStatus(c) {
  await requireAdmin(c);
  const e = c.env;
  return c.send({
    ok: true,
    checks: [
      { key: 'db', label: 'قاعدة البيانات', ok: true },
      { key: 'mail', label: 'إرسال الإيميل (رموز التحقق)', ok: ['gas', 'brevo', 'resend'].includes((e.MAIL_PROVIDER || '').toLowerCase()), hint: 'MAIL_PROVIDER + إعدادات المزوّد' },
      { key: 'google', label: 'الدخول بجوجل', ok: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), hint: 'GOOGLE_CLIENT_ID / SECRET' },
      { key: 'github', label: 'الدخول بجيت هب', ok: !!(e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET), hint: 'GITHUB_CLIENT_ID / SECRET' },
      { key: 'captcha', label: 'كابتشا Turnstile', ok: !!(e.TURNSTILE_SECRET && e.TURNSTILE_SITEKEY), hint: 'TURNSTILE_SECRET + TURNSTILE_SITEKEY' },
      { key: 'vapid', label: 'مفاتيح الإشعارات (VAPID)', ok: pushReady(e), hint: 'VAPID_PUBLIC / VAPID_PRIVATE' },
      { key: 'queue', label: 'طابور الإشعارات (Queue)', ok: !!e.PUSH_QUEUE, hint: 'Binding باسم PUSH_QUEUE (من غيره الإرسال أبطأ)' },
      { key: 'drive', label: 'مراقبة الدرايف', ok: driveReady(e), hint: 'GDRIVE_SA_EMAIL / GDRIVE_SA_KEY / GDRIVE_FOLDER_ID' },
      { key: 'owner', label: 'حساب المالك', ok: ownerEmails(e).length > 0, hint: 'OWNER_EMAIL' },
      { key: 'telegram', label: 'تنبيهات تليجرام', ok: !!(e.BOT_TOKEN && e.CHAT_ID), hint: 'BOT_TOKEN / CHAT_ID (اختياري)' }
    ],
    iterations: pwIterations(e)
  });
}


/* ===================== final exam countdown ===================== */
const DEFAULT_EXAMS = [
  { id: 'ph101', code: 'PH101', name: 'Physics', date: '2026-12-29', time: '', completed: false },
  { id: 'mth102', code: 'MTH102', name: 'Linear Algebra', date: '2027-01-02', time: '', completed: false },
  { id: 'mth101', code: 'MTH101', name: 'Mathematics-1', date: '2027-01-05', time: '', completed: false },
  { id: 'is101', code: 'IS101', name: 'Information Systems', date: '2027-01-09', time: '', completed: false },
  { id: 'hm001', code: 'HM001', name: 'English Language 1', date: '2027-01-12', time: '', completed: false },
  { id: 'cs101', code: 'CS101', name: 'Computer Science', date: '2027-01-16', time: '', completed: false }
];
const EXAM_IDS = new Set(DEFAULT_EXAMS.map(x => x.id));
async function readExamSettings(c) {
  const row = await c.env.DB.prepare('SELECT data, updated_at FROM exam_settings WHERE id=1').first();
  let stored = [];
  if (row && row.data) { try { stored = JSON.parse(row.data); } catch (_) { stored = []; } }
  const byId = new Map(Array.isArray(stored) ? stored.map(x => [x.id, x]) : []);
  const exams = DEFAULT_EXAMS.map(base => {
    const x = byId.get(base.id) || {};
    return { ...base, date: x.date || base.date, time: x.time || '', completed: x.completed === true };
  });
  return { exams, updatedAt: row ? row.updated_at : null };
}
async function examsGet(c) {
  const result = await readExamSettings(c);
  return c.send({ ok: true, ...result });
}
async function adminExamsSave(c) {
  const me = await requireAdmin(c);
  const b = await bodyOf(c);
  if (!Array.isArray(b.exams) || b.exams.length !== DEFAULT_EXAMS.length) throw new HttpError(400, 'exam_data');
  const incoming = new Map();
  for (const x of b.exams) {
    if (!x || !EXAM_IDS.has(x.id) || incoming.has(x.id)) throw new HttpError(400, 'exam_data');
    const date = String(x.date || '');
    const time = String(x.time || '');
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z')) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw new HttpError(400, 'exam_date');
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'exam_time');
    if (typeof x.completed !== 'boolean') throw new HttpError(400, 'exam_status');
    incoming.set(x.id, { id: x.id, date, time, completed: x.completed });
  }
  if (incoming.size !== DEFAULT_EXAMS.length) throw new HttpError(400, 'exam_data');
  const exams = DEFAULT_EXAMS.map(base => ({ ...base, ...incoming.get(base.id) }));
  const updatedAt = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO exam_settings (id,data,updated_at,updated_by) VALUES (1,?,?,?)
     ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by`
  ).bind(JSON.stringify(exams), updatedAt, me.id).run();
  await audit(c, me, 'exams.update', null, { count: exams.length });
  return c.send({ ok: true, exams, updatedAt });
}


/* ===================== private messaging + privacy ===================== */
const DM_TTL = 86400000;
const DM_REACTIONS = new Set(['👍','❤️','😂','😮','😢','🙏']);

async function appealRequest(c) {
  const b=await bodyOf(c),email=oneLine(b.email).toLowerCase();
  if(!isEmail(email)) throw new HttpError(400,'email');
  const appealSalt=c.env.HASH_SALT||c.env.OTP_SECRET;
  if(!appealSalt) throw new HttpError(503,'server');
  const key=await hmacHex(appealSalt,email);
  await rate(c,'appeal-ip:'+clientIp(c),5,3600000,'slow');
  await rate(c,'appeal-email:'+key,3,3600000,'slow');
  const u=await byEmail(c,email);
  if(u&&u.banned) {
    try { await sendOtp(c,email,'appeal',u.name); }
    catch(e) { console.error('appeal otp',String(e&&e.code||'error')); }
  }
  return c.send({ok:true});
}
async function appealSubmit(c) {
  const b=await bodyOf(c),email=oneLine(b.email).toLowerCase(),reason=clean(b.reason||'');
  if(!isEmail(email)||!/^[0-9]{6}$/.test(String(b.code||''))||reason.length<20||reason.length>1000)
    throw new HttpError(400,'appeal_data');
  await rate(c,'appeal-submit-ip:'+clientIp(c),5,3600000,'slow');
  await checkOtp(c,email,'appeal',b.code);
  const u=await byEmail(c,email);
  if(!u||!u.banned) return c.send({ok:true});
  const t=Date.now();
  const pending=await c.env.DB.prepare("SELECT id FROM ban_appeals WHERE user_id=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(u.id).first();
  if(pending) {
    await c.env.DB.prepare("UPDATE ban_appeals SET reason=?,email=?,updated_at=? WHERE id=? AND status='pending'").bind(reason,email,t,pending.id).run();
  } else {
    try {
      await c.env.DB.prepare("INSERT INTO ban_appeals (user_id,email,reason,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)").bind(u.id,email,reason,t,t).run();
    } catch(e) {
      const raced=await c.env.DB.prepare("SELECT id FROM ban_appeals WHERE user_id=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(u.id).first();
      if(!raced) throw e;
      await c.env.DB.prepare("UPDATE ban_appeals SET reason=?,email=?,updated_at=? WHERE id=? AND status='pending'").bind(reason,email,t,raced.id).run();
    }
  }
  return c.send({ok:true});
}
async function adminAppeals(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||50,100)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,user_id,email,reason,status,admin_note,created_at,updated_at,reviewed_by,reviewed_at FROM ban_appeals WHERE (?=0 OR id<?) ORDER BY id DESC LIMIT ?").bind(before,before,limit).all();
  return c.send({ok:true,appeals:r.results||[]});
}
async function adminAppealReview(c) {
  const me=await requireAdmin(c),b=await bodyOf(c),id=toInt(b.appealId),status=String(b.status||''),note=clean(b.adminNote||'');
  if(!id||!['approved','rejected'].includes(status)||note.length>500) throw new HttpError(400,'appeal_review');
  const row=await c.env.DB.prepare("SELECT id,user_id,status FROM ban_appeals WHERE id=?").bind(id).first();
  if(!row) throw new HttpError(404,'appeal_not_found');
  if(row.status!=='pending') throw new HttpError(409,'appeal_reviewed');
  const t=Date.now();
  const statements=[c.env.DB.prepare("UPDATE ban_appeals SET status=?,admin_note=?,updated_at=?,reviewed_by=?,reviewed_at=? WHERE id=? AND status='pending'").bind(status,note,t,me.id,t,id)];
  if(status==='approved'&&row.user_id) {
    const appealedUser=await c.env.DB.prepare('SELECT email,uni_id FROM users WHERE id=?').bind(row.user_id).first();
    if(appealedUser) statements.push(c.env.DB.prepare("UPDATE users SET banned=0 WHERE id=?").bind(row.user_id),...await identityBanClearStatements(c,appealedUser));
  }
  const results=await c.env.DB.batch(statements);
  if(!results[0]||!results[0].meta||results[0].meta.changes!==1) throw new HttpError(409,'appeal_reviewed');
  await audit(c,me,'ban.appeal.'+status,String(id),{userId:row.user_id});
  return c.send({ok:true,status});
}
async function notificationsList(c) {
  const me=await authUser(c),b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||40,60)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,kind,title,body,url,created_at,read_at FROM notifications WHERE user_id=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT ?")
    .bind(me.id,before,before,limit).all();
  return c.send({ok:true,items:(r.results||[]).map(x=>({id:x.id,kind:x.kind,title:x.title,body:x.body,url:x.url,createdAt:x.created_at,readAt:x.read_at}))});
}
async function notificationsRead(c) {
  const me=await authUser(c),b=await bodyOf(c),t=Date.now();
  if(b.all===true) {
    const r=await c.env.DB.prepare("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL").bind(t,me.id).run();
    return c.send({ok:true,updated:Number(r.meta&&r.meta.changes)||0});
  }
  const id=toInt(b.id);
  if(!id) throw new HttpError(400,'notification');
  const r=await c.env.DB.prepare("UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL").bind(t,id,me.id).run();
  return c.send({ok:true,updated:Number(r.meta&&r.meta.changes)||0});
}
async function dmPrivacyGet(c) {
  const me=await authUser(c);
  const row=await c.env.DB.prepare("SELECT show_uni_id,profile_visibility,dm_policy FROM user_privacy_settings WHERE user_id=?").bind(me.id).first();
  return c.send({ok:true,privacy:{showUniId:!!(row&&row.show_uni_id),profileVisibility:row?row.profile_visibility:'public',dmPolicy:row?row.dm_policy:'requests'}});
}
async function dmNotificationPrefsGet(c) {
  const me=await authUser(c);
  const row=await c.env.DB.prepare("SELECT dm_enabled FROM notification_preferences WHERE user_id=?").bind(me.id).first();
  return c.send({ok:true,preferences:{dmEnabled:row?!!row.dm_enabled:true}});
}
async function dmNotificationPrefsSet(c) {
  const me=await authUser(c),b=await bodyOf(c);
  if(typeof b.dmEnabled!=='boolean') throw new HttpError(400,'preferences');
  const t=Date.now();
  await c.env.DB.prepare("INSERT INTO notification_preferences (user_id,dm_enabled,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET dm_enabled=excluded.dm_enabled,updated_at=excluded.updated_at")
    .bind(me.id,b.dmEnabled?1:0,t).run();
  return c.send({ok:true,preferences:{dmEnabled:b.dmEnabled}});
}
async function dmPrivacy(c) {
  const b=await bodyOf(c);
  if(b.profileVisibility===undefined&&b.dmPolicy===undefined&&b.showUniId===undefined) return dmPrivacyGet(c);
  return dmPrivacySave(c);
}
async function dmPrivacySave(c) {
  const me=await authUser(c),b=await bodyOf(c),t=Date.now();
  const current=await c.env.DB.prepare("SELECT show_uni_id,profile_visibility,dm_policy FROM user_privacy_settings WHERE user_id=?").bind(me.id).first();
  const pv=b.profileVisibility===undefined?(current?.profile_visibility||'public'):String(b.profileVisibility);
  const dp=b.dmPolicy===undefined?(current?.dm_policy||'requests'):String(b.dmPolicy);
  if(!['public','private'].includes(pv)||!['everyone','requests','closed'].includes(dp)) throw new HttpError(400,'privacy_value');
  const show=b.showUniId===undefined?(current?Number(current.show_uni_id)||0:0):(b.showUniId===true||b.showUniId===1?1:0);
  await c.env.DB.prepare("INSERT INTO user_privacy_settings (user_id,show_uni_id,profile_visibility,dm_policy,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET show_uni_id=excluded.show_uni_id,profile_visibility=excluded.profile_visibility,dm_policy=excluded.dm_policy,updated_at=excluded.updated_at").bind(me.id,show,pv,dp,t).run();
  return c.send({ok:true,privacy:{showUniId:!!show,profileVisibility:pv,dmPolicy:dp}});
}
async function dmBlocked(db,a,b) {
  return !!(await db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?) LIMIT 1").bind(a,b,b,a).first());
}
async function dmOtherUser(db,cid,uid) {
  const row=await db.prepare("SELECT user_id FROM dm_members WHERE conversation_id=? AND user_id<>? LIMIT 1").bind(cid,uid).first();
  if(!row) throw new HttpError(404,'conversation_unavailable');
  return row.user_id;
}
async function dmNotify(c,uid,kind,title,url,payload) {
  try {
    const pref=await c.env.DB.prepare("SELECT dm_enabled FROM notification_preferences WHERE user_id=?").bind(uid).first();
    if(pref&&pref.dm_enabled===0) return;
    await c.env.DB.prepare("INSERT OR IGNORE INTO notifications (user_id,kind,title,body,url,payload_json,created_at) VALUES (?,?,?,'',?,?,?)")
      .bind(uid,kind,title,url,JSON.stringify(payload||{}),Date.now()).run();
    await notifyUser(c,uid,title,'لديك إشعار جديد في الرسائل الخاصة',url,'dm');
  } catch(e) { console.error('dm notification',String(e&&e.message||e)); }
}
async function dmRequest(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,t=Date.now();
  await rate(c,'dm-request:'+me.id,8,3600000);
  const username=String(b.username||'').trim().toLowerCase(),body=clean(b.body||'');
  if(!/^[a-z0-9_.]{3,20}$/.test(username)||username===me.username) throw new HttpError(400,'recipient');
  if(!body||body.length>1000) throw new HttpError(400,'message');
  const recipient=await db.prepare("SELECT id,username FROM users WHERE username=? COLLATE NOCASE AND banned=0").bind(username).first();
  if(!recipient) throw new HttpError(404,'recipient_not_found');
  if(await dmBlocked(db,me.id,recipient.id)) throw new HttpError(403,'dm_unavailable');
  const p=await db.prepare("SELECT dm_policy FROM user_privacy_settings WHERE user_id=?").bind(recipient.id).first();
  const policy=p?p.dm_policy:'requests';
  if(policy==='closed') throw new HttpError(403,'dm_closed');
  const low=Math.min(me.id,recipient.id),high=Math.max(me.id,recipient.id);
  const old=await db.prepare("SELECT id,status FROM dm_conversations WHERE user_low_id=? AND user_high_id=? AND status IN ('request','accepted') LIMIT 1").bind(low,high).first();
  if(old) {
    if(old.status==='accepted') return c.send({ok:true,conversationId:old.id,status:'accepted',existing:true});
    const own=await db.prepare("SELECT state FROM dm_members WHERE conversation_id=? AND user_id=?").bind(old.id,me.id).first();
    throw new HttpError(409,own&&own.state==='pending'?'incoming_request_exists':'request_pending',{conversationId:old.id});
  }
  const accepted=policy==='everyone';
  let ins;
  try {
    ins=await db.prepare("INSERT INTO dm_conversations (user_low_id,user_high_id,status,created_at,updated_at,accepted_at,last_message_at) VALUES (?,?,?,?,?,?,?)")
      .bind(low,high,accepted?'accepted':'request',t,t,accepted?t:null,t).run();
  } catch(e) {
    const raced=await db.prepare("SELECT id,status FROM dm_conversations WHERE user_low_id=? AND user_high_id=? AND status IN ('request','accepted') LIMIT 1").bind(low,high).first();
    if(raced&&raced.status==='accepted') return c.send({ok:true,conversationId:raced.id,status:'accepted',existing:true});
    if(raced) throw new HttpError(409,'request_pending',{conversationId:raced.id});
    throw e;
  }
  const cid=Number(ins.meta&&ins.meta.last_row_id);
  if(!cid) throw new HttpError(500,'dm_create');
  try {
    await db.batch([
      db.prepare("INSERT INTO dm_members (conversation_id,user_id,state,joined_at) VALUES (?,?,?,?),(?,?,?,?)")
        .bind(cid,me.id,'accepted',t,cid,recipient.id,accepted?'accepted':'pending',t),
      db.prepare("INSERT INTO dm_messages (conversation_id,sender_id,body,created_at,expires_at) VALUES (?,?,?,?,?)")
        .bind(cid,me.id,body,t,accepted?t+DM_TTL:null)
    ]);
  } catch(e) {
    await db.prepare("DELETE FROM dm_conversations WHERE id=?").bind(cid).run();
    throw e;
  }
  await dmNotify(c,recipient.id,'dm_request','طلب مراسلة جديد','chat.html?c='+cid,{conversationId:cid});
  return c.send({ok:true,conversationId:cid,status:accepted?'accepted':'request'});
}
async function dmRespond(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,t=Date.now();
  const id=toInt(b.conversationId),action=String(b.action||'');
  if(!id||!['accept','reject'].includes(action)) throw new HttpError(400,'request');
  const row=await db.prepare("SELECT dc.status,dm.state FROM dm_conversations dc JOIN dm_members dm ON dm.conversation_id=dc.id AND dm.user_id=? WHERE dc.id=?")
    .bind(me.id,id).first();
  if(!row||row.status!=='request'||row.state!=='pending') throw new HttpError(404,'request_not_found');
  const other=await dmOtherUser(db,id,me.id);
  if(action==='accept') {
    await db.batch([
      db.prepare("UPDATE dm_conversations SET status='accepted',accepted_at=?,updated_at=? WHERE id=? AND status='request' AND EXISTS (SELECT 1 FROM dm_members WHERE conversation_id=? AND user_id=? AND state='pending')").bind(t,t,id,id,me.id),
      db.prepare("UPDATE dm_members SET state='accepted' WHERE conversation_id=? AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='accepted')").bind(id,id),
      db.prepare("UPDATE dm_messages SET expires_at=? WHERE conversation_id=? AND expires_at IS NULL AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='accepted')").bind(t+DM_TTL,id,id)
    ]);
  } else {
    await db.batch([
      db.prepare("UPDATE dm_conversations SET status='rejected',rejected_at=?,updated_at=? WHERE id=? AND status='request'").bind(t,t,id),
      db.prepare("UPDATE dm_members SET state='rejected' WHERE conversation_id=? AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='rejected')").bind(id,id),
      // A request that is never accepted has no 24-hour expiry; remove its opening message on rejection.
      db.prepare("DELETE FROM dm_messages WHERE conversation_id=? AND expires_at IS NULL AND EXISTS (SELECT 1 FROM dm_conversations WHERE id=? AND status='rejected')").bind(id,id)
    ]);
  }
  const after=await db.prepare("SELECT status FROM dm_conversations WHERE id=?").bind(id).first();
  const expected=action==='accept'?'accepted':'rejected';
  if(!after||after.status!==expected) throw new HttpError(409,'request_changed');
  await dmNotify(c,other,action==='accept'?'dm_accepted':'dm_rejected',action==='accept'?'تم قبول طلب المراسلة':'لم يتم قبول طلب المراسلة','chat.html?c='+id,{conversationId:id});
  return c.send({ok:true,status:expected,expiresAt:action==='accept'?t+DM_TTL:null});
}
async function dmConversations(c) {
  const me=await authUser(c),t=Date.now();
  const rows=await c.env.DB.prepare("SELECT dc.id,dc.status,dc.created_at,dc.accepted_at,dc.last_message_at,mine.state AS my_state,other.id AS other_id,other.username AS other_username,other.name AS other_name,other.avatar_ver AS av,other.avatar_ext AS ae,(SELECT COUNT(*) FROM dm_messages m WHERE m.conversation_id=dc.id AND m.sender_id<>? AND m.deleted_at IS NULL AND m.expires_at>?) AS unread FROM dm_conversations dc JOIN dm_members mine ON mine.conversation_id=dc.id AND mine.user_id=? JOIN dm_members om ON om.conversation_id=dc.id AND om.user_id<>mine.user_id JOIN users other ON other.id=om.user_id WHERE (dc.status='request' OR (dc.status='accepted' AND dc.accepted_at+86400000>?)) AND mine.state IN ('accepted','pending') ORDER BY COALESCE(dc.last_message_at,dc.created_at) DESC LIMIT 100")
    .bind(me.id,t,t,me.id).all();
  return c.send({ok:true,conversations:(rows.results||[]).map(r=>({id:r.id,status:r.status,myState:r.my_state,createdAt:r.created_at,acceptedAt:r.accepted_at,lastMessageAt:r.last_message_at,unread:r.unread,other:{id:r.other_id,username:r.other_username,name:r.other_name,avatar:r.av>0?'/api/avatar?u='+r.other_id+'&v='+r.av:r.ae||null}}))});
}
async function dmActiveConversation(c,uid,cid) {
  const row=await c.env.DB.prepare("SELECT dc.* FROM dm_conversations dc JOIN dm_members dm ON dm.conversation_id=dc.id AND dm.user_id=? AND dm.state='accepted' WHERE dc.id=? AND dc.status='accepted' AND dc.accepted_at IS NOT NULL AND dc.accepted_at+?>?")
    .bind(uid,cid,DM_TTL,Date.now()).first();
  if(!row) throw new HttpError(404,'conversation_unavailable');
  if(await dmBlocked(c.env.DB,uid,await dmOtherUser(c.env.DB,cid,uid))) throw new HttpError(403,'dm_unavailable');
  return row;
}
async function dmMessages(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),before=toInt(b.before);
  if(!id) throw new HttpError(400,'conversation');
  const conv=await dmActiveConversation(c,me.id,id),t=Date.now();
  await db.batch([
    db.prepare("UPDATE dm_members SET last_read_at=? WHERE conversation_id=? AND user_id=?").bind(t,id,me.id),
    db.prepare("UPDATE dm_messages SET read_at=? WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL AND deleted_at IS NULL AND expires_at>?").bind(t,id,me.id,t)
  ]);
  const rows=await db.prepare("SELECT m.id,m.sender_id,m.body,m.created_at,m.delivered_at,m.read_at,(SELECT COUNT(*) FROM dm_message_reactions r WHERE r.message_id=m.id) AS reaction_count,(SELECT r.emoji FROM dm_message_reactions r WHERE r.message_id=m.id AND r.user_id=?) AS my_reaction FROM dm_messages m WHERE m.conversation_id=? AND m.deleted_at IS NULL AND m.expires_at>? AND (?=0 OR m.id<?) ORDER BY m.id DESC LIMIT 50")
    .bind(me.id,id,t,before,before).all();
  return c.send({ok:true,conversationId:id,expiresAt:conv.accepted_at+DM_TTL,messages:(rows.results||[]).reverse().map(m=>({id:m.id,senderId:m.sender_id,body:m.body,createdAt:m.created_at,deliveredAt:m.delivered_at,readAt:m.read_at,reactionCount:m.reaction_count,myReaction:m.my_reaction||null}))});
}
async function dmSend(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),body=clean(b.body||'');
  if(!id) throw new HttpError(400,'conversation');
  if(!body||body.length>4000) throw new HttpError(400,'message');
  await rate(c,'dm-send:'+me.id,35,300000);
  const conv=await dmActiveConversation(c,me.id,id),t=Date.now(),expiry=conv.accepted_at+DM_TTL,other=await dmOtherUser(db,id,me.id);
  const ins=await db.prepare("INSERT INTO dm_messages (conversation_id,sender_id,body,created_at,expires_at) VALUES (?,?,?,?,?)").bind(id,me.id,body,t,expiry).run();
  const mid=Number(ins.meta&&ins.meta.last_row_id);
  await db.prepare("UPDATE dm_conversations SET last_message_at=?,updated_at=? WHERE id=? AND status='accepted'").bind(t,t,id).run();
  await dmNotify(c,other,'dm_message','رسالة جديدة','chat.html?c='+id,{conversationId:id,messageId:mid});
  return c.send({ok:true,message:{id:mid,senderId:me.id,body,createdAt:t,expiresAt:expiry}});
}
async function dmReact(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,cid=toInt(b.conversationId),mid=toInt(b.messageId),emoji=String(b.emoji||'');
  if(!cid||!mid) throw new HttpError(400,'reaction');
  await dmActiveConversation(c,me.id,cid);
  const msg=await db.prepare("SELECT id FROM dm_messages WHERE id=? AND conversation_id=? AND deleted_at IS NULL AND expires_at>?").bind(mid,cid,Date.now()).first();
  if(!msg) throw new HttpError(404,'message_not_found');
  if(!emoji) await db.prepare("DELETE FROM dm_message_reactions WHERE message_id=? AND user_id=?").bind(mid,me.id).run();
  else {
    if(!DM_REACTIONS.has(emoji)) throw new HttpError(400,'emoji');
    await db.prepare("INSERT INTO dm_message_reactions (message_id,user_id,emoji,created_at) VALUES (?,?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji,created_at=excluded.created_at").bind(mid,me.id,emoji,Date.now()).run();
  }
  return c.send({ok:true});
}
async function dmBlock(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,other=toInt(b.userId);
  if(!other||other===me.id) throw new HttpError(400,'user');
  if(!await db.prepare("SELECT id FROM users WHERE id=? AND banned=0").bind(other).first()) throw new HttpError(404,'user');
  const low=Math.min(me.id,other),high=Math.max(me.id,other);
  if(b.action==='unblock') {
    await db.prepare("DELETE FROM user_blocks WHERE blocker_user_id=? AND blocked_user_id=?").bind(me.id,other).run();
    return c.send({ok:true,blocked:false});
  }
  await db.prepare("INSERT OR IGNORE INTO user_blocks (blocker_user_id,blocked_user_id,created_at) VALUES (?,?,?)").bind(me.id,other,Date.now()).run();
  await db.batch([
    db.prepare("UPDATE dm_conversations SET status='blocked',updated_at=? WHERE status IN ('request','accepted') AND user_low_id=? AND user_high_id=?").bind(Date.now(),low,high),
    db.prepare("UPDATE dm_members SET state='left' WHERE user_id IN (?,?) AND conversation_id IN (SELECT id FROM dm_conversations WHERE status='blocked' AND user_low_id=? AND user_high_id=?)").bind(me.id,other,low,high),
    // Pending request messages have no expiry until acceptance, so purge them when the pair is blocked.
    db.prepare("DELETE FROM dm_messages WHERE expires_at IS NULL AND conversation_id IN (SELECT id FROM dm_conversations WHERE status='blocked' AND user_low_id=? AND user_high_id=?)").bind(low,high)
  ]);
  return c.send({ok:true,blocked:true});
}
async function dmReport(c) {
  const me=await authUser(c),b=await bodyOf(c),db=c.env.DB,id=toInt(b.conversationId),mid=toInt(b.messageId)||null,reason=clean(b.reason||'');
  if(!id||reason.length<8||reason.length>500) throw new HttpError(400,'report');
  await rate(c,'dm-report:'+me.id,5,3600000);
  if(!await db.prepare("SELECT 1 FROM dm_members WHERE conversation_id=? AND user_id=?").bind(id,me.id).first()) throw new HttpError(404,'conversation_unavailable');
  const now=Date.now();
  if(mid&&!await db.prepare("SELECT id FROM dm_messages WHERE id=? AND conversation_id=? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at>?)").bind(mid,id,now).first()) throw new HttpError(404,'message_not_found');
  const rows=await db.prepare("SELECT id,sender_id,substr(body,1,300) AS body,created_at FROM dm_messages WHERE conversation_id=? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at>?) ORDER BY id DESC LIMIT 10").bind(id,now).all();
  const snapshot=JSON.stringify({conversationId:id,reportedMessageId:mid,messages:(rows.results||[]).reverse().map(m=>({id:m.id,senderId:m.sender_id,body:m.body,createdAt:m.created_at}))});
  const r=await db.prepare("INSERT INTO dm_reports (conversation_id,reporter_user_id,message_id,reason,snapshot_json,created_at) VALUES (?,?,?,?,?,?)").bind(id,me.id,mid,reason,snapshot,Date.now()).run();
  return c.send({ok:true,reportId:r.meta.last_row_id});
}
async function dmAdminReports(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),limit=Math.max(1,Math.min(toInt(b.limit)||30,100)),before=toInt(b.before);
  const r=await c.env.DB.prepare("SELECT id,conversation_id,reporter_user_id,message_id,reason,status,created_at FROM dm_reports WHERE (?=0 OR id<?) ORDER BY id DESC LIMIT ?").bind(before,before,limit).all();
  return c.send({ok:true,reports:r.results||[]});
}
async function dmAdminReviewReport(c) {
  const me=await requireAdmin(c),b=await bodyOf(c),id=toInt(b.reportId),status=String(b.status||'');
  if(!id||!['reviewing','resolved','dismissed'].includes(status)) throw new HttpError(400,'report_status');
  const r=await c.env.DB.prepare("UPDATE dm_reports SET status=?,reviewed_at=?,reviewed_by=? WHERE id=?")
    .bind(status,Date.now(),me.id,id).run();
  if(!r.meta||!r.meta.changes) throw new HttpError(404,'report_not_found');
  await audit(c,me,'dm.report.review',String(id),{status});
  return c.send({ok:true,status});
}
async function dmAdminReport(c) {
  await requireAdmin(c);
  const b=await bodyOf(c),id=toInt(b.reportId);
  if(!id) throw new HttpError(400,'report');
  const r=await c.env.DB.prepare("SELECT id,conversation_id,reporter_user_id,message_id,reason,snapshot_json,status,created_at,reviewed_at,reviewed_by FROM dm_reports WHERE id=?").bind(id).first();
  if(!r) throw new HttpError(404,'report_not_found');
  let snapshot={}; try{snapshot=JSON.parse(r.snapshot_json||'{}');}catch(_){}
  return c.send({ok:true,report:{...r,snapshot}});
}

async function dmCleanupTick(env) {
  const t=Date.now();
  await env.DB.prepare("DELETE FROM dm_messages WHERE expires_at IS NOT NULL AND expires_at<=?").bind(t).run();
  await env.DB.prepare("UPDATE dm_conversations SET status='closed',updated_at=? WHERE status='accepted' AND accepted_at IS NOT NULL AND accepted_at+86400000<=?").bind(t,t).run();
}

/* ===================== router ===================== */

const ROUTES = {
  'GET /api/health': c => c.send({ ok: true, v: 3 }),
  'POST /api/exams': examsGet, 'POST /api/admin/exams': adminExamsSave,
  'GET /api/config': appConfig, 'POST /api/config': appConfig,
  'GET /api/avatar': avatarGet,
  'GET /api/news': newsList, 'POST /api/news': newsList,
  'POST /api/auth/register': authRegister, 'POST /api/auth/verify': authVerify, 'POST /api/auth/resend': authResend,
  'POST /api/auth/login': authLogin, 'POST /api/auth/forgot': authForgot, 'POST /api/auth/reset': authReset,
  'POST /api/auth/device-verify': authDeviceVerify, 'POST /api/auth/device-resend': authDeviceResend,
  'POST /api/auth/devices': authDevices, 'POST /api/auth/device-revoke': authDeviceRevoke,
  'POST /api/auth/logout': authLogout, 'POST /api/auth/logout-all': authLogoutAll, 'POST /api/auth/exchange': authExchange, 'POST /api/auth/complete': authComplete,
  'POST /api/appeals/request': appealRequest, 'POST /api/appeals/submit': appealSubmit,
  'POST /api/admin/appeals': adminAppeals, 'POST /api/admin/appeals/review': adminAppealReview,
  'POST /api/notifications': notificationsList, 'POST /api/notifications/read': notificationsRead,
  'POST /api/me': meGet, 'GET /api/me/privacy': dmPrivacyGet, 'POST /api/me/privacy': dmPrivacy, 'GET /api/me/notification-preferences': dmNotificationPrefsGet, 'POST /api/me/notification-preferences': dmNotificationPrefsSet,
  'POST /api/dm/request': dmRequest, 'POST /api/dm/respond': dmRespond,
  'POST /api/dm/conversations': dmConversations, 'POST /api/dm/messages': dmMessages,
  'POST /api/dm/send': dmSend, 'POST /api/dm/react': dmReact, 'POST /api/dm/block': dmBlock,
  'POST /api/dm/report': dmReport, 'POST /api/admin/dm/reports': dmAdminReports,
  'POST /api/admin/dm/report': dmAdminReport, 'POST /api/admin/dm/report/review': dmAdminReviewReport, 'POST /api/me/update': meUpdate, 'POST /api/me/avatar': meAvatar, 'POST /api/me/avatar/remove': meAvatarRemove, 'POST /api/me/delete': meDelete,
  'POST /api/user': userCard, 'GET /api/user': userCard,
  'GET /api/feed': feed, 'POST /api/feed': feed, 'GET /api/replies': repliesList, 'POST /api/replies': repliesList,
  'GET /api/new': whatsNew, 'POST /api/new': whatsNew, 'POST /api/mine': mineList,
  'POST /api/post': c => createMessage(c, 'post'), 'POST /api/reply': c => createMessage(c, 'reply'),
  'POST /api/react': react, 'POST /api/report': report, 'POST /api/delete': deleteOwn,
  'POST /api/push/subscribe': pushSubscribe, 'POST /api/push/unsubscribe': pushUnsubscribe, 'POST /api/push/topics': pushTopics, 'POST /api/push/test': pushTest,
  'POST /api/admin/list': adminList, 'POST /api/admin/thread': adminThread, 'POST /api/admin/summary': adminSummary, 'POST /api/admin/act': adminAct,
  'POST /api/admin/reply': adminReply, 'POST /api/admin/post': adminPost, 'POST /api/admin/users': adminUsers, 'POST /api/admin/user-act': adminUserAct,
  'POST /api/admin/admins': adminAdmins, 'POST /api/admin/add-admin': adminAddAdmin, 'POST /api/admin/remove-invite': adminRemoveInvite,
  'POST /api/admin/push-send': adminPushSend, 'POST /api/admin/push-jobs': adminPushJobs, 'POST /api/admin/announce-delete': adminAnnounceDelete,
  'POST /api/admin/drive-status': adminDriveStatus, 'POST /api/admin/drive-check': adminDriveCheck, 'POST /api/admin/status': adminStatus,
  'POST /api/admin/security/events': sentinelList, 'POST /api/admin/security/review': sentinelReview
};

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const send = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });
    const c = { req, env, ctx, url, send, cors };
    try {
      if (!env.DB) throw new HttpError(500, 'nodb');
      const path = url.pathname.replace(/\/+$/, '');
      const oa = /^\/api\/auth\/(google|github)\/(start|callback)$/.exec(path);
      if (req.method === 'GET' && oa) return oa[2] === 'start' ? await oauthStart(c, oa[1]) : await oauthCallback(c, oa[1]);
      const fn = ROUTES[`${req.method} ${path}`];
      if (!fn) throw new HttpError(404, 'notfound');
      return await fn(c);
    } catch (e) {
      if (e instanceof HttpError) return send({ error: e.code, ...(e.extra || {}) }, e.status);
      console.error(e && e.stack || e);
      return send({ error: 'server' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([driveTick(env, { env, ctx }), pushCronTick(env), dmCleanupTick(env)]).then(r => {
      for (const x of r) if (x.status === 'rejected') console.error('cron', String(x.reason && x.reason.message || x.reason));
    }));
  },
  async queue(batch, env) { await pushQueue(batch, env); }
};