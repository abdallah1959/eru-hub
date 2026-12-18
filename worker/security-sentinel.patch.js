/*
 * ERU Hub — Security Sentinel patch (integration artifact)
 *
 * This is NOT a standalone Worker. Integrate the helpers and routes into the
 * actual Worker after schema-upgrade.sql is applied to a staging D1.
 *
 * Required existing helpers: authUser(c), clientIp(c), hmacHex(), randomToken(),
 * and the project's normal c.send()/bodyOf() response helpers.
 *
 * Privacy contract:
 * - Never pass request bodies, passwords, OTPs, bearer/session/device tokens,
 *   OAuth codes, or private-message content to sentinelEvent().
 * - IP and User-Agent are keyed hashes only. Country/region are coarse CF hints.
 * - Logging is best-effort and must never turn a normal request into a 500.
 */

const SENTINEL_TYPES = new Set([
  'login_failed', 'login_rate_limited', 'new_device_challenge',
  'device_verify_failed', 'otp_rate_limited', 'captcha_failed',
  'permission_denied', 'session_reuse_suspected', 'honeypot_hit',
  'admin_action_denied', 'csrf_rejected', 'upload_rejected'
]);
const SENTINEL_SEVERITY = new Set(['low', 'medium', 'high', 'critical']);

function sentinelSafeDetails(input) {
  // Allow only short, non-secret diagnostic labels. Never serialize arbitrary input.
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
    const ip = String(clientIp(c) || '').slice(0, 100);
    const ua = String(c.req.headers.get('User-Agent') || '').slice(0, 500);
    const salt = c.env.HASH_SALT || c.env.OTP_SECRET;
    if (!salt) return; // fail closed for telemetry rather than storing raw identifiers
    const ipHash = ip ? await hmacHex(salt, 'sentinel-ip|' + ip) : null;
    const uaHash = ua ? await hmacHex(salt, 'sentinel-ua|' + ua) : null;
    const path = String(new URL(c.req.url).pathname || '').slice(0, 180);
    const requestId = randomToken(12);
    const clean = JSON.stringify(sentinelSafeDetails(details));
    const actor = Number.isSafeInteger(Number(actorUserId)) && Number(actorUserId) > 0
      ? Number(actorUserId) : null;
    const now = Date.now();

    // Collapse identical bursts for 30 seconds to reduce noise and D1 write pressure.
    const prior = await c.env.DB.prepare(`SELECT id FROM security_events
      WHERE event_type=? AND ip_hash IS ? AND path=? AND created_at>?
      ORDER BY created_at DESC LIMIT 1`)
      .bind(type, ipHash, path, now - 30000).first();
    if (prior) return;

    await c.env.DB.prepare(`INSERT INTO security_events
      (event_type,severity,actor_user_id,ip_hash,country,region,ua_hash,path,request_id,details_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(
        type, severity, actor, ipHash,
        String(c.req.raw.cf?.country || '').slice(0, 8) || null,
        String(c.req.raw.cf?.region || '').slice(0, 80) || null,
        uaHash, path, requestId, clean, now
      ).run();
  } catch (_) {
    // Security telemetry must not break authentication or other user requests.
  }
}

async function sentinelRequireOwner(c) {
  const u = await authUser(c);
  if (!u || !(u.role === 'owner' || u.owner === true)) {
    await sentinelEvent(c, 'admin_action_denied', 'high', u && u.id, {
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
  const before = Number.isSafeInteger(Number(b.before)) && Number(b.before) > 0
    ? Number(b.before) : null;
  const severity = SENTINEL_SEVERITY.has(b.severity) ? b.severity : null;
  const type = SENTINEL_TYPES.has(b.type) ? b.type : null;
  const where = ['1=1'];
  const args = [];
  if (before) { where.push('id < ?'); args.push(before); }
  if (severity) { where.push('severity = ?'); args.push(severity); }
  if (type) { where.push('event_type = ?'); args.push(type); }
  args.push(limit);
  const rows = await c.env.DB.prepare(`SELECT id,event_type,severity,actor_user_id,
    country,region,path,request_id,details_json,created_at,reviewed_at,reviewed_by
    FROM security_events WHERE ${where.join(' AND ')}
    ORDER BY id DESC LIMIT ?`).bind(...args).all();
  const stats = await c.env.DB.prepare(`SELECT
    COUNT(*) AS total,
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
  const result = await c.env.DB.prepare(`UPDATE security_events
    SET reviewed_at=?, reviewed_by=?
    WHERE id=? AND reviewed_at IS NULL`).bind(Date.now(), owner.id, id).run();
  return c.send({ ok: true, reviewed: !!(result.meta && result.meta.changes) });
}

/*
 * Route additions:
 * POST /api/admin/security/events  -> sentinelList
 * POST /api/admin/security/review  -> sentinelReview
 *
 * Add explicit event calls at existing decision points, for example:
 * - Failed password check: await sentinelEvent(c,'login_failed','medium',u?.id,{reason:'bad_credentials'});
 * - Rate limit: await sentinelEvent(c,'login_rate_limited','high',null,{route:'login'});
 * - New-device challenge issued: await sentinelEvent(c,'new_device_challenge','low',u.id,{provider:'email'});
 * - OTP/device verification rejected: await sentinelEvent(c,'device_verify_failed','medium',ch?.user_id,{reason:'invalid_or_expired'});
 * - Failed authorization: await sentinelEvent(c,'permission_denied','high',u?.id,{resource:'drive_admin'});
 *
 * Do not log every ordinary 401/404. Add calls only where the code has enough
 * context to distinguish suspicious activity from normal user mistakes.
 *
 * Dashboard response intentionally omits ip_hash, ua_hash, details outside the
 * allowlist, raw identifiers, and all secrets. Keep the UI owner-only too, but
 * server authorization above is the actual security boundary.
 */
