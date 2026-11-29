'use strict';
// Kết nối Neon qua HTTP (phù hợp serverless: không giữ connection).
const { neon } = require('@neondatabase/serverless');

let client;

function getClient() {
  if (!client) {
    if (!process.env.DATABASE_URL) {
      throw new Error('Thiếu biến môi trường DATABASE_URL');
    }
    client = neon(process.env.DATABASE_URL);
  }
  return client;
}

/** Chạy một câu lệnh SQL có tham số ($1, $2...). Trả về mảng dòng. */
async function query(text, params = []) {
  return getClient().query(text, params);
}

module.exports = { query };
