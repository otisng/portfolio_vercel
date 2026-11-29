'use strict';
// Chạy site trên máy với Postgres giả lập (PGlite) thay Neon, để thử giao diện không cần tài khoản.
// Dùng:  node test/serve-mock.js   ->  http://localhost:3100   (admin / thu-nghiem-1234)
const Module = require('module');
process.env.DATABASE_URL = 'postgresql://mock/mock';
process.env.SESSION_SECRET = 'm'.repeat(40);
process.env.ADMIN_USER = 'admin';
process.env.ADMIN_PASSWORD = 'thu-nghiem-1234';

(async () => {
  const { PGlite } = require('@electric-sql/pglite');
  const pg = new PGlite();
  const fake = { neon: () => Object.assign(async () => {}, { query: async (t, p) => (await pg.query(t, p)).rows }) };
  const orig = Module._load;
  Module._load = function (r, ...a) { return r === '@neondatabase/serverless' ? fake : orig.call(this, r, ...a); };
  await require('../scripts/setup-db.js')();
  require('../dev-server.js').listen(process.env.PORT || 3100, () => console.log('mock: http://localhost:' + (process.env.PORT || 3100)));
})();
