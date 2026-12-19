import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [worker, schema, chat, account, admin, disputePage, core, stagingE2e, stagingWorkflow] = await Promise.all([
  readFile('worker/index.js', 'utf8'),
  readFile('schema-upgrade.sql', 'utf8'),
  readFile('chat.html', 'utf8'),
  readFile('account.html', 'utf8'),
  readFile('admin.html', 'utf8'),
  readFile('uni-id-dispute.html', 'utf8'),
  readFile('core.js', 'utf8'),
  readFile('worker/staging-authz-e2e.mjs', 'utf8'),
  readFile('.github/workflows/staging-authz-e2e.yml', 'utf8')
]);

function section(source, start, end) {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing section: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing section end: ${end}`);
  return source.slice(a, b);
}
const checks = [];
function check(name, fn) {
  const result = fn();
  if (result && typeof result.then === 'function') checks.push(result.then(() => name));
  else checks.push(name);
}

check('Privileged API mutations reject untrusted browser Origins and cross-site requests without Origin', async () => {
  const helper = section(worker, 'async function assertTrustedAdminOrigin(c)', 'async function requireAdmin(c)');
  assert.ok(helper.includes("value !== '*'"), 'wildcard CORS must not become an admin trust origin');
  assert.ok(helper.includes("origin === 'null'"));
  assert.ok(helper.includes("new URL(origin).origin !== origin"));
  assert.ok(helper.includes("!allowed.includes(origin)"));
  assert.ok(helper.includes("fetchSite === 'cross-site'"));
  const sandbox = {
    URL,
    HttpError: class HttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } },
    sentinelEvent: async (...args) => { sandbox.events.push(args); },
    events: []
  };
  vm.runInNewContext(helper + String.fromCharCode(10) + 'globalThis.checkOrigin = assertTrustedAdminOrigin;', sandbox);
  const make = (origin, site, allow='https://eru-hub-staging-qa.pages.dev') => ({
    req: { headers: { get: name => name === 'Origin' ? origin : name === 'Sec-Fetch-Site' ? site : null }, method: 'POST', url: 'https://worker.example/api/admin/user-delete' },
    env: { ALLOWED_ORIGINS: allow }, url: 'https://worker.example/api/admin/user-delete'
  });
  await sandbox.checkOrigin(make('https://eru-hub-staging-qa.pages.dev', 'cross-site'));
  await assert.rejects(() => sandbox.checkOrigin(make('https://evil.example', 'cross-site')), e => e.status === 403 && e.code === 'origin');
  await assert.rejects(() => sandbox.checkOrigin(make('null', 'cross-site')), e => e.status === 403);
  await assert.rejects(() => sandbox.checkOrigin(make('https://eru-hub-staging-qa.pages.dev/path', 'cross-site')), e => e.status === 403);
  await assert.rejects(() => sandbox.checkOrigin(make(null, 'cross-site')), e => e.status === 403);
  await sandbox.checkOrigin(make(null, 'none'));
  await assert.rejects(() => sandbox.checkOrigin(make('https://evil.example', 'cross-site', '*')), e => e.status === 403);
  assert.ok(sandbox.events.length >= 4, 'rejected origins should be recorded in Security Sentinel');
  const adminGate = section(worker, 'async function requireAdmin(c)', '/* ===================== security sentinel');
  const ownerGate = section(worker, 'async function sentinelRequireOwner(c)', 'async function sentinelList(c)');
  assert.ok(adminGate.startsWith('async function requireAdmin(c) {\n  await assertTrustedAdminOrigin(c);'));
  assert.ok(ownerGate.includes('await assertTrustedAdminOrigin(c);'));
});

check('Every administrative API route enforces an admin or owner guard', () => {
  const routes = section(worker, 'const ROUTES = {', '\n};');
  const handlers = [...routes.matchAll(/'POST \/api\/admin\/[^']+':\s*([A-Za-z0-9_$]+)/g)].map(match => match[1]);
  assert.ok(handlers.length >= 25, 'expected the full administrative route set');
  for (const handler of handlers) {
    const start = worker.indexOf('async function ' + handler + '(');
    assert.notEqual(start, -1, handler + ' handler missing');
    const header = worker.slice(start, start + 650);
    assert.match(header, /await (?:requireAdmin|sentinelRequireOwner)\(/, handler + ' must enforce role authorization');
  }
});

check('OTP flows explain where to find verification emails in both locales', () => {
  assert.ok(account.includes("mailHint: 'لو مش لاقي الرسالة"));
  assert.ok(account.includes("mailHint: 'If you cannot find the email"));
  assert.ok(account.includes("const mailHintHTML = () =>"));
  const flows = [
    section(account, 'function vDevice()', 'function vRegister()'),
    section(account, 'function vVerify()', 'function vFacebookVerify()'),
    section(account, 'function vFacebookVerify()', 'function vForgot()'),
    account.slice(account.indexOf('function vReset()'), account.indexOf('function vReset()') + 600)
  ];
  assert.ok(flows.every(block => block.includes('mailHintHTML()')), 'all four OTP flows must show inbox and spam guidance');
});


// Protected routes never silently disable CAPTCHA when the secret is missing.
check('Notification, news and avatar destinations reject unsafe URL schemes and protocol-relative redirects', () => {
  const helper = section(core, 'function safeHref(value)', '/* ---------- avatars ---------- */');
  const sandbox = { URL, location: { href: 'https://eru-hub-staging-qa.pages.dev/chat.html', origin: 'https://eru-hub-staging-qa.pages.dev' } };
  vm.runInNewContext(helper + String.fromCharCode(10) + 'globalThis.safeHref = safeHref;', sandbox);
  assert.equal(sandbox.safeHref('/chat.html?c=4'), '/chat.html?c=4');
  assert.equal(sandbox.safeHref('https://drive.google.com/file/d/example/view'), 'https://drive.google.com/file/d/example/view');
  for (const value of [
    'javascript:alert(1)', 'data:text/html,hello', 'vbscript:msgbox(1)',
    '//evil.example/path', 'https://user:pass@evil.example/path',
    'http://evil.example/path', 'https://user:pass@eru-hub-staging-qa.pages.dev/path'
  ]) assert.equal(sandbox.safeHref(value), '', 'unsafe destination must be rejected: ' + value);
  assert.ok(core.includes('const href = safeHref(i.url) || \'#\''));
  assert.ok(core.includes('rel="noopener noreferrer"'));
  assert.ok(core.includes('const avatarHref = u && u.avatar ? safeHref(u.avatar) : \'\''));
  assert.ok(core.includes('const avatarUrl = u.avatar ? safeHref(u.avatar) : \'\''), 'profile card avatar must use safe URL validation');
  assert.ok(core.includes('const safeUrl = safeHref(url);'), 'photo viewer must validate its source independently');
  assert.ok(core.includes('if (!safeUrl) return;'), 'photo viewer must refuse unsafe image URLs');
  const drive = section(worker, 'async function driveTick(env, ctxObj)', 'async function announceDriveBatch');
  assert.ok(drive.includes('const driveId = encodeURIComponent(String(f.id || \'\'))'));
  assert.ok(drive.includes('https://drive.google.com/drive/folders/${driveId}'));
  assert.ok(drive.includes('https://drive.google.com/file/d/${driveId}/view'));
  assert.ok(!drive.includes('f.webViewLink'), 'do not trust provider-supplied arbitrary webViewLink destinations');
});
check('API responses cannot cross an account/session switch', () => {
  const session = section(core, '/* ---------- session ---------- */', '/* ---------- toast ---------- */');
  assert.ok(session.includes('const requestToken = token(), requestRevision = authRevision'));
  assert.ok(session.includes('requestRevision !== authRevision || requestToken !== token()'));
  assert.ok(session.includes("throw staleAuthError()"));
  assert.ok(session.includes("token() === requestToken && requestRevision === authRevision"));
  assert.ok(session.includes("e.key === 'eru_token' && e.oldValue !== e.newValue"));
  assert.ok(session.includes('location.reload()'));
  assert.ok(session.includes('...(body || {}), t: requestToken || undefined'));
  assert.ok(session.includes('clearSession(); location.reload();'));
  assert.ok(session.includes("const e = new Error('stale_session')"));
});
check('Regular admins cannot read full author email or university ID from moderation message APIs', () => {
  const row = section(worker, 'function adminRow(c, m, extra, owner = false)', 'const ADM_SQL =');
  assert.ok(row.includes("owner ? m.ue_mail : maskEmail(m.ue_mail)"));
  assert.ok(row.includes("owner ? uniId : (uniId ? '••••' + uniId.slice(-2) : '')"));
  const list = section(worker, 'async function adminList(c)', 'async function adminThread(c)');
  const thread = section(worker, 'async function adminThread(c)', 'async function adminSummary(c)');
  assert.ok(list.includes("const me = await requireAdmin(c)"));
  assert.ok(thread.includes("const me = await requireAdmin(c)"));
  assert.ok(list.includes("me.role === 'owner'"));
  assert.ok(thread.includes("me.role === 'owner'"));
});
check('Failed password attempts are recorded without storing the submitted identifier', () => {
  const login = section(worker, 'async function authLogin(c)', 'async function beginDeviceChallenge(c, u)');
  assert.equal((login.match(/sentinelEvent\(c, 'login_failed'/g) || []).length, 2);
  assert.ok(login.includes("reason: 'invalid_credentials'"));
  assert.ok(!login.includes("details: { id") && !login.includes("identifier: id"));
  const sentinel = section(worker, 'async function sentinelList(c)', 'async function sentinelReview(c)');
  assert.ok(sentinel.includes('await sentinelRequireOwner(c)'));
  const review = section(worker, 'async function sentinelReview(c)', 'async function audit(c, u, action');
  assert.ok(review.includes('await sentinelRequireOwner(c)'));
  assert.ok(review.includes('WHERE id=? AND reviewed_at IS NULL'));
});
check('Google Apps Script mail URLs are pinned to HTTPS deployment endpoints before sending secrets', () => {
  const helper = section(worker, 'function gasMailUrl(env)', 'async function sendMail(c, to, subject, html, text)');
  assert.ok(helper.includes("url.protocol !== 'https:'"));
  assert.ok(helper.includes("url.hostname !== 'script.google.com'"));
  assert.ok(helper.includes("url.username || url.password || url.port || url.search || url.hash"));
  assert.ok(helper.includes("/^\\/macros\\/s\\/[A-Za-z0-9_-]+\\/exec\\/?$/"));
  const sandbox = {
    URL,
    HttpError: class HttpError extends Error {
      constructor(status, code) { super(code); this.status = status; this.code = code; }
    }
  };
  vm.runInNewContext(helper + '\nglobalThis.validateGasUrl = gasMailUrl;', sandbox);
  const valid = 'https://script.google.com/macros/s/AKfycbx_123-abc/exec';
  assert.equal(sandbox.validateGasUrl({ MAIL_URL: valid }), valid);
  for (const MAIL_URL of [
    '', 'http://script.google.com/macros/s/AKfycbx/exec',
    'https://evil.example/macros/s/AKfycbx/exec',
    'https://user:pass@script.google.com/macros/s/AKfycbx/exec',
    'https://script.google.com.evil.example/macros/s/AKfycbx/exec',
    'https://script.google.com/macros/other/AKfycbx/exec',
    'https://script.google.com/macros/s/AKfycbx/exec?redirect=https://evil.example'
  ]) {
    assert.throws(() => sandbox.validateGasUrl({ MAIL_URL }), e => e.code === 'mail_unconfigured');
  }
  const sendMail = section(worker, 'async function sendMail(c, to, subject, html, text)', '/* ---------- passwords');
  assert.ok(sendMail.indexOf('gasMailUrl(e)') < sendMail.indexOf('fetch(mailUrl'));
});
check('CAPTCHA fails closed when unconfigured', () => {
  const s = section(worker, 'async function captcha(c, token)', '/* ---------- Telegram');
  assert.match(s, /if\s*\(!secret\)\s*throw new HttpError\(503,\s*'captcha_unconfigured'\)/);
  assert.match(account, /e_captcha_unconfigured:/);
});

// Quota reservation and OTP cooldown are each a single conditional write.
check('Rate limiting uses an atomic conditional insert', () => {
  const s = section(worker, 'async function rate(', '/* ---------- Turnstile ---------- */');
  assert.match(s, /INSERT INTO rl \(k, ts\)\s+SELECT \?, \?\s+WHERE \(SELECT COUNT\(\*\) FROM rl WHERE k=\? AND ts>\?\) < \?/);
});
check('OTP resend cooldown uses conditional upsert', () => {
  const s = section(worker, 'async function sendOtp(', 'async function checkOtp(');
  assert.match(s, /ON CONFLICT\(email,purpose\) DO UPDATE/);
  assert.match(s, /WHERE otps\.created_at <= \?/);
  assert.match(s, /RETURNING created_at/);
});

check('OTP verification is single-use under concurrent requests', () => {
  const s = section(worker, 'async function checkOtp(', 'async function sessionReply(');
  assert.ok(s.includes('DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=? AND expires_at>?'));
  assert.ok(s.includes('deleted.meta.changes !== 1'));
  assert.ok(s.includes('UPDATE otps SET attempts=attempts+1 WHERE email=? AND purpose=? AND code_hash=?'));
});

check('Account bans invalidate outstanding OTP, OAuth and pending-registration challenges', () => {
  const users = section(worker, 'async function adminUserAct(c)', 'async function adminDeleteUser(c)');
  const moderation = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  for (const action of [users, moderation]) {
    assert.ok(action.includes('DELETE FROM otps WHERE (email=? OR email IN (SELECT email FROM pending_registrations WHERE uni_id=?))'));
    assert.ok(action.includes('DELETE FROM oauth_pending WHERE email=?'));
    assert.ok(action.includes('DELETE FROM pending_registrations WHERE (email=? OR uni_id=?)'));
    assert.ok(action.includes("EXISTS (SELECT 1 FROM users WHERE id=? AND banned=1)"));
    const ban = action.indexOf("case 'ban':");
    const otpCleanup = action.indexOf('DELETE FROM otps', ban);
    assert.ok(ban >= 0 && otpCleanup > ban, 'credential cleanup must run inside the ban branch');
  }
});

check('Owner account deletion guards every cleanup write against a missing or newly promoted target', () => {
  const del = section(worker, 'async function adminDeleteUser(c)', 'async function adminAdmins(c)');
  assert.ok(del.includes("const targetGuard=\"EXISTS (SELECT 1 FROM users WHERE id=? AND role<>'owner')\""));
  assert.ok(del.includes('const both=actorGuard+" AND "+targetGuard'));
  for (const sql of [
    'DELETE FROM notifications WHERE kind IN',
    'DELETE FROM sessions WHERE user_id=? AND "+both).bind(id,me.id,id)',
    'UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND "+both).bind(Date.now(),id,me.id,id)',
    'UPDATE auth_challenges SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL AND "+both).bind(Date.now(),id,me.id,id)',
    'DELETE FROM login_codes WHERE user_id=? AND "+both).bind(id,me.id,id)',
    'DELETE FROM push_subs WHERE (user_id=? OR endpoint IN',
    'DELETE FROM avatars WHERE user_id=? AND "+both).bind(id,me.id,id)',
    'DELETE FROM identities WHERE user_id=? AND "+both).bind(id,me.id,id)',
    'DELETE FROM users WHERE id=? AND "+both).bind(id,me.id,id)'
  ]) assert.ok(del.includes(sql), 'missing guarded cleanup: '+sql);
  assert.ok(del.includes('DELETE FROM notifications WHERE kind IN (\'dm_request\',\'dm_accepted\',\'dm_rejected\',\'dm_message\') AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,\'$.conversationId\') END IN (SELECT id FROM dm_conversations WHERE user_low_id=? OR user_high_id=?) AND "+both).bind(id,id,me.id,id)'));
  assert.ok(del.includes('DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND "+both).bind(id,id,me.id,id)'));
  assert.ok(del.includes("INSERT INTO audit (user_id,action,target,meta,created_at) SELECT ?,'user.delete'"));
});

check('Owner role mutations recheck live authority inside each database write', () => {
  const actions = section(worker, 'async function adminUserAct(c)', 'async function adminDeleteUser(c)');
  assert.ok(actions.includes("role='user' AND banned=0 AND ${mutationGuard.sql}"));
  assert.ok(actions.includes("role='admin' AND ${mutationGuard.sql}"));
  assert.ok(actions.includes(".bind(u.id,...mutationGuard.values)"));
  assert.ok(!actions.includes("await audit(c, me, 'user.' + b.action"), 'account action must not create a duplicate best-effort audit row');
  const add = section(worker, 'async function adminAddAdmin(c)', 'async function adminRemoveInvite(c)');
  assert.ok(add.includes("role='owner' AND banned=0"));
  assert.ok(add.includes("INSERT OR REPLACE INTO admin_invites"));
  assert.ok(add.includes("SELECT ?,?,? WHERE EXISTS"));
  const remove = section(worker, 'async function adminRemoveInvite(c)', '/* ---------- notifications ---------- */');
  assert.ok(remove.includes("DELETE FROM admin_invites WHERE email=?"));
  assert.ok(remove.includes("role='owner' AND banned=0"));
});

check('Drive sync audit is persisted before external work and finalized with its outcome', () => {
  const drive = section(worker, 'async function adminDriveCheck(c)', 'async function adminStatus(c)');
  const start = drive.indexOf("INSERT INTO audit");
  const sync = drive.indexOf("driveTick(c.env,c)");
  const finish = drive.indexOf("UPDATE audit SET meta=?");
  assert.ok(start >= 0 && sync > start && finish > sync);
  assert.ok(drive.includes("state:'started'"));
  assert.ok(drive.includes("state:'failed'"));
  assert.ok(drive.includes("const outcome=result?.skipped?'skipped':result?.init?'initialized':'completed'"));
  assert.ok(drive.includes("started.meta.last_row_id"));
  assert.ok(drive.includes("WHERE rowid=? AND user_id=? AND action='drive.check'"));
  assert.ok(drive.includes("error:'drive_sync_failed'"));
  assert.ok(!drive.includes("await audit(c, me, 'drive.check'"));
  const tick = section(worker, 'async function driveTick(env, ctxObj)', 'async function announceDriveBatch');
  assert.ok(tick.includes("await kvSet(env, 'drive_error', `${Date.now()}|sync_failed`)"));
  assert.match(tick, /catch\s*\(e\)\s*\{[\s\S]*?throw e;\s*\}/);
  assert.ok(!tick.includes('return { found: fresh.length, announced: made, known: seenCount }') || tick.indexOf('throw e;') < tick.indexOf('return { found: fresh.length, announced: made, known: seenCount }'));
});
check('University-ID password recovery rejects active email and university identity bans', () => {
  const reset = section(worker, 'async function authResetByUni(', 'async function authReset(');
  assert.ok(reset.includes("identityHash(c,'university_id',uni)"));
  assert.ok(reset.includes("rate(c,'reset-uni:'+key,5,3600000)"));
  assert.ok(reset.includes("identityBanned(c,'email',current.email)"));
  assert.ok(reset.includes("identityBanned(c,'university_id',uni)"));
  assert.ok(reset.includes("identifier_type='email'") && reset.includes("identifier_type='university_id'"));
  assert.ok(reset.includes('results[0].meta.changes!==1'));
  const emailReset = section(worker, 'async function authReset(', 'async function authLogout(');
  assert.ok(emailReset.includes("identityHash(c, 'email', email)"));
  assert.ok(emailReset.includes("rate(c, 'reset-email:' + emailKey, 5, 3600e3)"));
  assert.ok(emailReset.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(emailReset.includes("identityBanned(c, 'university_id', u.uni_id)"));
  assert.ok(emailReset.includes("identifier_type='email'") && emailReset.includes("identifier_type='university_id'"));
  assert.ok(emailReset.includes('resetResults[0].meta.changes !== 1'));
  const login = section(worker, 'async function authLogin(c)', 'async function beginDeviceChallenge(c, u)');
  assert.ok(login.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(login.includes("identityBanned(c, 'university_id', u.uni_id)"));
  const forgot = section(worker, 'async function authForgot(c)', 'async function uniIdDisputeRequest(c)');
  assert.ok(forgot.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(forgot.includes("identityBanned(c, 'university_id', u.uni_id)"));
  const forgotUni = section(worker, 'async function authForgotByUni(c)', 'async function authResetByUni(c)');
  assert.ok(forgotUni.includes('const eligible ='));
  assert.ok(forgotUni.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(forgotUni.includes("identityBanned(c, 'university_id', uni)"));
  const resend = section(worker, 'async function authResend(c)', 'async function deviceHash(c, value)');
  assert.ok(resend.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(resend.includes("identityBanned(c, 'university_id', u.uni_id)"));
  const session = section(worker, 'async function sessionReply(', 'async function identityHash(');
  assert.ok(session.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(session.includes("identityBanned(c, 'university_id', u.uni_id)"));
  assert.ok(session.includes("identifier_type='email'") && session.includes("identifier_type='university_id'"));
  const auth = section(worker, 'async function authUser(c, required = true)', 'async function requireAdmin(c)');
  assert.ok(auth.includes("identityBanned(c, 'email', row.email)"));
  assert.ok(auth.includes("identityBanned(c, 'university_id', row.uni_id)"));
  assert.ok(auth.includes('const identityRestricted ='));
  assert.ok(auth.includes('DELETE FROM sessions WHERE user_id=?'));
  assert.ok(auth.includes('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL'));
  assert.ok(auth.includes('DELETE FROM push_subs WHERE user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links'));
  assert.ok(auth.includes("UPDATE auth_challenges SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL"));
  assert.ok(auth.includes('DELETE FROM login_codes WHERE user_id=?'));
  assert.ok(auth.includes('Force a fresh authentication'));
});

// Pending requests are preview-only; accepted message reads start each message TTL.
check('Duplicate in-app DM notifications do not send duplicate web pushes', () => {
  const notify = section(worker, 'async function dmNotify(c,uid,kind,title,url,payload)', 'async function dmRequest(c)');
  assert.ok(notify.includes('INSERT OR IGNORE INTO notifications'));
  assert.ok(notify.includes('Number(inserted.meta&&inserted.meta.changes)===1'));
  assert.ok(notify.indexOf('Number(inserted.meta&&inserted.meta.changes)===1') < notify.indexOf('await notifyUser'));
  assert.ok(notify.includes('if(Number(inserted.meta&&inserted.meta.changes)===1)'));
  const request = section(worker, 'async function dmRequest(c)', 'async function dmRespond(c)');
  assert.ok(request.includes("accepted?'dm_message':'dm_request'"));
  assert.ok(request.includes("accepted?'رسالة جديدة':'طلب مراسلة جديد'"));
  assert.ok(request.includes('messageId:openingMessageId'));
  assert.ok(request.includes("accepted?'accepted':'pending'"));
  assert.ok(request.includes('const openingMessageId=Number(created[2]?.meta?.last_row_id)||0'));
  const notificationTable = section(schema, 'CREATE TABLE IF NOT EXISTS notifications', 'CREATE INDEX IF NOT EXISTS idx_notifications_user_unread');
  assert.match(notificationTable, /UNIQUE\(user_id,\s*kind,\s*payload_json\)/);
});
check('Rejected DM request alerts do not deep-link to an unavailable conversation', () => {
  const respond = section(worker, 'async function dmRespond(c)', 'async function dmConversations(c)');
  assert.ok(respond.includes("action==='accept'?'chat.html?c='+id:'chat.html'"));
  assert.ok(respond.includes("action==='accept'?'dm_accepted':'dm_rejected'"));
  const block = section(worker, 'async function dmBlock(c)', 'async function dmReport(c)');
  assert.ok(block.includes("kind IN ('dm_request','dm_accepted','dm_rejected','dm_message')"));
});
check('Pending DM previews do not create read receipts', () => {
  const s = section(worker, 'async function dmMessages(', 'async function dmSend(');
  const pending = s.indexOf("if(access.status==='request')");
  const acceptedRead = s.indexOf('UPDATE dm_messages SET read_at=?,expires_at=?');
  assert.ok(pending !== -1 && acceptedRead > pending);
  assert.match(s.slice(pending, acceptedRead), /readAt:null/);
  assert.match(s.slice(pending, acceptedRead), /expires_at IS NULL/);
});
check('DM message reads and sends recheck active membership at the SQL boundary', () => {
  const messages = section(worker, 'async function dmMessages(', 'async function dmSend(');
  assert.ok(messages.includes("dc.status='request' AND dm.user_id=? AND dm.state IN ('accepted','pending')"));
  assert.ok(messages.includes("dc.status='accepted' AND dm.user_id=? AND dm.state='accepted'"));
  const send = section(worker, 'async function dmSend(', 'async function dmReact(');
  assert.ok(send.includes('INSERT INTO dm_messages'));
  assert.ok(send.includes('SELECT ?,?,?,?,NULL WHERE EXISTS'));
  assert.ok(send.includes("dc.status='accepted'"));
  assert.ok(send.includes("recipient.banned=0"));
  assert.ok(send.includes('FROM user_blocks ub'));
  assert.ok(send.includes("ins.meta&&ins.meta.changes)!==1"));
});
check('DM block creation and conversation closure share one atomic batch', () => {
  const block = section(worker, 'async function dmBlock(c)', 'async function dmReport(c)');
  assert.ok(block.includes('await db.batch(['));
  assert.ok(block.indexOf('INSERT OR IGNORE INTO user_blocks') < block.indexOf("UPDATE dm_conversations SET status='blocked'"));
  assert.ok(!block.includes('await db.prepare("INSERT OR IGNORE INTO user_blocks'));
  const respond = section(worker, 'async function dmRespond(c)', 'async function dmConversations(c)');
  assert.ok(respond.includes('JOIN user_blocks ub'));
  assert.ok(respond.includes('WHERE mine.conversation_id=? AND mine.user_id=?'));
});
check('New DM conversation, members and opening message require an unblocked active pair', () => {
  const request = section(worker, 'async function dmRequest(c)', 'async function dmRespond(c)');
  assert.ok(request.includes('INSERT INTO dm_conversations'));
  assert.ok(request.includes('SELECT ?,?,?,?,?,?,?'));
  assert.ok(request.includes('COUNT(*) FROM users WHERE id IN (?,?) AND banned=0'));
  assert.ok(request.includes('NOT EXISTS (SELECT 1 FROM user_blocks ub'));
  assert.ok(request.includes('const guardSql='));
  assert.ok(request.includes('INSERT INTO dm_members (conversation_id,user_id,state,joined_at) SELECT'));
  assert.ok(request.includes('INSERT INTO dm_messages (conversation_id,sender_id,body,created_at,expires_at) SELECT'));
  assert.ok(request.includes('created.some(x=>Number(x?.meta?.changes)!==1)'));
});
check('DM conversation list and accepted message reads recheck blocks in their SELECT', () => {
  const list = section(worker, 'async function dmConversations(c)', 'async function dmActiveConversation(');
  assert.ok(list.includes('NOT EXISTS (SELECT 1 FROM user_blocks ub'));
  assert.ok(list.includes('ub.blocked_user_id=om.user_id'));
  const messages = section(worker, 'async function dmMessages(c)', 'async function dmSend(c)');
  assert.ok(messages.includes('other.conversation_id=dc.id AND other.user_id<>dm.user_id'));
  assert.ok(messages.includes('ub.blocked_user_id=other.user_id'));
  assert.ok(messages.includes("dc.status='accepted' AND dm.user_id=? AND dm.state='accepted'"));
});
check('DM reactions recheck active conversation membership when writing', () => {
  const react = section(worker, 'async function dmReact(c)', 'async function dmBlock(c)');
  assert.ok(react.includes("dc.status='accepted'"));
  assert.ok(react.includes("mine.state='accepted'"));
  assert.ok(react.includes("other.state='accepted'"));
  assert.ok(react.includes('FROM user_blocks ub'));
  assert.ok(react.includes('SELECT ?,?,?,? WHERE EXISTS'));
  assert.ok(react.includes('changed.meta&&changed.meta.changes)!==1'));
});
check('DM notification insertion is conditional on current conversation and member state', () => {
  const notify = section(worker, 'async function dmNotify(', 'async function dmRequest(');
  assert.ok(notify.includes('INSERT OR IGNORE INTO notifications'));
  assert.ok(notify.includes('SELECT ?,?,?'));
  assert.ok(notify.includes("dc.status='request' AND mine.state='pending'"));
  assert.ok(notify.includes("dc.status='accepted' AND mine.state='accepted'"));
  assert.ok(notify.includes("dc.status='rejected' AND mine.state='rejected'"));
  assert.ok(notify.includes('FROM user_blocks ub'));
  assert.ok(notify.includes('m.id=? AND m.conversation_id=dc.id'));
});
check('Accepted DM messages expire 24 hours after their own read', () => {
  const s = section(worker, 'async function dmMessages(', 'async function dmSend(');
  assert.match(s, /UPDATE dm_messages SET read_at=\?,expires_at=\?[^\n]*|UPDATE dm_messages SET read_at=\?,expires_at=\?/);
  assert.match(s, /bind\(t,t\+DM_TTL,id,me\.id,t,me\.id\)/);
  assert.match(s, /read_at IS NULL/);
});

check('Accepting a DM request does not start a message expiry timer', () => {
  const s = section(worker, 'async function dmRespond(', 'async function dmConversations(');
  assert.ok(!s.includes('UPDATE dm_messages SET') || !s.split('UPDATE dm_messages SET').some(x => x.split('\\n')[0].includes('expires_at')));
  assert.ok(s.includes('return c.send({ok:true,status:expected})'));
  assert.ok(!s.includes('expiresAt:'));
});
check('Pending DM UI does not offer reactions before acceptance', () => {
  assert.match(chat, /drawMessages\(r\.messages\|\|\[\],true\)/);
  assert.match(chat, /!pendingRequest\?/);
});

// University IDs are validated and protected by database-level unique indexes.
check('University IDs require exactly six ASCII digits', () => {
  assert.match(worker, /function validUni\(v\)[\s\S]{0,160}\/\^\[0-9\]\{6\}\$\//);
});
check('Legacy six-digit user IDs are preserved while new pending registrations stay unique', () => {
  assert.match(schema, /CREATE INDEX IF NOT EXISTS idx_users_uni_id_six_lookup/);
  assert.doesNotMatch(schema, /CREATE UNIQUE INDEX IF NOT EXISTS idx_users_uni_id_six_lookup/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_registrations_uni_id_six_unique/);
});
check('Registration verification rechecks email and university identity bans in the account write', () => {
  const verify = section(worker, 'async function authVerify(c)', 'async function authResend(c)');
  assert.ok(verify.includes("identifier_type='email'"));
  assert.ok(verify.includes("identifier_type='university_id'"));
  assert.ok(verify.includes('AND banned=0'));
  assert.ok(verify.includes('results[1].meta.changes !== 1'));
});
check('First-time university ID assignment rechecks identity bans and account status inside SQL', () => {
  const complete = section(worker, 'async function authComplete(c)', '/* ===================== Google / GitHub sign-in ===================== */');
  assert.ok(complete.includes("identifier_type='university_id'"));
  assert.ok(complete.includes('identifier_hash=? AND active=1'));
  assert.ok(complete.includes('WHERE id=? AND banned=0'));
  const update = section(worker, 'async function meUpdate(c)', 'function sniffImage(');
  assert.ok(update.includes('newUniHash'));
  assert.ok(update.includes('AND identifier_hash=? AND active=1'));
  assert.ok(update.includes('WHERE id=? AND banned=0'));
});
check('Password recovery invalidates every pending email OTP and OAuth attempt only after the password write succeeds', () => {
  for (const [start, end] of [
    ['async function authResetByUni(', 'async function authReset('],
    ['async function authReset(c)', 'async function authLogout(']
  ]) {
    const reset = section(worker, start, end);
    assert.ok(reset.includes("DELETE FROM otps WHERE email=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)"));
    assert.ok(reset.includes("DELETE FROM oauth_pending WHERE email=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)"));
    assert.ok(reset.includes("DELETE FROM sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)"));
    assert.ok(reset.includes("UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND EXISTS"));
    assert.ok(reset.includes("DELETE FROM push_subs WHERE (user_id=? OR endpoint IN"));
  }
});
check('First-time university ID assignment excludes IDs reserved by pending registrations at the SQL write boundary', () => {
  const complete = section(worker, 'async function authComplete(c)', '/* ===================== Google / GitHub sign-in');
  assert.ok(complete.includes("NOT EXISTS (SELECT 1 FROM pending_registrations pr WHERE lower(pr.uni_id)=lower(?) AND pr.email<>? AND pr.expires_at>?)"));
  const update = section(worker, 'async function meUpdate(c)', 'function sniffImage(');
  assert.ok(update.includes("FROM pending_registrations WHERE lower(uni_id)=lower(?) AND email<>? AND expires_at>?"));
  assert.ok(update.includes("AND NOT EXISTS (SELECT 1 FROM pending_registrations WHERE lower(uni_id)=lower(?) AND email<>? AND expires_at>?)"));
});
check('Expired pending registrations release their university IDs and stale verification OTPs', () => {
  const register = section(worker, 'async function authRegister(c)', 'async function authVerify(c)');
  assert.ok(register.includes("DELETE FROM otps WHERE purpose='verify' AND email IN"));
  assert.ok(register.includes('SELECT email FROM pending_registrations WHERE expires_at<=?'));
  assert.ok(register.includes('DELETE FROM pending_registrations WHERE expires_at<=?'));
  assert.ok(register.indexOf('DELETE FROM pending_registrations WHERE expires_at<=?') < register.indexOf('const duplicateUni ='));
  const complete = section(worker, 'async function authComplete(c)', '/* ===================== Google / GitHub sign-in ===================== */');
  assert.ok(complete.includes('pr.expires_at>?'));
  const update = section(worker, 'async function meUpdate(c)', 'function sniffImage(');
  assert.ok((update.match(/email<>\? AND expires_at>\?/g) || []).length >= 2, 'preflight and SQL write must both ignore expired pending registrations');
});
check('Scheduled cleanup removes expired pending registrations and their verification OTPs', () => {
  const cleanup = section(worker, 'async function dmCleanupTick(env)', '/* ===================== router ===================== */');
  const otpDelete = cleanup.indexOf("DELETE FROM otps WHERE purpose='verify'");
  const pendingDelete = cleanup.indexOf('DELETE FROM pending_registrations WHERE expires_at<=?');
  assert.ok(otpDelete >= 0 && pendingDelete > otpDelete);
  assert.ok(cleanup.includes('SELECT email FROM pending_registrations WHERE expires_at<=?'));
  assert.ok(cleanup.includes(".bind(t)"));
});
check('University ID disputes require email OTP, enforce one active dispute per ID and protect reporter identity', () => {
  const request = section(worker, 'async function uniIdDisputeRequest(c)', 'async function uniIdDisputeSubmit(c)');
  const submit = section(worker, 'async function uniIdDisputeSubmit(c)', 'async function adminUniIdDisputes(c)');
  const listing = section(worker, 'async function adminUniIdDisputes(c)', 'async function adminUniIdDisputeReview(c)');
  const review = section(worker, 'async function adminUniIdDisputeReview(c)', '/* ---------- notifications ---------- */');
  assert.ok(request.includes("rate(c,'uni-dispute-id:'+key,3,86400000"));
  assert.ok(request.includes("sendOtp(c,email,'uni_dispute:'+key)"));
  assert.ok(submit.includes("checkOtp(c,email,'uni_dispute:'+hash,code)"));
  assert.ok(submit.includes("status IN ('pending','reviewing')"));
  assert.ok(submit.includes('INSERT INTO uni_id_disputes'));
  assert.ok(listing.includes("await requireAdmin(c)"));
  assert.ok(listing.includes("owner?uni_id:'••••'+uni_id.slice(-2)"));
  assert.ok(listing.includes("owner?reporter_email:maskEmail(reporter_email)"));
  assert.ok(review.includes("await requireAdmin(c)"));
  assert.ok(review.includes("WHERE changes()=1"));
  assert.ok(review.includes("'uni_id.dispute.review'"));
  assert.ok(review.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN ('admin','owner') AND banned=0)"), 'audit insert must recheck live reviewer authority');
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS idx_uni_id_disputes_open_id/);
});
check('Login and recovery resist account enumeration and charge rate limits before lookup', () => {
  const login = section(worker, 'async function authLogin(c)', 'async function beginDeviceChallenge(c, u)');
  const forgot = section(worker, 'async function authForgot(c)', 'async function authForgotByUni(c)');
  const forgotUni = section(worker, 'async function authForgotByUni(c)', 'async function authResetByUni(c)');
  const resend = section(worker, 'async function authResend(c)', 'async function deviceHash(c, value)');
  assert.ok(login.includes("throw new HttpError(401, 'bad')"));
  assert.ok(!login.includes("'oauth_only'"));
  assert.ok(forgot.indexOf("rate(c, 'forgotip:'") < forgot.indexOf('byEmail(c, email)'));
  assert.ok(forgot.indexOf("'forgot-target:'") < forgot.indexOf('byEmail(c, email)'));
  assert.ok(forgotUni.includes('return c.send({ok:true})'));
  assert.ok(!forgotUni.includes('emailHint'));
  assert.ok(forgotUni.includes('catch(_) {}'));
  assert.ok(resend.indexOf("rate(c, 'resendip:'") < resend.indexOf('byEmail(c, email)'));
  assert.ok(resend.indexOf("'resend-target:'") < resend.indexOf('byEmail(c, email)'));
  assert.ok(!resend.includes("throw new HttpError(409, 'exists')"));
  assert.equal((resend.match(/catch \(_\) \{\}/g) || []).length, 3, 'all resend branches must keep delivery failures indistinguishable');
  assert.ok(account.includes("go('reset', { uniId: value, email: '', emailHint: '' })"));
});
check('Post reactions are atomic, derived from reaction rows and recheck public visibility at write time', () => {
  const reaction = section(worker, 'async function react(c)', 'async function report(c)');
  assert.ok(reaction.includes('await c.env.DB.batch(statements)'));
  assert.ok(reaction.includes('json_group_object(emoji,n)'));
  assert.ok(reaction.includes('FROM reactions WHERE message_id=messages.id GROUP BY emoji'));
  assert.ok(reaction.includes('FROM json_each(messages.react_json)'));
  assert.ok(reaction.includes("m.status='approved' AND m.visibility='public'"));
  assert.ok(reaction.includes("p.status='approved' AND p.visibility='public'"));
  assert.ok(reaction.includes("WHERE id=? AND status='approved' AND visibility='public'"));
  assert.ok(reaction.includes("Number(results[1].meta.changes) !== 1"));
  assert.ok(reaction.includes('ELSE 0 END)'));
  assert.ok(!reaction.includes("SELECT emoji FROM reactions WHERE message_id=? AND device_hash=?"));
});
check('Post/reply creation and report counters are guarded against concurrent visibility changes', () => {
  const create = section(worker, 'async function createMessage(c, kind)', 'async function report(c)');
  const report = section(worker, 'async function report(c)', 'async function deleteOwn(c)');
  assert.ok(create.includes('await c.env.DB.batch(statements)'));
  assert.ok(create.includes("WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0 AND role=? AND profile_done=1)"));
  assert.ok(create.includes("status='approved' AND visibility='public'"));
  assert.ok(create.includes("WHERE id=? AND changes()=1 AND status='approved' AND visibility='public'"));
  assert.ok(create.includes("Number(results[0].meta.changes)!==1"));
  assert.ok(report.includes('await c.env.DB.batch(['));
  assert.ok(report.includes('INSERT OR IGNORE INTO reports'));
  assert.ok(report.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0)"));
  assert.ok(report.includes('report_count=report_count+1'));
  assert.ok(report.includes("report_count>=? AND status='approved' AND visibility='public'"));
  assert.ok(report.includes('changes()=1'));
  assert.ok(report.includes('if (!current) throw new HttpError(404'));
});
check('Moderation status transitions and admin replies reject stale parent state', () => {
  const status = section(worker, 'async function setStatus(c, m, ns, auditInfo=null)', 'async function deleteMessage(c, m, auditInfo=null)');
  const reply = section(worker, 'async function adminReply(c)', 'async function adminPost(c)');
  assert.ok(status.includes('status=? AND visibility=?'));
  assert.ok(status.includes('Number(results[0].meta.changes)!==1'));
  assert.ok(reply.includes('AND EXISTS (SELECT 1 FROM messages WHERE id=? AND parent_id IS NULL AND status=? AND visibility=?)'));
  assert.ok(reply.includes('if(live&&(!results[2]?.meta||results[2].meta.changes!==1))'));
});
check('Profile identity and avatar writes are guarded against concurrent account changes', () => {
  const update = section(worker, 'async function meUpdate(c)', 'function sniffImage(a)');
  assert.ok(update.includes("NOT EXISTS (SELECT 1 FROM users other WHERE other.username=? AND other.id<>?)"));
  assert.ok(update.includes("NOT EXISTS (SELECT 1 FROM users other WHERE lower(other.uni_id)=lower(?) AND other.id<>?)"));
  assert.ok(update.includes("AND banned=0"));
  const avatar = section(worker, 'async function meAvatar(c)', 'async function meAvatarRemove(c)');
  assert.ok(avatar.includes("INSERT INTO avatars (user_id,mime,data,ver) SELECT"));
  assert.ok(avatar.includes("WHERE id=? AND banned=0 AND changes()=1"));
  assert.ok(avatar.includes("saved[0].meta.changes !== 1"));
  const remove = section(worker, 'async function meAvatarRemove(c)', 'async function meDelete(c)');
  assert.ok(remove.includes("EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0)"));
  assert.ok(remove.includes("results[1].meta.changes !== 1"));
});
check('Private user data, notifications and self-service mutations are scoped to the authenticated user', () => {
  const avatar = section(worker, 'async function avatarGet(c)', 'async function meDelete(c)');
  const card = section(worker, 'async function userCard(c)', '/* ===================== the wall:');
  const notifications = section(worker, 'async function notificationsList(c)', 'async function dmPrivacyGet(c)');
  const ownDelete = section(worker, 'async function deleteOwn(c)', '/* ---------- moderation helpers ---------- */');
  const privacy = section(worker, 'async function dmPrivacySave(c)', 'async function dmBlocked(db,a,b)');
  assert.ok(avatar.includes("privacy.profile_visibility === 'private'"));
  assert.ok(avatar.includes('viewer.id !== id && !isAdminRole(viewer.role)'));
  assert.ok(avatar.includes("'Cache-Control': 'private, no-store'"));
  assert.ok(card.includes("privacy.profile_visibility === 'private'"));
  assert.ok(card.includes("privacy.show_uni_id ? (u.uni_id || '') : ''"));
  assert.ok(notifications.includes('WHERE user_id=?'));
  assert.ok(notifications.includes('WHERE id=? AND user_id=?'));
  assert.ok(ownDelete.includes('m.user_id !== me.id'));
  assert.ok(privacy.includes('.bind(me.id,show,pv,dp,t)'));
});
check('Registration race reports a taken university ID and cleans its OTP', () => {
  const register = section(worker, 'async function authRegister(', 'async function authVerify(');
  const cleanup = register.indexOf("DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?");
  const duplicate = register.indexOf("SELECT 1 FROM users WHERE uni_id=? AND email<>?", cleanup);
  const error = register.indexOf("throw new HttpError(409, 'uni_id_taken')", duplicate);
  assert.ok(cleanup !== -1 && duplicate > cleanup && error > duplicate);
});
check('Open dispute reports are unique per university-ID hash', () => {
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS idx_uni_id_disputes_open_id/);
  assert.match(schema, /WHERE status IN \('pending','reviewing'\)/);
});

check('Reactions and public reports recheck parent-thread visibility inside their SQL writes', () => {
  const reaction = section(worker, 'async function react(c)', 'async function report(c)');
  const report = section(worker, 'async function report(c)', 'async function deleteOwn(c)');
  assert.ok(reaction.includes('LEFT JOIN messages p ON p.id=m.parent_id'));
  assert.ok(reaction.includes("p.status='approved' AND p.visibility='public'"));
  assert.ok(reaction.includes('WHERE p.id=messages.parent_id AND p.status='));
  assert.ok(report.includes('LEFT JOIN messages p ON p.id=m.parent_id'));
  assert.ok(report.includes("p.status='approved' AND p.visibility='public'"));
  assert.ok(report.includes('INSERT OR IGNORE INTO reports'));
});
check('Public reply listing and quote previews exclude non-public replies', () => {
  const replies = section(worker, 'async function repliesList(c)', 'async function whatsNew(c)');
  const create = section(worker, 'async function createMessage(c, kind)', 'async function react(c)');
  assert.match(replies, /m\.status='approved' AND m\.visibility='public'/);
  assert.match(create, /SELECT id,nick,body FROM messages WHERE id=\? AND parent_id=\? AND status='approved' AND visibility='public'/);
  assert.match(worker, /LEFT JOIN messages q ON q\.id=m\.quote_id AND q\.status='approved' AND q\.visibility='public'/);
});
check('Public report quota uses the atomic D1 rate limiter', () => {
  const report = section(worker, 'async function report(c)', 'async function deleteOwn(c)');
  assert.match(report, /await rate\(c, 'report:' \+ me\.id, LIM\.reportsPerDay, 864e5, 'daily'\)/);
  assert.ok(!report.includes('SELECT COUNT(*) AS n FROM reports'));
});

// Administrative boundaries and sensitive report access are explicit.
check('Content moderation endpoints enforce admin access and bounded state transitions', () => {
  for (const [name, next] of [
    ['adminList', 'async function adminThread(c)'],
    ['adminThread', 'async function adminSummary(c)'],
    ['adminSummary', 'async function adminAct(c)'],
    ['adminAct', 'async function adminReply(c)']
  ]) {
    const start = worker.indexOf('async function ' + name + '(c)');
    const end = worker.indexOf(next, start + 1);
    assert.ok(start >= 0 && end > start, 'missing moderation handler: ' + name);
    assert.match(worker.slice(start, end), /requireAdmin\(c\)/);
  }
  const act = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  assert.match(act, /case 'publish':[\s\S]{0,180}if \(m\.parent_id\) throw new HttpError\(400,\s*'bad'\)/);
  assert.match(act, /if \(isAdminRole\(target\.role\)\) throw new HttpError\(403,\s*'forbidden'\)/);
  assert.match(act, /default: throw new HttpError\(400, 'bad'\)/);
});
check('Deleting a moderated post removes its replies, reactions, and reports together', () => {
  const del = section(worker, 'async function deleteMessage(c, m, auditInfo=null)', '/* ===================== notifications');
  assert.match(del, /DELETE FROM reactions WHERE message_id IN \(SELECT id FROM messages WHERE id=\? OR parent_id=\?\)/);
  assert.match(del, /DELETE FROM reports WHERE message_id IN \(SELECT id FROM messages WHERE id=\? OR parent_id=\?\)/);
  assert.match(del, /DELETE FROM messages WHERE \(id=\? OR parent_id=\?\)/);
  assert.match(del, /await DB\.batch\(st\)/);
});
check('Administrative replies inherit parent visibility and cannot publish into a private thread', () => {
  const reply = section(worker, 'async function adminReply(c)', 'async function adminPost(c)');
  assert.match(reply, /const live = par\.status === 'approved' && par\.visibility === 'public'/);
  assert.match(reply, /SELECT \?[\s\S]*?,'approved',/);
  assert.ok(reply.includes('par.visibility,t,t,me.id,me.id'));
  assert.ok(reply.includes("'msg.reply'"));
  assert.ok(reply.includes('CAST(last_insert_rowid() AS TEXT)'));
  assert.ok(reply.includes('DB.batch(statements)'));
});
check('Admin-created posts and replies are committed with their audit rows', () => {
  const reply = section(worker, 'async function adminReply(c)', 'async function adminPost(c)');
  assert.ok(reply.includes('WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role IN (\'admin\',\'owner\') AND banned=0)'));
  assert.ok(reply.includes("'msg.reply'"));
  assert.ok(reply.includes('CAST(last_insert_rowid() AS TEXT)'));
  assert.ok(reply.includes('DB.batch(statements)'));
  const post = section(worker, 'async function adminPost(c)', '/* ---------- people ---------- */');
  assert.ok(post.includes('WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role IN (\'admin\',\'owner\') AND banned=0)'));
  assert.ok(post.includes("'msg.post'"));
  assert.ok(post.includes('CAST(last_insert_rowid() AS TEXT)'));
  assert.ok(post.includes('DB.batch(['));
  assert.ok(!post.includes("await audit(c, me, 'msg.post'"));
});
check('Only owner can delete user accounts', () => {
  const s = section(worker, 'async function adminDeleteUser(', 'async function adminAdmins(');
  assert.match(s, /if\(me\.role!=='owner'\) throw new HttpError\(403,'owner_only'\)/);
  assert.match(s, /role<>'owner'/);
});
check('Regular admins receive masked dispute identity data', () => {
  const s = section(worker, 'async function adminUniIdDisputes(', 'async function adminUniIdDisputeReview(');
  assert.match(s, /const owner=me\.role==='owner'/);
  assert.match(s, /uniId:owner\?uni_id:'••••'/);
  assert.match(s, /email:owner\?reporter_email:maskEmail\(reporter_email\)/);
});
check('Owner-only report content and security controls reject regular admins', () => {
  const ownerGate = section(worker, 'async function sentinelRequireOwner(c)', 'async function sentinelList(c)');
  assert.ok(ownerGate.includes("u.role !== 'owner'"));
  assert.ok(ownerGate.includes("await sentinelEvent(c, 'admin_action_denied', 'high'"));
  assert.ok(ownerGate.includes("throw new HttpError(403, 'forbidden')"));
  const detail = section(worker, 'async function dmAdminReport(c)', 'async function dmCleanupTick(');
  assert.ok(detail.includes('await sentinelRequireOwner(c)'));
  const securityList = section(worker, 'async function sentinelList(c)', 'async function sentinelReview(c)');
  const securityReview = section(worker, 'async function sentinelReview(c)', 'async function audit(c, u, action');
  assert.ok(securityList.includes('await sentinelRequireOwner(c)'));
  assert.ok(securityReview.includes('await sentinelRequireOwner(c)'));
  const adminGate = section(worker, 'async function requireAdmin(c)', '/* ===================== security sentinel');
  assert.ok(adminGate.includes('isAdminRole(u.role)'));
  assert.ok(adminGate.includes("throw new HttpError(403, 'forbidden')"));
});
check('DM report review transitions match the schema default open status', () => {
  const schema = section(worker, 'async function dmReport(c)', 'async function dmAdminReports(c)');
  const review = section(worker, 'async function dmAdminReviewReport(c)', 'async function dmAdminReport(c)');
  assert.ok(schema.includes("INSERT INTO dm_reports"));
  assert.match(review, /status==='reviewing' \? "status='open'" : "status IN \('open','reviewing'\)"/);
  assert.ok(!review.includes("status='pending'"));
});
check('Sensitive DM report content is owner-only and audited before return', () => {
  const s = section(worker, 'async function dmAdminReport(', 'async function dmCleanupTick(');
  assert.match(s, /sentinelRequireOwner\(c\)/);
  assert.match(s, /await auditRequired\(c,me,'dm\.report\.view'/);
  assert.ok(s.indexOf('await auditRequired') < s.indexOf('return c.send'));
});
check('DM admin report list exposes no reporter or conversation identifiers and UI only offers legal transitions', () => {
  const list = section(worker, 'async function dmAdminReports(c)', 'async function dmAdminReviewReport(c)');
  assert.ok(list.includes('SELECT id,reason,status,created_at,(message_id IS NOT NULL) AS has_message'));
  assert.ok(!list.includes('reporter_user_id'));
  assert.ok(!list.includes('conversation_id'));
  const ui = section(admin, 'async function tDmReports()', '/* ================= owner security sentinel');
  assert.ok(ui.includes("r.status === 'open'"));
  assert.ok(ui.includes("r.status === 'reviewing'"));
  assert.ok(ui.includes("تم إغلاق البلاغ ولا يمكن تغيير حالته"));
  assert.ok(!ui.includes('r.reporter_user_id'));
  assert.ok(!ui.includes('r.conversation_id'));
  assert.ok(!ui.includes("['open','مفتوح']"));
});
check('DM report status changes and audit records commit atomically', () => {
  const s = section(worker, 'async function dmAdminReviewReport(c)', 'async function dmAdminReport(c)');
  assert.ok(s.includes('const results=await c.env.DB.batch(['));
  assert.ok(s.includes("INSERT INTO audit (user_id,action,target,meta,created_at) SELECT"));
  assert.ok(s.includes("WHERE changes()=1 AND EXISTS (SELECT 1 FROM dm_reports WHERE id=? AND status=? AND reviewed_by=? AND reviewed_at=?)"));
  assert.ok(s.includes("if(!results[1]?.meta?.changes) throw new HttpError(500,'audit_failed')"));
  assert.ok(!s.includes("await audit(c,me,'dm.report.review'"));
});
check('OAuth callback binds and atomically consumes browser state', () => {
  const s = section(worker, 'async function oauthCallback(', '/* ===================== pr');
  assert.match(s, /safeEq\(state, oauthCookieValue\(c, provider\)\)/);
  assert.match(s, /DELETE FROM oauth_states[\s\S]{0,160}RETURNING next,created_at/);
});


check('Push subscriptions accept only known push-service hosts and sender revalidates stored endpoints', () => {
  assert.ok(worker.includes('function validPushEndpoint(value)'));
  for (const host of ['fcm.googleapis.com', 'fcmregistrations.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', '.notify.windows.com']) assert.ok(worker.includes(host));
  const sender = section(worker, 'async function sendOnePush(', '/* ---- who gets a job ---- */');
  assert.ok(sender.includes("if (!validPushEndpoint(sub && sub.endpoint)) return 'gone'"));
  const subscribe = section(worker, 'async function pushSubscribe(', 'async function pushUnsubscribe(');
  assert.ok(subscribe.includes('!validPushEndpoint(s.endpoint)'));
});
check('OAuth avatar imports are restricted to provider hosts and cannot follow redirects', () => {
  assert.ok(worker.includes('function trustedAvatarUrl(provider, value)'));
  assert.ok(worker.includes("? ['googleusercontent.com']"));
  assert.ok(worker.includes("? ['fbcdn.net', 'fbsbx.com']"));
  assert.ok(worker.includes("? ['avatars.githubusercontent.com']"));
  assert.ok(worker.includes("redirect: 'manual'"));
  const importer = section(worker, 'async function importAvatar(', 'async function oauthProfile(');
  assert.ok(!importer.includes("redirect: 'follow'"));
  assert.ok(worker.includes('trustedAvatarUrl(provider, p.picture)'));
  assert.ok(worker.includes('async function importAvatar(c, userId, provider, url)'));
});
check('Facebook email is independently verified before identity linking', () => {
  const profile = section(worker, 'async function oauthProfile(', 'async function oauthUser(');
  assert.match(profile, /emailVerified: false/);
  const callback = section(worker, 'async function oauthCallback(', '/* ===================== pr');
  assert.ok(callback.includes("provider === 'facebook'"));
  assert.ok(callback.includes('INSERT INTO oauth_pending'));
  assert.ok(callback.includes('sendOtp(c, p.email, purpose'));
  assert.ok(callback.includes('facebook_verify='));
  const verify = section(worker, 'async function oauthFacebookVerify(', 'async function oauthCallback(');
  assert.ok(verify.includes('checkOtp(c, pending.email'));
  assert.ok(verify.includes("DELETE FROM oauth_pending WHERE token_hash=? AND provider='facebook' AND expires_at>? RETURNING provider_id,email,name,picture,next"));
  assert.ok(verify.includes("identityBanned(c, 'email', claimed.email)"));
  assert.ok(verify.includes("oauthUser(c, 'facebook', profile)"));
  assert.match(schema, /CREATE TABLE IF NOT EXISTS oauth_pending/);
  assert.ok(schema.includes('CREATE INDEX IF NOT EXISTS idx_oauth_pending_expiry ON oauth_pending(expires_at)'));
  assert.ok(account.includes('/api/auth/facebook/verify'));
  assert.ok(account.includes('/api/auth/facebook/resend'));
  const start = account.indexOf("const h = new URLSearchParams(location.hash.slice(1))");
  const clean = account.indexOf("history.replaceState(null, '', location.pathname + location.search)", start);
  const next = account.indexOf("if (h.get('next')) S.next", start);
  const verifyMode = account.indexOf("if (h.get('facebook_verify'))", start);
  assert.ok(start !== -1 && clean > start && next > clean && verifyMode > next, 'OAuth fragment must be cleaned and next validated before showing Facebook OTP');
  assert.ok(account.includes("if (e.code === 'otp_wait' && e.data.wait) startCountdown(e.data.wait)"));
  assert.ok(account.includes("location.href = S.next || 'index.html'"));
  assert.equal((account.match(/e_oauth_pending:/g) || []).length, 2, 'Facebook invalid-pending error must be translated in Arabic and English');
});
check('Queued push jobs revalidate account ownership and category preferences at delivery time', () => {
  const delivery = section(worker, 'async function processChunk(env, jobId, ids)', '/* creates the job and fans it out');
  assert.ok(delivery.includes('const { sql, params } = audienceSql(job)'));
  assert.ok(delivery.includes('WHERE id IN (${ph}) AND ${sql}'));
  assert.ok(delivery.includes('.bind(...ids, ...params)'));
  assert.ok(delivery.indexOf('audienceSql(job)') < delivery.indexOf('SELECT * FROM push_subs'));
  const globalLogout = section(worker, 'async function authLogoutAll(', 'async function authExchange(');
  assert.ok(globalLogout.includes('DELETE FROM push_subs WHERE user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)'));
  const passwordReset = section(worker, 'async function authReset(', 'async function authLogout(');
  assert.ok(passwordReset.includes('DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)'));
  assert.ok(delivery.includes('failed += ids.length - subs.length'));
  const audience = section(worker, 'function audienceSql(job)', 'async function processChunk(env, jobId, ids)');
  assert.ok(audience.includes("job.topic === 'dm' ? 'dm_enabled'"));
  assert.ok(audience.includes("job.topic === 'replies' ? 'wall_enabled'"));
  assert.ok(audience.includes("'news_drive_enabled'"));
  assert.ok(audience.includes('np.${preferenceColumn}=0'));
  assert.ok(audience.includes('AND NOT EXISTS'));
});
check('Push subscription ownership is enforced for registration, settings and removal', () => {
  const subscribe = section(worker, 'async function pushSubscribe(', 'async function pushUnsubscribe(');
  assert.ok(subscribe.includes('user_id=COALESCE(excluded.user_id,push_subs.user_id)'));
  assert.ok(subscribe.includes('push_subs.user_id IS NULL OR push_subs.user_id=excluded.user_id'));
  assert.ok(subscribe.includes('const topicsProvided = Array.isArray(b.topics)'));
  assert.ok(subscribe.includes('topics=CASE WHEN ?=1 THEN excluded.topics ELSE push_subs.topics END'));
  assert.ok(subscribe.includes('topicsProvided ? 1 : 0'));
  assert.ok(subscribe.includes("throw new HttpError(409, 'push_owner')"));
  const unsubscribe = section(worker, 'async function pushUnsubscribe(', 'async function pushTopics(');
  assert.ok(unsubscribe.includes('const me = await authUser(c)'));
  assert.ok(unsubscribe.includes('DELETE FROM push_subs WHERE endpoint=? AND (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?))'));
  const topics = section(worker, 'async function pushTopics(', 'async function pushTest(');
  assert.ok(topics.includes('const me = await authUser(c)'));
  assert.ok(topics.includes('WHERE endpoint=? AND user_id=?'));
  assert.ok(topics.includes("throw new HttpError(404, 'push_notfound')"));
  assert.ok(core.includes('await push.disable().catch(() => {}); try { await api(\'/api/auth/logout\')'));
});
check('Single-device logout and expired sessions clean only that device push ownership', () => {
  const logout = section(worker, 'async function authLogout(', 'async function authLogoutAll(');
  assert.ok(logout.includes('SELECT user_id FROM sessions WHERE token_hash=?'));
  assert.ok(logout.includes('SELECT device_id FROM session_device_links WHERE session_hash=?'));
  assert.ok(logout.includes('active.token_hash<>? AND active.expires_at>?'));
  assert.ok(logout.includes('DELETE FROM push_subs WHERE endpoint=? AND user_id=?'));
  assert.ok(logout.indexOf('DELETE FROM push_subs') < logout.indexOf('DELETE FROM sessions'));
  const auth = section(worker, 'async function authUser(', 'async function requireAdmin(');
  assert.ok(auth.includes('s.expires_at<=?'));
  assert.ok(auth.includes('NOT EXISTS (SELECT 1 FROM sessions s JOIN session_device_links'));
  const subscribe = section(worker, 'async function pushSubscribe(', 'async function pushUnsubscribe(');
  assert.ok(subscribe.includes('linked ? me.id : null'));
  assert.ok(account.includes("await E.push.disable().catch(() => {}); try { await E.api('/api/auth/logout')"));
});
check('Global logout revokes sessions, trusted devices and account-owned push delivery', () => {
  const logoutAll = section(worker, 'async function authLogoutAll(', 'async function authExchange(');
  assert.ok(logoutAll.includes('DELETE FROM sessions WHERE user_id=?'));
  assert.ok(logoutAll.includes('UPDATE trusted_devices SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL'));
  assert.ok(logoutAll.includes("UPDATE auth_challenges SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL"));
  assert.ok(logoutAll.includes('DELETE FROM login_codes WHERE user_id=?'));
  assert.ok(logoutAll.includes('DELETE FROM push_subs WHERE user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)'));
  assert.ok(logoutAll.indexOf('DELETE FROM sessions') < logoutAll.indexOf('DELETE FROM push_subs'));
  // The exact endpoint-linked cleanup query above intentionally does not depend on device revocation ordering.
});

check('Trusted-device revocation also removes only its linked push subscription', () => {
  const revoke = section(worker, 'async function authDeviceRevoke(', 'async function authComplete(');
  assert.ok(revoke.includes('DELETE FROM sessions WHERE token_hash IN (SELECT session_hash FROM session_device_links WHERE device_id=?)'));
  assert.ok(revoke.includes('DELETE FROM push_subs WHERE endpoint IN (SELECT endpoint FROM push_device_links WHERE device_id=?)'));
  assert.ok(revoke.includes('WHERE id=? AND user_id=?'));
  const subscribe = section(worker, 'async function pushSubscribe(', 'async function pushUnsubscribe(');
  assert.ok(subscribe.includes('JOIN session_device_links l ON l.session_hash=s.token_hash'));
  assert.ok(subscribe.includes('INSERT INTO push_device_links'));
  assert.ok(subscribe.includes("throw new HttpError(409, 'push_device_owner')"));
  assert.ok(schema.includes('CREATE TABLE IF NOT EXISTS push_device_links'));
  assert.ok(schema.includes('endpoint TEXT PRIMARY KEY REFERENCES push_subs(endpoint) ON DELETE CASCADE'));
  assert.ok(schema.includes('device_id INTEGER NOT NULL REFERENCES trusted_devices(id) ON DELETE CASCADE'));
});

check('Password resets and account bans remove all account-linked push subscriptions', () => {
  const uniReset = section(worker, 'async function authResetByUni(', 'async function authReset(');
  const emailReset = section(worker, 'async function authReset(', 'async function authLogout(');
  assert.ok(uniReset.includes('DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)'));
  assert.ok(emailReset.includes('DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND EXISTS (SELECT 1 FROM users WHERE id=? AND pass_hash=? AND banned=0)'));
  assert.ok(worker.includes("DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND '+banGuard.sql"));
  assert.ok(worker.includes("DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND '+mutationGuard.sql"));
});
check('All inline scripts in edited HTML pages parse', () => {
  for (const [name, html] of Object.entries({ chat, account, admin, disputePage })) {
    const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
    for (const [i, match] of blocks.entries()) {
      if (match[1].trim()) new vm.Script(match[1], { filename: name + '#script-' + i });
    }
  }
});


check('DM account deletion cascades erase linked report evidence', () => {
  const reports = section(schema, 'CREATE TABLE IF NOT EXISTS dm_reports', '-- Identity bans');
  const conversations = section(schema, 'CREATE TABLE IF NOT EXISTS dm_conversations', 'CREATE TABLE IF NOT EXISTS dm_members');
  const messages = section(schema, 'CREATE TABLE IF NOT EXISTS dm_messages', 'CREATE TABLE IF NOT EXISTS dm_message_reactions');
  assert.match(reports, /conversation_id INTEGER NOT NULL REFERENCES dm_conversations\(id\) ON DELETE CASCADE/);
  assert.match(reports, /reporter_user_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(reports, /message_id INTEGER REFERENCES dm_messages\(id\) ON DELETE SET NULL/);
  assert.match(reports, /reviewed_by INTEGER REFERENCES users\(id\) ON DELETE SET NULL/);
  assert.match(conversations, /user_low_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(conversations, /user_high_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(messages, /conversation_id INTEGER NOT NULL REFERENCES dm_conversations\(id\) ON DELETE CASCADE/);
  assert.match(messages, /sender_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  const selfDelete = section(worker, 'async function meDelete(c)', 'async function userCard(c)');
  const ownerDelete = section(worker, 'async function adminDeleteUser(c)', 'async function adminAdmins(c)');
  assert.ok(selfDelete.includes("DELETE FROM users WHERE id=? AND role<>'owner' AND banned=0"));
  assert.ok(selfDelete.includes('eligible="EXISTS (SELECT 1 FROM users WHERE id=? AND role<>\'owner\' AND banned=0)"'));
  assert.ok((selfDelete.split('AND ${eligible}').length-1)+(selfDelete.split("AND '+eligible").length-1)+(selfDelete.split('AND "+eligible').length-1)>=12, 'every cleanup statement must re-check the account state');
  assert.ok(selfDelete.includes("'user.delete.self'"));
  assert.ok(selfDelete.includes("const deleted=results[results.length-2],auditResult=results[results.length-1]"));
  assert.ok(selfDelete.includes("deleted.meta.changes!==1"));
  assert.ok(selfDelete.includes("auditResult.meta.changes!==1"));
  assert.ok(ownerDelete.includes('DELETE FROM users WHERE id=? AND "+both'));
  for (const deletion of [selfDelete, ownerDelete]) {
    assert.ok(deletion.includes('DELETE FROM otps WHERE (email=? OR email IN (SELECT email FROM pending_registrations WHERE uni_id=?))'));
    assert.ok(deletion.includes('DELETE FROM oauth_pending WHERE email=?'));
    assert.ok(deletion.includes('DELETE FROM pending_registrations WHERE (email=? OR uni_id=?)'));
    assert.ok(deletion.indexOf('DELETE FROM otps') < deletion.indexOf('DELETE FROM users'));
    assert.ok(deletion.indexOf('DELETE FROM oauth_pending') < deletion.indexOf('DELETE FROM users'));
    assert.ok(deletion.indexOf('DELETE FROM pending_registrations') < deletion.indexOf('DELETE FROM users'));
  }
  assert.match(selfDelete, /DELETE FROM push_subs WHERE \(user_id=\? OR endpoint IN \(SELECT p\.endpoint FROM push_device_links p JOIN trusted_devices td ON td\.id=p\.device_id WHERE td\.user_id=\?\)\)/);
  assert.match(ownerDelete, /DELETE FROM push_subs WHERE \(user_id=\? OR endpoint IN \(SELECT p\.endpoint FROM push_device_links p JOIN trusted_devices td ON td\.id=p\.device_id WHERE td\.user_id=\?\)\)/);
  assert.ok(!selfDelete.includes('INSERT INTO dm_reports') && !ownerDelete.includes('INSERT INTO dm_reports'));
});


check('Private profile avatars require the owner or an admin and are never shared-cacheable', () => {
  const avatar = section(worker, 'async function avatarGet(c)', 'async function meDelete(c)');
  assert.ok(avatar.includes("SELECT id,banned FROM users WHERE id=?"));
  assert.ok(avatar.includes("SELECT profile_visibility FROM user_privacy_settings WHERE user_id=?"));
  assert.ok(avatar.includes("if (privacy && privacy.profile_visibility === 'private')"));
  assert.ok(avatar.includes('const viewer = await authUser(c, false)'));
  assert.ok(avatar.includes("viewer.id !== id && !isAdminRole(viewer.role)"));
  assert.ok(avatar.includes("'Cache-Control': 'private, no-store'"));
  assert.ok(!avatar.includes('max-age=31536000'));
  assert.ok(avatar.indexOf('profile_visibility') < avatar.indexOf("SELECT mime,data FROM avatars"));
});
check('Expired DM cleanup removes associated message notifications atomically', () => {
  const cleanup = section(worker, 'async function dmCleanupTick(env)', '/* ===================== router ===================== */');
  const notificationDelete = cleanup.indexOf("DELETE FROM notifications WHERE kind='dm_message'");
  const messageDelete = cleanup.indexOf('DELETE FROM dm_messages WHERE expires_at IS NOT NULL AND expires_at<=?');
  assert.ok(cleanup.includes('await env.DB.batch(['));
  const stale = cleanup.indexOf('DELETE FROM notifications AS n');
  assert.ok(stale >= 0 && stale < notificationDelete);
  assert.ok(cleanup.includes("n.kind='dm_request' AND dc.status='request' AND mine.state='pending'"));
  assert.ok(cleanup.includes("n.kind='dm_accepted' AND dc.status='accepted' AND mine.state='accepted'"));
  assert.ok(cleanup.includes("n.kind='dm_rejected' AND dc.status='rejected' AND mine.state='rejected'"));
  assert.ok(cleanup.includes("m.conversation_id=dc.id AND m.deleted_at IS NULL"));
  assert.ok(cleanup.includes('JOIN user_blocks ub'));
  assert.ok(notificationDelete >= 0 && messageDelete > notificationDelete);
  assert.match(cleanup, /json_valid\(payload_json\)/);
  assert.match(cleanup, /json_extract\(payload_json,'\$\.messageId'\)/);
  const reactions = section(schema, 'CREATE TABLE IF NOT EXISTS dm_message_reactions', 'CREATE TABLE IF NOT EXISTS user_blocks');
  assert.match(reactions, /message_id INTEGER NOT NULL REFERENCES dm_messages\(id\) ON DELETE CASCADE/);
  const reports = section(schema, 'CREATE TABLE IF NOT EXISTS dm_reports', '-- Identity bans');
  assert.match(reports, /message_id INTEGER REFERENCES dm_messages\(id\) ON DELETE SET NULL/);
  assert.match(reports, /snapshot_json TEXT NOT NULL/);
});


check('DM lifecycle removes obsolete alerts when requests end, users block, or accounts are deleted', () => {
  const respond = section(worker, 'async function dmRespond(c)', 'async function dmConversations(c)');
  assert.ok(respond.includes("kind='dm_request'"));
  assert.ok(respond.includes("json_extract(payload_json,'$.conversationId')"));
  const block = section(worker, 'async function dmBlock(c)', 'async function dmReport(c)');
  assert.ok(block.includes("kind IN ('dm_request','dm_accepted','dm_rejected','dm_message')"));
  assert.ok(block.includes("DELETE FROM notifications"));
  const selfDelete = section(worker, 'async function meDelete(c)', 'async function userCard(c)');
  const ownerDelete = section(worker, 'async function adminDeleteUser(c)', 'async function adminAdmins(c)');
  assert.ok(selfDelete.includes('surviving participants'));
  assert.ok(ownerDelete.includes('surviving participants'));
  assert.ok(selfDelete.includes("json_extract(payload_json,'$.conversationId')"));
  assert.ok(ownerDelete.includes("json_extract(payload_json,'$.conversationId')"));
});


check('Sensitive admin review decisions and their audit rows are atomic', () => {
  const appeal = section(worker, 'async function adminAppealReview(c)', 'async function notificationsList(c)');
  assert.ok(appeal.includes('await c.env.DB.batch(statements)'));
  assert.ok(appeal.includes("INSERT INTO audit"));
  assert.ok(appeal.includes("WHERE changes()=1"));
  assert.ok(appeal.includes("throw new HttpError(500,'audit_failed')"));
  assert.ok(appeal.includes("status='pending' AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN ('admin','owner') AND banned=0)"));
  assert.ok(appeal.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN ('admin','owner') AND banned=0)"));
  assert.ok(appeal.includes('values:[id,me.id,me.id]'));
  const moderation = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  assert.ok(moderation.includes("status=? AND visibility='private' AND EXISTS"));
  assert.ok(moderation.includes("setStatus(c, m, 'hidden', auditInfo('hide'))"));
  const dmReview = section(worker, 'async function dmAdminReviewReport(c)', 'async function dmAdminReport(c)');
  assert.ok(dmReview.includes("role IN ('admin','owner') AND banned=0"));
  assert.ok(dmReview.includes("INSERT INTO audit"));
  assert.ok(dmReview.includes("WHERE changes()=1"));
  const dispute = section(worker, 'async function adminUniIdDisputeReview(c)', 'async function authForgotByUni(c)');
  assert.ok(dispute.includes('await c.env.DB.batch(['));
  assert.ok(dispute.includes("INSERT INTO audit"));
  assert.ok(dispute.includes("WHERE changes()=1"));
  assert.ok(dispute.includes("throw new HttpError(500,'audit_failed')"));
  const security = section(worker, 'async function sentinelReview(c)', 'async function audit(c, u, action, target, meta)');
  assert.ok(security.includes('await c.env.DB.batch(['));
  assert.ok(security.includes("INSERT INTO audit"));
  assert.ok(security.includes("WHERE changes()=1"));
  assert.ok(security.includes("throw new HttpError(500,'audit_failed')"));
});


check('Staging authorization E2E is pinned to the isolated Worker and refuses production', () => {
  assert.ok(stagingE2e.includes("parsedBase.protocol, 'https:'"));
  assert.ok(stagingE2e.includes("parsedBase.hostname, 'eru-student-hub-api-staging-qa.abdoaali167.workers.dev'"));
  assert.ok(stagingE2e.includes("parsedBase.pathname, '/'"));
  assert.ok(stagingE2e.includes("parsedBase.search, ''"));
  assert.ok(stagingE2e.includes("parsedBase.hash, ''"));
  assert.ok(stagingE2e.includes("assert.notEqual(adminToken, ownerToken"));
  assert.ok(stagingE2e.includes("assert.ok(adminToken && ownerToken"));
});
check('Staging authorization E2E covers the intended Owner/Admin role matrix without moderation mutations', () => {
  for (const route of [
    '/api/admin/dm/reports', '/api/admin/dm/report',
    '/api/admin/security/events', '/api/admin/uni-id/disputes',
    '/api/admin/appeals'
  ]) assert.ok(stagingE2e.includes(route), `missing E2E route: ${route}`);
  for (const assertion of [
    "assert.equal(r.status, 401)", "assert.equal(r.status, 403)",
    "assert.equal(r.status, 200)", "assert.ok(Array.isArray(r.data.reports))",
    "assert.ok(Array.isArray(r.data.events))", "assert.ok(Array.isArray(r.data.disputes))",
    "assert.ok(Array.isArray(r.data.appeals))", "reporter_email",
    "uni_id", "snapshot"
  ]) assert.ok(stagingE2e.includes(assertion), `missing E2E assertion: ${assertion}`);
  assert.ok(!stagingE2e.includes('/api/admin/dm/report/review'));
  assert.ok(!stagingE2e.includes('/api/admin/appeals/review'));
  assert.ok(!stagingE2e.includes('/api/admin/uni-id/dispute/review'));
  assert.ok(!stagingE2e.includes('/api/admin/security/review'));
  assert.ok(stagingE2e.includes('No moderation state was changed'));
});
check('Staging authorization E2E secrets are scoped to a manual staging-only workflow', () => {
  assert.ok(stagingWorkflow.includes('workflow_dispatch:'));
  assert.ok(stagingWorkflow.includes('environment: staging'));
  assert.ok(stagingWorkflow.includes('vars.ERU_E2E_BASE_URL'));
  assert.ok(stagingWorkflow.includes('secrets.ERU_E2E_ADMIN_TOKEN'));
  assert.ok(stagingWorkflow.includes('secrets.ERU_E2E_OWNER_TOKEN'));
  assert.ok(stagingWorkflow.includes('node worker/staging-authz-e2e.mjs'));
});


check('New-device verification is bound to a one-time browser challenge and trusted-device token', () => {
  const begin = section(worker, 'async function beginDeviceChallenge(c, u)', 'async function authForgot(c)');
  assert.ok(begin.includes("purpose,attempts,expires_at,created_at"));
  assert.ok(begin.includes("'new_device'"));
  assert.ok(begin.includes('device_token_hash'));
  assert.ok(begin.includes('signals.uaHash'));
  assert.ok(begin.includes('t + 10 * 60e3'));
  assert.ok(begin.includes("WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0)"));
  const verify = section(worker, 'async function authDeviceVerify(c)', 'async function authDeviceResend(c)');
  assert.ok(verify.includes("purpose='new_device' AND consumed_at IS NULL AND expires_at>?"));
  assert.ok(verify.includes('safeEq(await sha256hex(ticket), ch.device_token_hash)'));
  assert.ok(verify.includes('safeEq(ch.ua_hash, signals.uaHash)'));
  assert.ok(verify.includes("email=? AND purpose=? AND code_hash=? AND expires_at>?"));
  assert.ok(verify.includes('UPDATE auth_challenges SET consumed_at=?'));
  assert.ok(verify.includes('WHERE EXISTS (SELECT 1 FROM auth_challenges WHERE id=? AND consumed_at=?)'));
  assert.ok(verify.includes('AND EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0)'));
  assert.ok(verify.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(verify.includes("identityBanned(c, 'university_id', u.uni_id)"));
  assert.ok(verify.includes("identifier_type='email'") && verify.includes("identifier_type='university_id'"));
  const resend = section(worker, 'async function authDeviceResend(c)', 'async function authDevices(c)');
  assert.ok(resend.includes("identityBanned(c, 'email', u.email)"));
  assert.ok(resend.includes("identityBanned(c, 'university_id', u.uni_id)"));
  assert.ok(resend.includes("'new_device:' + ch.challenge_hash"));
  assert.ok(verify.includes("sessionReply(c, u, { deviceTrusted: true }, ticket, trusted.id)"));
  const trusted = section(worker, 'async function trustedDevice(c, userId, rawToken)', 'let DUMMY_HASH');
  assert.ok(trusted.includes('user_id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>?'));
  assert.ok(trusted.includes('safeEq(row.ua_hash, signals.uaHash)'));
});
check('Trusted-device inventory exposes no raw device token, IP address or user-agent', () => {
  const inventory = section(worker, 'async function authDevices(c)', 'async function authDeviceRevoke(c)');
  assert.ok(inventory.includes('SELECT id,label,first_seen,last_seen,expires_at,revoked_at'));
  assert.ok(!inventory.includes('token_hash'));
  assert.ok(!inventory.includes('first_ip_hash'));
  assert.match(inventory, /CASE WHEN last_ip_hash IS NULL THEN 0 ELSE 1 END AS has_recent_network/);
  assert.ok(!inventory.includes('ua_hash'));
});


check('OAuth linking requires verified provider email and never falls through from a stale provider identity', () => {
  const oauth = section(worker, 'async function oauthUser(c, provider, p)', 'async function oauthFacebookResend(c)');
  assert.ok(oauth.includes("p.emailVerified !== true"));
  assert.ok(oauth.includes("SELECT user_id FROM identities WHERE provider=? AND provider_id=?"));
  assert.ok(oauth.includes("if (ident && !u) throw new HttpError(403, 'noemail')"));
  assert.ok(oauth.includes("if (!linked || linked.user_id !== u.id) throw new HttpError(409, 'identity_conflict')"));
  assert.ok(oauth.includes("if (!u || u.email.toLowerCase() !== p.email) throw new HttpError(409, 'identity_conflict')"));
});
check('OAuth authorization state and login codes are browser-bound and one-time', () => {
  const start = section(worker, 'async function oauthStart(c, provider)', 'function trustedAvatarUrl(');
  const callback = section(worker, 'async function oauthCallback(c, provider)', '/* ===================== profile, avatars');
  const exchange = section(worker, 'async function authExchange(c)', '/* first login with Google / GitHub');
  assert.ok(start.includes('oauthCookieName(provider)'));
  assert.ok(callback.includes('safeEq(state, oauthCookieValue(c, provider))'));
  assert.ok(callback.includes('DELETE FROM oauth_states'));
  assert.ok(callback.includes('RETURNING next,created_at'));
  assert.ok(exchange.includes('DELETE FROM login_codes WHERE code_hash=? AND expires_at>? RETURNING user_id'));
});
check('Facebook OAuth requires mailbox OTP and does not resend to banned email identities', () => {
  const callback = section(worker, 'async function oauthCallback(c, provider)', '/* ===================== profile, avatars');
  const verify = section(worker, 'async function oauthFacebookVerify(c)', 'async function oauthCallback(c, provider)');
  const resend = section(worker, 'async function oauthFacebookResend(c)', '/* ===================== profile, avatars');
  assert.ok(callback.includes("sendOtp(c, p.email, purpose, p.name)"));
  assert.ok(verify.includes("checkOtp(c, pending.email, 'oauth_facebook:' + tokenHash, code)"));
  assert.ok(verify.includes("DELETE FROM oauth_pending WHERE token_hash=? AND provider='facebook' AND expires_at>? RETURNING"));
  assert.ok(resend.includes("identityBanned(c, 'email', pending.email)"));
});
check('OAuth account creation and identity linking recheck email bans inside SQL writes', () => {
  const oauthUser = section(worker, 'async function oauthUser(c, provider, p)', 'async function oauthFacebookResend(c)');
  assert.ok(oauthUser.includes("identifier_type='email'"));
  assert.ok(oauthUser.includes('identifier_hash=?'));
  assert.ok(oauthUser.includes('AND active=1'));
  assert.ok(oauthUser.includes('WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND banned=0)'));
  assert.ok(oauthUser.includes("identityBanned(c, 'university_id', u.uni_id)"));
  assert.ok(oauthUser.includes("identifier_type='university_id'"));
  assert.ok(oauthUser.includes('const uniHash = u.uni_id ? await identityHash(c, \'university_id\', u.uni_id) : null'));
  assert.ok(oauthUser.includes('(? IS NULL OR NOT EXISTS (SELECT 1 FROM identity_bans WHERE identifier_type=\'university_id\''));
  assert.ok(oauthUser.includes('FROM users WHERE email=? AND banned=0'));
});
check('Account bans are enforced across registration, password login and OAuth identity', () => {
  const identity = section(worker, 'async function identityBanned(c,type,value)', 'async function identityBanSetStatements(c,u,actor,guard=null)');
  assert.ok(identity.includes("identifier_type=? AND identifier_hash=? AND active=1"));
  const banSet = section(worker, 'async function identityBanSetStatements(c,u,actor,guard=null)', 'async function identityBanClearStatements(c,u,guard=null)');
  assert.ok(banSet.includes("'account_ban'"));
  const banClear = section(worker, 'async function identityBanClearStatements(c,u,guard=null)', '/* ---------- endpoints ---------- */');
  assert.ok(banClear.includes("reason='account_ban'"));
  const register = section(worker, 'async function authRegister(c)', 'async function authVerify(c)');
  assert.ok(register.includes("identityBanned(c, 'email', email)"));
  assert.ok(register.includes("identityBanned(c, 'university_id', uni)"));
  const login = section(worker, 'async function authLogin(c)', 'async function beginDeviceChallenge(c, u)');
  assert.ok(login.includes("if (u.banned || await identityBanned(c, 'email', u.email) || await identityBanned(c, 'university_id', u.uni_id))"));
  assert.ok(login.includes("throw new HttpError(403, 'banned')"));
  const oauth = section(worker, 'async function oauthCallback(c, provider)', 'async function meGet(c)');
  assert.ok(oauth.includes("identityBanned(c, 'email', p.email)"));
  assert.ok(oauth.includes("return fail('banned')"));
});
check('Account ban atomically revokes sessions, trusted devices, challenges and private push ownership', () => {
  const act = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  const ban = act.slice(act.indexOf("case 'ban':"), act.indexOf("default:"));
  assert.ok(ban.includes('identityBanSetStatements(c,target,me,banGuard)'));
  assert.ok(ban.includes('DELETE FROM sessions'));
  assert.ok(ban.includes('UPDATE trusted_devices SET revoked_at'));
  assert.ok(ban.includes('UPDATE auth_challenges SET consumed_at'));
  assert.ok(ban.includes("DELETE FROM push_subs WHERE (user_id=? OR endpoint IN (SELECT p.endpoint FROM push_device_links p JOIN trusted_devices td ON td.id=p.device_id WHERE td.user_id=?)) AND '+banGuard.sql"));
  assert.ok(ban.includes('.bind(target.id,target.id,...banGuard.values)'));
  assert.ok(ban.includes('results[0].meta.changes!==1'));
  assert.ok(ban.includes("UPDATE dm_conversations SET status='blocked'"));
  assert.ok(ban.includes("UPDATE dm_members SET state='left'"));
  assert.ok(ban.includes("DELETE FROM dm_messages WHERE expires_at IS NULL"));
  assert.ok(ban.includes("DELETE FROM notifications"));
});
check('Appeal approval is single-use, audited and only clears account-ban identity hashes', () => {
  const review = section(worker, 'async function adminAppealReview(c)', 'async function notificationsList(c)');
  assert.ok(review.includes("WHERE id=? AND status='pending'"));
  assert.ok(review.includes("WHERE changes()=1 AND EXISTS"));
  assert.ok(review.includes("status='approved' AND reviewed_by=?"));
  assert.ok(review.includes("UPDATE users SET banned=0"));
  assert.ok(review.includes("reason<>'account_ban'"));
  assert.ok(review.includes("expires_at IS NULL OR expires_at>?"));
  assert.ok(review.includes("identifier_type='email' AND identifier_hash=?"));
  assert.ok(review.includes("identifier_type='university_id' AND identifier_hash=?"));
  assert.ok(review.includes("const independentBanSql="));
  assert.ok(review.includes("AND "+'"+independentBanSql'));
  assert.ok(review.includes("ban.appeal.'+status"));
  assert.ok(review.includes("if(!results[1]||!results[1].meta||results[1].meta.changes!==1)"));
});


check('Account bans, unbans and role changes require an audit insert in the same D1 batch', () => {
  const act = section(worker, 'async function adminUserAct(c)', 'async function adminDeleteUser(c)');
  for (const [action, auditAction, predicate] of [
    ['ban', 'user.ban', 'banned=1'],
    ['unban', 'user.unban', 'banned=0'],
    ['promote', 'user.promote', "role='admin'"],
    ['demote', 'user.demote', "role='user'"]
  ]) {
    const start = act.indexOf("case '" + action + "':");
    const next = act.indexOf("case '", start + 6);
    const block = act.slice(start, next < 0 ? act.length : next);
    assert.ok(block.includes('DB.batch(['), action + ' must use a D1 batch');
    assert.ok(block.includes("'" + auditAction + "'"), action + ' audit action missing');
    assert.ok(block.includes('WHERE changes()=1'), action + ' audit must follow winning transition');
    assert.ok(block.includes(predicate), action + ' audit must verify resulting state');
    assert.match(block, /throw new HttpError\(500,\s*'audit_failed'\)/, action + ' must fail if audit insert is missing');
    if (action === 'ban') {
      assert.ok(block.includes("UPDATE dm_conversations SET status='blocked'"));
      assert.ok(block.includes("UPDATE dm_members SET state='left'"));
      assert.ok(block.includes("DELETE FROM notifications"));
    }
    if (action === 'unban') {
      assert.ok(block.includes('identityBanClearStatements(c,u,mutationGuard)'));
      assert.ok(!block.includes('INSERT INTO sessions'));
      assert.ok(!block.includes('INSERT INTO trusted_devices'));
      assert.ok(!block.includes('INSERT INTO push_subs'));
      assert.ok(!block.includes("SET status='accepted'"));
    }
  }
});
check('Owner bootstrap and invited-admin role activation are audited with their role changes', () => {
  const apply = section(worker, 'async function applyRole(c, u)', 'async function uniqueUsername(c, base)');
  assert.ok(apply.includes("'owner.bootstrap'"));
  assert.ok(apply.includes("'admin.invite.accept'"));
  assert.ok(apply.includes('DB.batch(['));
  assert.ok(apply.includes('WHERE changes()=1'));
  assert.ok(apply.includes("throw new HttpError(500,'audit_failed')"));
  const add = section(worker, 'async function adminAddAdmin(c)', 'async function adminRemoveInvite(c)');
  assert.ok(add.includes("'admin.add'"));
  assert.ok(add.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND role='owner' AND banned=0)"), 'admin promotion audit must recheck live Owner authority');
  assert.ok(add.includes(".bind(me.id,String(u.id),Date.now(),u.id,me.id)"), 'admin promotion audit bind values must match its live Owner guard');
  assert.ok(add.includes("'admin.invite'"));
  assert.ok(add.includes('DB.batch(['));
  assert.ok(add.includes("throw new HttpError(500, 'audit_failed')"));
  assert.ok(add.includes("identityHash(c,'email',id)"), 'invite audit target must be keyed email hash');
  assert.ok(!add.includes(".bind(me.id,id,inviteTime,me.id)"), 'raw invite email must not enter audit.target');
  const remove = section(worker, 'async function adminRemoveInvite(c)', '/* ---------- notifications ---------- */');
  assert.ok(remove.includes("'admin.invite.remove'"));
  assert.ok(remove.includes('c.env.DB.batch(['));
  assert.ok(remove.includes("throw new HttpError(500,'audit_failed')"));
  assert.ok(remove.includes("identityHash(c,'email',email)"), 'removed invite audit target must be keyed email hash');
  assert.ok(!remove.includes(".bind(me.id,email,removeTime,me.id)"), 'raw invite email must not enter audit.target');
});
check('Moderation-triggered account bans persist their audit entry with the ban transition', () => {
  const act = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  const ban = act.slice(act.indexOf("case 'ban':"), act.indexOf('default:'));
  assert.ok(ban.includes("UPDATE users SET banned=1"));
  assert.ok(ban.includes("'user.ban'"));
  assert.ok(ban.includes('WHERE changes()=1'));
  assert.ok(ban.includes('results[1].meta.changes!==1'));
});
check('Account deletion and audit insertion are part of the same guarded D1 batch', () => {
  const del = section(worker, 'async function adminDeleteUser(c)', 'async function adminAdmins(c)');
  assert.ok(del.includes('DELETE FROM users WHERE id=? AND "+both'));
  assert.ok(del.includes("'user.delete'"));
  assert.ok(del.includes('WHERE changes()=1'));
  assert.ok(del.includes('auditResult=results[results.length-1]'));
  assert.ok(del.includes("throw new HttpError(500,'audit_failed')"));
});
check('Content moderation transitions and their audit records are committed together', () => {
  const act = section(worker, 'async function adminAct(c)', 'async function adminReply(c)');
  assert.ok(act.includes("setStatus(c, m, 'approved', auditInfo('approve'))"));
  assert.ok(act.includes("setStatus(c, m, 'hidden', auditInfo('hide'))"));
  assert.ok(act.includes("adminAuditInsertStatement(DB,me,'msg.dismiss'"));
  assert.ok(act.includes("adminAuditInsertStatement(DB,me,'msg.publish'"));
  assert.ok(act.includes('status=? AND visibility=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN'));
  const dismiss = act.slice(act.indexOf("case 'dismiss':"),act.indexOf("case 'publish':"));
  assert.ok(dismiss.includes('WHERE id=? AND status=? AND visibility=?'));
  assert.ok(dismiss.includes('DELETE FROM reports WHERE message_id=? AND EXISTS'));
  const publish = act.slice(act.indexOf("case 'publish':"),act.indexOf("case 'pin':"));
  assert.ok(publish.includes('status=? AND visibility=?'));
  assert.ok(act.includes("adminAuditInsertStatement(DB,me,'msg.'+b.action"));
  assert.ok(act.includes("deleteMessage(c, m, auditInfo('delete'))"));
  assert.ok(act.includes("'user.ban'") && act.includes("'msg.ban'"));
  assert.ok(!act.includes("await audit(c, me, 'msg.'"));
  const status = section(worker, 'async function setStatus(c, m, ns, auditInfo=null)', 'async function deleteMessage(c, m, auditInfo=null)');
  assert.ok(status.includes('adminAuditInsertStatement(DB,auditInfo.actor,auditInfo.action,m.id,auditInfo.meta)'));
  assert.ok(status.includes('AND changes()=1'));
  const del = section(worker, 'async function deleteMessage(c, m, auditInfo=null)', '/* ===================== notifications');
  assert.ok(del.includes('WHERE changes()>0'));
  assert.ok(del.includes('AND changes()=1'));
});
check('Push announcement creation and its audit entry are atomic before queueing delivery', () => {
  const send = section(worker, 'async function adminPushSend(c)', 'async function adminPushJobs(c)');
  assert.ok(send.includes('DB.batch(['));
  assert.ok(send.includes("'push.send'"));
  assert.ok(send.includes('CAST(id AS TEXT),?,? FROM announcements'));
  assert.ok(send.includes('WHERE changes()=1'));
  assert.ok(send.includes("JSON.stringify({topic:'news'})"), 'audit should retain announcement category only');
  assert.ok(send.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN ('admin','owner') AND banned=0)"), 'push audit must recheck live sender authority');
  assert.ok(!send.includes("JSON.stringify({title})"), 'announcement title may contain personal data and must not be copied to audit');
  assert.match(send, /throw new HttpError\(500,\s*'audit_failed'\)/);
  assert.ok(send.indexOf('DB.batch([') < send.indexOf('enqueuePush('));
  assert.ok(!send.includes('await audit(c, me, \'push.send\''));
});
check('Announcement deletion is audited only when the delete actually changes a row', () => {
  const del = section(worker, 'async function adminAnnounceDelete(c)', '/* ---------- drive + health ---------- */');
  assert.ok(del.includes('c.env.DB.batch(['));
  assert.ok(del.includes("'announce.delete'"));
  assert.ok(del.includes('WHERE changes()=1'));
  assert.ok(del.includes('results[0].meta.changes'));
  assert.match(del, /throw new HttpError\(500,\s*'audit_failed'\)/);
});
check('Exam schedule upsert and its audit record are committed together', () => {
  const save = section(worker, 'async function adminExamsSave(c)', '/* ===================== private messaging + privacy ===================== */');
  assert.ok(save.includes('c.env.DB.batch(['));
  assert.ok(save.includes('ON CONFLICT(id) DO UPDATE'));
  assert.ok(save.includes("'exams.update'"));
  assert.ok(save.includes('WHERE changes()=1'));
  assert.ok(save.includes("AND EXISTS (SELECT 1 FROM users WHERE id=? AND role IN ('admin','owner') AND banned=0)"), 'exam audit must recheck live editor authority');
  assert.match(save, /throw new HttpError\(500,\s*'audit_failed'\)/);
  assert.ok(!save.includes("await audit(c, me, 'exams.update'"));
});
check('Audit records are bounded and never exposed through a generic audit-list API', () => {
  const auditFn = section(worker, 'async function audit(c, u, action, target, meta)', '/* ===================== accounts (email + password) ===================== */');
  assert.ok(auditFn.includes('JSON.stringify(meta).slice(0, 500)'));
  assert.ok(auditFn.includes('catch (_)'));
  assert.ok(!worker.includes("'/api/admin/audit':"));
  assert.ok(!worker.includes("'/api/audit':"));
  assert.ok(worker.includes("'POST /api/admin/security/events': sentinelList"));
  assert.ok(worker.includes("'POST /api/admin/security/review': sentinelReview"));
});
check('Sensitive report and Sentinel reviews persist their audit record with the winning state transition', () => {
  const dm = section(worker, 'async function dmAdminReviewReport(c)', 'async function dmAdminReport(c)');
  assert.ok(dm.includes('c.env.DB.batch(['));
  assert.ok(dm.includes("'dm.report.review'"));
  assert.match(dm, /if\(!results\[1\]\?\.meta\?\.changes\)\s*throw new HttpError\(500,\s*'audit_failed'\)/);
  const sentinel = section(worker, 'async function sentinelReview(c)', 'async function audit(c');
  assert.ok(sentinel.includes('c.env.DB.batch(['));
  assert.ok(sentinel.includes("'security.event.review'"));
  assert.match(sentinel, /if\(reviewed&&!results\[1\]\?\.meta\?\.changes\)\s*throw new HttpError\(500,\s*'audit_failed'\)/);
});
check('Security Sentinel stores only allowlisted bounded details and keyed network hashes', () => {
  const safe = section(worker, 'function sentinelSafeDetails(input)', 'async function sentinelEvent(c, type');
  assert.ok(safe.includes("['reason', 'method', 'route', 'provider', 'resource', 'count']"));
  assert.ok(safe.includes("slice(0, 100)"));
  assert.ok(!safe.includes("'email'"));
  assert.ok(!safe.includes("'password'"));
  assert.ok(!safe.includes("'token'"));
  const event = section(worker, 'async function sentinelEvent(c, type', 'async function sentinelRequireOwner(c)');
  assert.ok(event.includes("hmacHex(salt, 'sentinel-ip|' + ip)"));
  assert.ok(event.includes("hmacHex(salt, 'sentinel-ua|' + ua)"));
  assert.ok(event.includes('ip_hash,country,region,ua_hash,path,request_id,details_json'));
  assert.ok(!event.includes('(ip,'));
  assert.ok(!event.includes('(ua,'));
  assert.ok(event.includes('catch (_)'));
});
check('Security Sentinel review rechecks live Owner authority for both state change and audit', () => {
  const review = section(worker, 'async function sentinelReview(c)', 'async function audit(c');
  assert.ok(review.includes("id=? AND reviewed_at IS NULL"));
  assert.ok(review.includes("EXISTS (SELECT 1 FROM users WHERE id=? AND role='owner' AND banned=0)"));
  assert.ok(review.includes("WHERE changes()=1"));
  assert.ok(review.includes("throw new HttpError(500,'audit_failed')"));
});
check('Security Sentinel listing and review are Owner-only, bounded, filtered and audited', () => {
  const owner = section(worker, 'async function sentinelRequireOwner(c)', 'async function sentinelList(c)');
  assert.ok(owner.includes("u.role !== 'owner'"));
  const list = section(worker, 'async function sentinelList(c)', 'async function sentinelReview(c)');
  assert.ok(list.includes('await sentinelRequireOwner(c)'));
  assert.ok(list.includes('Math.min(Number(b.limit) || 30, 100)'));
  assert.ok(list.includes('SENTINEL_SEVERITY.has(b.severity)'));
  assert.ok(list.includes('SENTINEL_TYPES.has(b.type)'));
  assert.ok(list.includes('SELECT id,event_type,severity,country,region,path'));
  assert.ok(list.includes('details_json,created_at,reviewed_at FROM security_events'));
  assert.ok(!list.includes('actor_user_id'));
  assert.ok(!list.includes('request_id'));
  assert.ok(!list.includes('reviewed_by'));
  assert.ok(!list.includes('ip_hash'));
  assert.ok(!list.includes('ua_hash'));
  assert.ok(!/\b(?:FROM|JOIN)\s+audit\b/i.test(worker), 'no API handler should read the audit table');
  const routes = section(worker, 'const ROUTES = {', 'export default {');
  assert.ok(routes.includes("'POST /api/admin/security/events': sentinelList"));
  assert.ok(routes.includes("'POST /api/admin/security/review': sentinelReview"));
  assert.ok(!/['\"][A-Z]+ \/api\/admin\/audit/.test(routes), 'no general audit-log API route');
  const panel = section(admin, 'async function tSecurity()', '/* ================= messages');
  assert.ok(panel.includes('isOwner()'));
  assert.ok(!panel.includes('request_id'));
  assert.ok(!panel.includes('actor_user_id'));
  const review = section(worker, 'async function sentinelReview(c)', 'async function audit(c');
  assert.ok(review.includes('await sentinelRequireOwner(c)'));
  assert.ok(review.includes('WHERE id=? AND reviewed_at IS NULL'));
  assert.ok(review.includes("'security.event.review'"));
  assert.ok(review.includes('WHERE changes()=1'));
});


check('New-device OTPs are scoped to one browser challenge and cannot be replayed across parallel login attempts', () => {
  const begin = section(worker, 'async function beginDeviceChallenge(c, u)', 'async function authForgot(c)');
  assert.ok(begin.includes("'new_device:' + challengeHash"));
  const verify = section(worker, 'async function authDeviceVerify(c)', 'async function authDeviceResend(c)');
  assert.ok(verify.includes("const otpPurpose = 'new_device:' + challengeHash"));
  assert.ok(verify.includes("checkOtp(c, u.email, otpPurpose, b.code, false)"));
  assert.ok(verify.includes("email=? AND purpose=? AND code_hash=? AND expires_at>?"));
  assert.ok(verify.includes(".bind(t, ch.id, t, signals.uaHash, u.email, otpPurpose, otpHash"));
  assert.ok(verify.includes("DELETE FROM otps WHERE email=? AND purpose=? AND code_hash=?"));
  const resend = section(worker, 'async function authDeviceResend(c)', '// Authenticated device inventory:');
  assert.ok(resend.includes('SELECT id,user_id,challenge_hash FROM auth_challenges'));
  assert.ok(resend.includes("'new_device:' + ch.challenge_hash"));
  const mail = section(worker, 'async function sendOtp(c, email, purpose, name)', 'async function checkOtp(c, email, purpose, code, consume = true)');
  assert.ok(mail.includes("purpose.startsWith('new_device:')"));
});


check('Admin review APIs return only fields rendered by the administration interface', () => {
  const appeals = section(worker, 'async function adminAppeals(c)', 'async function adminAppealReview(c)');
  assert.ok(appeals.includes('SELECT id,user_id,email,reason,status,admin_note,created_at'));
  assert.ok(!appeals.includes('reviewed_by'));
  assert.ok(!appeals.includes('updated_at'));
  const disputes = section(worker, 'async function adminUniIdDisputes(c)', 'async function adminUniIdDisputeReview(c)');
  assert.ok(disputes.includes('SELECT id,uni_id,reporter_email,reporter_name,reason,status,admin_note,created_at'));
  assert.ok(!disputes.includes('reviewed_by'));
  assert.ok(!disputes.includes('updated_at'));
  const dm = section(worker, 'async function dmAdminReport(c)', 'async function dmCleanupTick(');
  assert.ok(dm.includes('SELECT message_id,snapshot_json'));
  assert.ok(dm.includes('report:{snapshot}'));
  for (const field of ['conversation_id','reporter_user_id','reviewed_by','reviewed_at','reason']) assert.ok(!dm.includes(field));
});

const passedChecks = await Promise.all(checks);
console.log(`Security invariant checks passed: ${passedChecks.length}`);
for (const name of passedChecks) console.log(`- ${name}`);
