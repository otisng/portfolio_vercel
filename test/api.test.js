'use strict';
// Kiểm thử end-to-end: chạy dev-server thật + PGlite (Postgres in-process) thay cho Neon.
// Dùng:  npm test
const assert = require('assert');
const Module = require('module');

process.env.DATABASE_URL = 'postgresql://mock/mock';
process.env.SESSION_SECRET = 'x'.repeat(40);
process.env.ADMIN_USER = 'boss';
process.env.ADMIN_PASSWORD = 'correct-horse-battery';

(async () => {
  const { PGlite } = require('@electric-sql/pglite');
  const pg = new PGlite();
  const fakeNeon = { neon: () => Object.assign(async () => { throw new Error('dùng .query'); }, {
    query: async (text, params) => (await pg.query(text, params)).rows,
  }) };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    return request === '@neondatabase/serverless' ? fakeNeon : origLoad.call(this, request, ...rest);
  };

  await require('../scripts/setup-db.js')();
  await require('../scripts/setup-db.js')(); // chạy lại phải idempotent

  const server = require('../dev-server.js');
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  let cookie = '';
  const call = async (path, opts = {}) => {
    const res = await fetch(base + path, { ...opts, headers: { ...(opts.headers || {}), ...(cookie ? { Cookie: cookie } : {}) } });
    const text = await res.text();
    let body; try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body, res };
  };
  const results = [];
  const test = async (name, fn) => { try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };

  await test('GET /api/content công khai, có dữ liệu seed, không trùng lặp sau 2 lần setup', async () => {
    const { status, body } = await call('/api/content');
    assert.equal(status, 200);
    assert.equal(body.projects.length, 3);
    assert.equal(body.skills.length, 3);
    assert.equal(body.stack.length, 5);
    assert.equal(body.settings.name, 'Tinh Nguyen Duy');
    assert.deepEqual(body.projects[0].tags, ['Bootstrap', 'HTML/CSS', 'LocalStorage']);
  });

  await test('admin chưa đăng nhập -> 401', async () => {
    for (const p of ['/api/admin?r=projects', '/api/admin?r=settings']) assert.equal((await call(p)).status, 401);
    assert.equal((await call('/api/admin?r=projects', { method: 'POST', headers: json, body: '{}' })).status, 401);
  });

  await test('đăng nhập sai -> 401, không set cookie', async () => {
    const r = await call('/api/auth', { method: 'POST', headers: json, body: JSON.stringify({ username: 'boss', password: 'sai' }) });
    assert.equal(r.status, 401);
    assert.equal(r.res.headers.get('set-cookie'), null);
  });

  await test('đăng nhập đúng -> cookie HttpOnly + SameSite=Strict', async () => {
    const r = await call('/api/auth', { method: 'POST', headers: json, body: JSON.stringify({ username: 'boss', password: 'correct-horse-battery' }) });
    assert.equal(r.status, 200);
    const sc = r.res.headers.get('set-cookie');
    assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
    cookie = sc.split(';')[0];
    assert.equal((await call('/api/auth')).status, 200);
  });

  await test('cookie bị sửa -> 401', async () => {
    const saved = cookie; cookie = cookie.slice(0, -3) + 'abc';
    const r = await call('/api/admin?r=projects'); cookie = saved;
    assert.equal(r.status, 401);
  });

  await test('CRUD dự án: tạo, sửa, ẩn khỏi trang công khai, xoá', async () => {
    let r = await call('/api/admin?r=projects', { method: 'POST', headers: json, body: JSON.stringify({ title: 'Dự án thử', tags: 'Django, Postgres', accent: 'rose', link_url: 'https://example.com', sort_order: 5 }) });
    assert.equal(r.status, 201); const id = r.body.id;
    assert.deepEqual(r.body.tags, ['Django', 'Postgres']);
    assert.equal((await call('/api/content')).body.projects[0].title, 'Dự án thử'); // sort_order 5 lên đầu
    r = await call(`/api/admin?r=projects&id=${id}`, { method: 'PUT', headers: json, body: JSON.stringify({ visible: false }) });
    assert.equal(r.status, 200); assert.equal(r.body.visible, false);
    assert.ok(!(await call('/api/content')).body.projects.some((p) => p.id === id));
    assert.ok((await call('/api/admin?r=projects')).body.some((p) => p.id === id)); // admin vẫn thấy
    assert.equal((await call(`/api/admin?r=projects&id=${id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await call(`/api/admin?r=projects&id=${id}`, { method: 'DELETE' })).status, 404);
  });

  await test('validation: tiêu đề rỗng, URL javascript:, accent lạ, icon lạ, màu lạ', async () => {
    const post = (r, b) => call(`/api/admin?r=${r}`, { method: 'POST', headers: json, body: JSON.stringify(b) });
    assert.equal((await post('projects', { title: '  ' })).status, 400);
    assert.equal((await post('projects', { title: 'a', link_url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await post('projects', { title: 'a', image_url: 'data:text/html,x' })).status, 400);
    assert.equal((await post('projects', { title: 'a', accent: 'neon' })).status, 400);
    assert.equal((await post('skills', { title: 'a', icon: '"><script>' })).status, 400);
    assert.equal((await post('stack', { name: 'a', color: 'red' })).status, 400);
  });

  await test('SQL injection qua id/trường không có tác dụng', async () => {
    assert.equal((await call('/api/admin?r=projects&id=1;drop table projects', { method: 'DELETE' })).status, 400);
    const r = await call('/api/admin?r=projects', { method: 'POST', headers: json, body: JSON.stringify({ title: "x'); drop table projects;--" }) });
    assert.equal(r.status, 201);
    assert.equal((await call('/api/admin?r=nope;drop')).status, 404);
    assert.ok((await call('/api/content')).body.projects.length >= 3);
    await call(`/api/admin?r=projects&id=${r.body.id}`, { method: 'DELETE' });
  });

  await test('settings: cập nhật từng phần, giữ nguyên trường còn lại', async () => {
    let r = await call('/api/admin?r=settings', { method: 'PUT', headers: json, body: JSON.stringify({ role: 'Django Developer', terminal_lines: ['> a', '> b'] }) });
    assert.equal(r.status, 200); assert.equal(r.body.role, 'Django Developer'); assert.equal(r.body.name, 'Tinh Nguyen Duy');
    assert.deepEqual((await call('/api/content')).body.settings.terminal_lines, ['> a', '> b']);
    assert.equal((await call('/api/admin?r=settings', { method: 'PUT', headers: json, body: JSON.stringify({ email: 'khong-phai-email' }) })).status, 400);
  });

  await test('CSRF: Origin lạ hoặc không phải JSON bị từ chối', async () => {
    const evil = await call('/api/admin?r=projects', { method: 'POST', headers: { ...json, Origin: 'https://evil.example' }, body: JSON.stringify({ title: 'x' }) });
    assert.equal(evil.status, 403);
    const form = await call('/api/admin?r=projects', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"title":"x"}' });
    assert.equal(form.status, 403);
  });

  await test('đăng xuất xoá phiên; sai 5 lần thì bị khoá', async () => {
    const out = await call('/api/auth', { method: 'DELETE' });
    assert.equal(out.status, 200); assert.match(out.res.headers.get('set-cookie'), /Max-Age=0/);
    cookie = '';
    let last;
    for (let i = 0; i < 6; i++) last = await call('/api/auth', { method: 'POST', headers: json, body: JSON.stringify({ username: 'boss', password: 'sai' + i }) });
    assert.equal(last.status, 429);
    // đã khoá thì ngay cả mật khẩu đúng cũng bị chặn
    assert.equal((await call('/api/auth', { method: 'POST', headers: json, body: JSON.stringify({ username: 'boss', password: 'correct-horse-battery' }) })).status, 429);
  });

  await test('file nhạy cảm không được phục vụ tĩnh', async () => {
    for (const p of ['/lib/auth.js', '/package.json', '/.env', '/scripts/setup-db.js', '/db/schema.sql']) {
      assert.equal((await call(p)).status, 404, p);
    }
  });

  server.close();
  for (const r of results) console.log(r[0] === 'ok' ? '  ✔' : '  ✘', r[1], r[2] ? `\n      ${r[2]}` : '');
  const failed = results.filter((r) => r[0] !== 'ok').length;
  console.log(failed ? `\n${failed} test lỗi` : `\n${results.length}/${results.length} test đạt`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
