/*
 * ERU Hub — trusted-device authentication patch (review/deployment artifact)
 *
 * Depends on schema-upgrade.sql being applied to a staging D1 first.
 * Integrate the replacement functions and routes into the Worker source.
 * Do not deploy this patch by itself.
 */

// Replace sendOtp's email content selection with this branch-aware content block:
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
      : { subject: 'استعادة كلمة المرور — ERU Hub', title: 'استعادة كلمة المرور', body: 'اكتب الرمز ده في الموقع عشان تختار كلمة مرور جديدة.' };
  try {
    await sendMail(c, email, copy.subject, mailHtml(copy.title, copy.body, code, 'الرمز صالح 10 دقايق. لا تشاركه مع أي شخص، حتى لو ادّعى إنه من إدارة ERU Hub.'), `${code}\\nالرمز صالح 10 دقايق.`);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, purpose, hash).run();
    throw e;
  }
  return { hash, expiresAt };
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

// Replace sessionReply with an optional trusted-device token return.
async function sessionReply(c, u, extra, trustedToken, trustedDeviceId) {
  await applyRole(c, u);
  const token = await createSession(c, u.id);
  if (trustedDeviceId) await c.env.DB.prepare('INSERT OR REPLACE INTO session_device_links (session_hash,device_id,created_at) VALUES (?,?,?)').bind(await sha256hex(token), trustedDeviceId, Date.now()).run();
  const result = { ok: true, token, user: selfUser(c, u), ...extra };
  if (trustedToken) result.trustedDeviceToken = trustedToken;
  return c.send(result);
}

// Replace authLogin. Unknown/untrusted browsers get an email challenge before a session exists.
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

// OAuth code exchange also enforces the same device trust policy.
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
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'banned');
  const known = await trustedDevice(c, u.id, b.deviceToken);
  if (known) return sessionReply(c, u, { deviceTrusted: true }, null, known.id);
  return beginDeviceChallenge(c, u);
}

// New endpoint: verifies the new-browser email challenge, then creates the session.
async function authDeviceVerify(c) {
  const b = await bodyOf(c);
  const challengeId = typeof b.challengeId === 'string' ? b.challengeId : '';
  if (challengeId.length < 20 || challengeId.length > 100) throw new HttpError(400, 'bad');
  await rate(c, 'deviceverify:' + clientIp(c), 30, 3600e3, 'otp_slow');
  const challengeHash = await sha256hex(challengeId);
  const ch = await c.env.DB.prepare(`SELECT * FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(challengeHash, Date.now()).first();
  if (!ch || !ch.device_token_hash) throw new HttpError(400, 'challenge_expired');
  const ticket = typeof b.deviceTicket === 'string' ? b.deviceTicket : '';
  if (ticket.length < 32 || !safeEq(await sha256hex(ticket), ch.device_token_hash)) throw new HttpError(400, 'challenge_expired');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  const otpHash = await checkOtp(c, u.email, 'new_device', b.code, false);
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
  const ch = await c.env.DB.prepare(`SELECT user_id FROM auth_challenges
    WHERE challenge_hash=? AND purpose='new_device' AND consumed_at IS NULL AND expires_at>?`)
    .bind(await sha256hex(challengeId), Date.now()).first();
  if (!ch) throw new HttpError(400, 'challenge_expired');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id=?').bind(ch.user_id).first();
  if (!u || u.banned || !u.email_verified) throw new HttpError(403, 'auth');
  await sendOtp(c, u.email, 'new_device', u.name);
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
async function authLogoutAll(c) {
  const u = await authUser(c);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id),
    c.env.DB.prepare('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(Date.now(), u.id)
  ]);
  return c.send({ ok: true });
}

/*
 * Route additions:
 * 'POST /api/auth/device-verify': authDeviceVerify,
 * 'POST /api/auth/devices': authDevices,
 * 'POST /api/auth/device-revoke': authDeviceRevoke,
 *
 * Frontend must send {deviceToken} with login, call device-verify with
 * {challengeId,deviceTicket,code}, and persist trustedDeviceToken only after
 * successful verification. Never create a session at the challenge step.
 */
