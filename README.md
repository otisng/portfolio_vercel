# Portfolio TINHND (v2)

Trang chủ + trang quản trị `/admin`, nội dung động lấy từ **Neon Postgres**, chạy trên **Vercel**.

## Cấu trúc

| Đường dẫn | Vai trò |
|---|---|
| `index.html`, `style.css`, `tokens.css`, `script.js` | Trang chủ (responsive, tự theo chế độ sáng/tối của thiết bị) |
| `admin/` | Đăng nhập + bảng quản trị (Hồ sơ, Dự án, Kỹ năng, Công nghệ) |
| `api/content.js` | `GET /api/content` - dữ liệu công khai (chỉ mục đang hiện) |
| `api/auth.js` | Đăng nhập / đăng xuất / kiểm tra phiên |
| `api/admin.js` | CRUD cho trang quản trị (bắt buộc đăng nhập) |
| `db/schema.sql`, `scripts/setup-db.js` | Tạo bảng và nạp dữ liệu ban đầu |
| `content.default.json` | Nội dung gốc: dùng làm dữ liệu seed **và** dự phòng khi API lỗi |

Nếu API/DB không phản hồi, trang chủ tự dùng `content.default.json`, nên site không bao giờ trống.

## Cài đặt

1. **Neon**: lấy chuỗi kết nối (Dashboard > Connect, chọn *Pooled connection*).
2. Tạo `.env` từ `.env.example`, điền `DATABASE_URL`.
3. Tạo mật khẩu quản trị và khoá phiên:
   ```bash
   npm install
   npm run hash-password -- "mat-khau-cua-ban-it-nhat-10-ky-tu"
   ```
   Dán `ADMIN_PASSWORD_HASH` và `SESSION_SECRET` được in ra vào `.env`.
4. Tạo bảng + nạp dữ liệu cũ: `npm run db:setup` (chạy lại nhiều lần vẫn an toàn, không ghi đè dữ liệu đã có).
5. Chạy thử: `npm run dev` rồi mở http://localhost:3000 và http://localhost:3000/admin

## Triển khai Vercel

- Import repo vào Vercel (không cần build command).
- Thêm 4 biến môi trường trong Project Settings: `DATABASE_URL`, `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`.
- Deploy. Trang quản trị ở `https://<tên-miền>/admin`.

> GitHub Pages (`otisng.github.io/Portforlio`) chỉ phục vụ file tĩnh nên **không** chạy được `/api` và `/admin`; trang chủ trên đó vẫn hiển thị bằng nội dung mặc định.

## Bảo mật

- Mật khẩu băm scrypt; phiên là cookie `HttpOnly` + `SameSite=Strict` (+ `Secure` trên HTTPS), hết hạn sau 8 giờ.
- Mọi truy vấn SQL đều tham số hoá; mọi trường được kiểm tra độ dài/định dạng; URL chỉ nhận `https://`, `http://`, `./`, `/`.
- Trang chủ dựng DOM bằng `textContent`, không chèn HTML từ DB.
- Sai mật khẩu 5 lần/15 phút (theo IP) sẽ bị khoá tạm. Đây là giới hạn best-effort theo từng instance serverless.

## Kiểm thử

`npm test` chạy 12 kiểm thử API (đăng nhập, phiên, CRUD, validation, CSRF, khoá đăng nhập...) trên Postgres giả lập (PGlite), không cần Neon.
`node test/serve-mock.js` chạy cả site với DB giả lập tại http://localhost:3100 (tài khoản `admin` / `thu-nghiem-1234`).
