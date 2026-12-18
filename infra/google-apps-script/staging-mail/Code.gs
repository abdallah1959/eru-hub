/**
 * ERU Hub mail relay for STAGING.
 * JSON contract: { secret, to, subject, html, text, name }
 * Configure Script Property MAIL_SECRET. Never commit the secret.
 */
function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > 100000)
      return jsonResponse({ ok: false, error: 'bad_request' });

    var payload;
    try { payload = JSON.parse(raw); }
    catch (_) { return jsonResponse({ ok: false, error: 'bad_json' }); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      return jsonResponse({ ok: false, error: 'bad_request' });

    var expected = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
    if (!expected || !constantTimeEqual(String(payload.secret || ''), expected))
      return jsonResponse({ ok: false, error: 'unauthorized' });

    var to = typeof payload.to === 'string' ? payload.to.trim() : '';
    var subject = typeof payload.subject === 'string' ? payload.subject.trim() : '';
    var html = typeof payload.html === 'string' ? payload.html : '';
    var plain = typeof payload.text === 'string' ? payload.text : '';

    if (to.length > 254 || !/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(to) ||
        !subject || subject.length > 200 || !html || html.length > 80000 ||
        plain.length > 30000)
      return jsonResponse({ ok: false, error: 'invalid_message' });

    MailApp.sendEmail({
      to: to,
      subject: subject,
      body: plain || 'ERU Hub notification',
      htmlBody: html,
      name: 'ERU Hub'
    });
    return jsonResponse({ ok: true });
  } catch (err) {
    console.error('ERU Hub mail relay failed: ' + String(err && err.name || 'Error'));
    return jsonResponse({ ok: false, error: 'send_failed' });
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'eru-hub-mail-relay' });
}

function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
