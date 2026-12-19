import assert from 'node:assert/strict';

const rawBase = String(process.env.ERU_E2E_BASE_URL || '');
const base = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
const adminToken = process.env.ERU_E2E_ADMIN_TOKEN || '';
const ownerToken = process.env.ERU_E2E_OWNER_TOKEN || '';

assert.ok(base, 'ERU_E2E_BASE_URL is required');
const parsedBase = new URL(base);
assert.equal(parsedBase.protocol, 'https:', 'E2E must use HTTPS');
assert.equal(parsedBase.hostname, 'eru-student-hub-api-staging-qa.abdoaali167.workers.dev', 'Refusing to run against anything except the exact isolated staging Worker');
assert.equal(parsedBase.pathname, '/', 'ERU_E2E_BASE_URL must be the Worker origin only');
assert.equal(parsedBase.search, '', 'ERU_E2E_BASE_URL must not contain query parameters');
assert.equal(parsedBase.hash, '', 'ERU_E2E_BASE_URL must not contain a fragment');
assert.ok(adminToken && ownerToken, 'Both staging Admin and Owner tokens are required');
assert.notEqual(adminToken, ownerToken, 'Admin and Owner must be separate test accounts');

async function post(path, token, payload = {}) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ ...payload, ...(token ? { t: token } : {}) })
  });
  let data = {};
  try { data = await response.json(); } catch {}
  return { status: response.status, data };
}
const results = [];
async function test(name, fn) {
  await fn();
  results.push(name);
  process.stdout.write('PASS ' + name + '\n');
}

await test('unauthenticated request cannot list DM reports', async () => {
  const r = await post('/api/admin/dm/reports', null, { limit: 1 });
  assert.equal(r.status, 401);
});
let reportId = 0;
await test('Admin can list minimized DM report metadata and locate a snapshot fixture', async () => {
  const r = await post('/api/admin/dm/reports', adminToken, { limit: 100 });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.reports));
  for (const row of r.data.reports) {
    assert.deepEqual(Object.keys(row).sort(), ['created_at', 'has_message', 'id', 'reason', 'status'].sort());
  }
  const fixture = r.data.reports.find(row => Number(row.has_message) === 1);
  assert.ok(fixture, 'No staging DM report with a retained message snapshot exists; create a disposable report fixture first');
  reportId = fixture.id;
});
await test('regular Admin cannot read DM report snapshot content', async () => {
  const r = await post('/api/admin/dm/report', adminToken, { reportId });
  assert.equal(r.status, 403);
});
await test('Owner can read the selected staging DM report and its snapshot', async () => {
  const r = await post('/api/admin/dm/report', ownerToken, { reportId });
  assert.equal(r.status, 200);
  assert.ok(r.data.report && typeof r.data.report.snapshot === 'object');
});
await test('regular Admin cannot list security Sentinel events', async () => {
  const r = await post('/api/admin/security/events', adminToken, { limit: 1 });
  assert.equal(r.status, 403);
});
await test('Owner can list security Sentinel events', async () => {
  const r = await post('/api/admin/security/events', ownerToken, { limit: 1 });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.events));
});
await test('Admin sees masked university-dispute identifiers and email', async () => {
  const r = await post('/api/admin/uni-id/disputes', adminToken, { limit: 100 });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.disputes));
  for (const row of r.data.disputes) {
    if (row.email) assert.ok(row.email.includes('***@'), 'Admin email must be masked');
    if (row.uniId) assert.ok(row.uniId.startsWith('••••') && row.uniId.length === 6 && Number.isInteger(Number(row.uniId.slice(-2))), 'Admin university ID must be masked');
    assert.ok(!Object.hasOwn(row, 'reporter_email'));
    assert.ok(!Object.hasOwn(row, 'uni_id'));
  }
});
await test('Admin sees masked ban-appeal email', async () => {
  const r = await post('/api/admin/appeals', adminToken, { limit: 100 });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.appeals));
  for (const row of r.data.appeals) {
    if (row.email) assert.ok(row.email.includes('***@'), 'Admin email must be masked');
  }
});
await test('Owner can list ban appeals with owner-level email visibility', async () => {
  const r = await post('/api/admin/appeals', ownerToken, { limit: 100 });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.appeals));
});

process.stdout.write('\n' + results.length + ' staging authorization checks passed. No moderation state was changed.\n');
