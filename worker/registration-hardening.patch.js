/*
 * ERU Hub — registration hardening patch
 * Apply these replacements to the Worker source after deploying schema-upgrade.sql.
 * This is a patch reference, not a deployed Worker or a standalone module.
 */

async function sendOtp(c, email, purpose, name) {
  const ip = clientIp(c);
  await rate(c, `otp:${purpose}:${email}`, 5, 3600e3, 'otp_slow');
  await rate(c, `otpip:${ip}`, 25, 3600e3, 'otp_slow');
  const prev = await c.env.DB.prepare('SELECT created_at FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (prev && Date.now() - prev.created_at < 45000) throw new HttpError(429, 'otp_wait', { wait: Math.ceil((45000 - (Date.now() - prev.created_at)) / 1000) });
  const code = randomCode();
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const hash = await hmacHex(key, `${email}|${purpose}|${code}`);
  await c.env.DB.prepare('INSERT OR REPLACE INTO otps (email,purpose,code_hash,expires_at,attempts,created_at) VALUES (?,?,?,?,0,?)')
    .bind(email, purpose, hash, Date.now() + LIM.otpTtl, Date.now()).run();
  const verify = purpose === 'verify';
  try {
    await sendMail(c, email,
      verify ? `${code} هو رمز التحقق الخاص بك — ERU Hub` : `${code} هو رمز استعادة كلمة المرور — ERU Hub`,
      mailHtml(verify ? 'أكّد بريدك الإلكتروني' : 'استعادة كلمة المرور',
        verify ? `أهلاً ${name || ''}، اكتب الرمز ده في الموقع عشان نأكد إن البريد بتاعك.` : `اكتب الرمز ده في الموقع عشان تختار كلمة مرور جديدة.`,
        code, 'الرمز صالح 10 دقايق. لو إنت مطلبتوش، تجاهل الرسالة وماتقولوش لحد.'),
      `${code}\nالرمز صالح 10 دقايق.`);
  } catch (e) {
    await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?').bind(email, purpose, hash).run();
    throw e;
  }
  return { hash, expiresAt: Date.now() + LIM.otpTtl };
}

async function checkOtp(c, email, purpose, code, consume = true) {
  const row = await c.env.DB.prepare('SELECT * FROM otps WHERE email=? AND purpose=?').bind(email, purpose).first();
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, 'otp');
  if (row.attempts >= LIM.otpTries) throw new HttpError(429, 'otp_locked');
  const key = c.env.OTP_SECRET || c.env.HASH_SALT || 'eru-otp';
  const want = await hmacHex(key, `${email}|${purpose}|${String(code || '').replace(/\D/g, '')}`);
  if (!safeEq(want, row.code_hash)) {
    await c.env.DB.prepare('UPDATE otps SET attempts=attempts+1 WHERE email=? AND purpose=?').bind(email, purpose).run();
    throw new HttpError(400, 'otp');
  }
  if (consume) await c.env.DB.prepare('DELETE FROM otps WHERE email=? AND purpose=?').bind(email, purpose).run();
  return row.code_hash;
}

async function authRegister(c) {
  const b = await bodyOf(c);
  await captcha(c, b.cf);
  const email = oneLine(b.email).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'email');
  const name = validName(c, b.name, null);
  const uni = validUni(b.uniId);
  checkPasswordPolicy(b.password, email);
  await rate(c, 'reg:' + clientIp(c), 8, 3600e3);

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
    if (u.banned) throw new HttpError(403, 'banned');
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
