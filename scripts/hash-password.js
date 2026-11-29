'use strict';
// Tạo giá trị ADMIN_PASSWORD_HASH:  npm run hash-password -- "mat-khau-cua-ban"
const crypto = require('crypto');

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Dùng: npm run hash-password -- "<mật khẩu, tối thiểu 10 ký tự>"');
  process.exit(1);
}
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(password, salt, 64).toString('hex');
console.log(`ADMIN_PASSWORD_HASH=scrypt$${salt}$${hash}`);
console.log('SESSION_SECRET=' + crypto.randomBytes(32).toString('hex'));
