# 05 — Triển khai, vận hành, sao lưu

> Trạng thái kiểm chứng: **mọi thứ dưới đây chạy được trên PostgreSQL cục bộ + `next build`/`next start`**. Việc triển khai lên **Vercel/Neon/Supabase thật, Docker, SMTP thật, VNPay/MoMo, Anthropic API, object storage chưa được chạy thử** trong môi trường phát triển (sandbox không có tài khoản/đường ra tương ứng). Mục 7 liệt kê rõ.

## 1. Thành phần cần có

| Thành phần | Yêu cầu | Ghi chú |
|---|---|---|
| Node.js | ≥ 22 | `npm ci` rồi `npm run build` |
| PostgreSQL | ≥ 16, extension `btree_gist` + `pg_trgm` | Cả hai là extension “trusted” (Neon/Supabase/RDS cho phép `CREATE EXTENSION`). Migration đầu tiên tự tạo. **Bắt buộc**: ràng buộc chống đặt trùng dùng `btree_gist` |
| Lập lịch | Gọi `GET /api/cron/sweep` mỗi ≤ 5 phút | Việc nền: hết hạn giữ chỗ, tự hoàn thành, nhắc lịch, gửi email SMTP, dọn rate limit, đóng trận đã qua |
| Lưu trữ ảnh | Object storage (S3/Blob/Supabase Storage) | **Chưa có driver** — xem mục 4 |
| Email | SMTP (tùy chọn) | Không cấu hình → email chỉ ghi vào `email_outbox` |

## 2. Biến môi trường production

| Biến | Giá trị | Ghi chú |
|---|---|---|
| `DATABASE_URL` | URL kết nối (qua pooler nếu serverless) | `DATABASE_POOL_MAX=3–5` mỗi instance serverless |
| `DIRECT_URL` | URL kết nối **trực tiếp** | Dùng cho `prisma migrate deploy` khi `DATABASE_URL` là pooler (PgBouncer không chạy được migrate) |
| `APP_URL` | `https://domain-cua-ban` | Dùng trong email/callback; kiểm tra Origin dựa trên host của yêu cầu |
| `SESSION_SECRET` | ≥ 32 ký tự ngẫu nhiên (`openssl rand -base64 48`) | Ký callback cổng giả lập; **đừng dùng giá trị mẫu** |
| `CRON_SECRET` | chuỗi ngẫu nhiên dài | Vercel Cron tự gửi `Authorization: Bearer $CRON_SECRET` |
| `PAYMENT_DEMO_ENABLED` | **`false`** | `true` bật cổng GIẢ LẬP — chỉ dùng cho demo |
| `EMAIL_DRIVER` | `smtp` + `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM` | Mặc định `outbox` = không gửi thật |
| `ANTHROPIC_API_KEY` | (tùy chọn) | Có khóa → trợ lý AI dùng Claude; `AI_MODEL` đổi model (mặc định `claude-opus-5-5`; `claude-sonnet-5-5`/`claude-haiku-5-5` rẻ hơn). Đặt thêm giới hạn chi tiêu ở phía Anthropic |
| `STORAGE_DRIVER` | `local` (mặc định) | Chỉ `local` được hiện thực; trên Vercel ghi ảnh bị từ chối có chủ đích |
| `ALLOW_DEMO_SEED` | **không đặt** | Seed có mật khẩu công khai nên từ chối chạy ở production |

Không có biến `NEXT_PUBLIC_*` nào chứa bí mật; khóa AI, SMTP, SESSION_SECRET chỉ ở server.

## 3. Vercel + Neon (đường triển khai dự kiến)

1. Tạo DB Neon (PostgreSQL 16+). Lấy **pooled URL** (`DATABASE_URL`) và **direct URL** (`DIRECT_URL`).
2. Áp migration **từ máy bạn hoặc CI** (không chạy trong bước build của Vercel để tránh áp migration khi build lỗi):
   ```bash
   DATABASE_URL="$DIRECT" npm run db:deploy
   ```
   Không chạy `db:seed` trên production (dữ liệu mẫu có tài khoản mật khẩu công khai). Dữ liệu tham chiếu (vai trò, tiện ích, cấu hình) nằm trong migration nên DB mới vẫn đăng ký được.
3. Import repo vào Vercel; đặt biến môi trường mục 2. `vercel.json` đã khai báo cron `*/5 * * * *` cho `/api/cron/sweep`.
   **Gói Hobby chỉ cho cron mỗi ngày một lần** — hết hạn giữ chỗ/nhắc lịch cần gói Pro hoặc một bộ lập lịch ngoài gọi endpoint (kèm `Authorization: Bearer`). Khi cron chậm, giữ chỗ hết hạn vẫn được nhả **ngay khi có người đặt cùng khung giờ** (lazy release), nhưng thông báo/nhắc lịch sẽ trễ.
4. Tạo tài khoản quản trị đầu tiên: đăng ký thường rồi cấp vai trò bằng SQL (không có đường tự phong quyền qua giao diện):
   ```sql
   INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE u.email = 'admin@congty.vn' AND r.code IN ('ADMIN','SUPER_ADMIN') ON CONFLICT DO NOTHING;
   ```
   Chạy lại được nhiều lần (đã thử: lần hai thêm 0 dòng). Kiểm tra: `SELECT r.code FROM user_roles ur JOIN users u ON u.id=ur.user_id JOIN roles r ON r.id=ur.role_id WHERE u.email='admin@congty.vn';`. Cột `user_roles`: `user_id, role_id, granted_by_id, created_at`.
5. Mở `/api/health`: `{"status":"ok","noOverlapGuard":true}` xác nhận DB truy cập được **và** ràng buộc chống đặt trùng còn tồn tại. Dùng làm endpoint cho uptime monitor (trả 503 khi lỗi).

Tự lưu trữ (VPS/Docker): `npm ci && npm run build && npm run db:deploy && npm start` sau reverse proxy HTTPS; tự thêm cron hệ thống gọi `/api/cron/sweep`. **Dockerfile chưa được viết/kiểm chứng.**

## 4. Lưu trữ ảnh (việc cần làm trước khi cho chủ sân tải ảnh ở production)

`src/server/storage/index.ts` chỉ hiện thực driver `local` (ghi vào `./uploads`, phục vụ qua `/uploads/*`). Trên Vercel filesystem là tạm thời nên hàm ghi **từ chối** thay vì âm thầm làm mất ảnh. Cần thêm một driver (S3/Vercel Blob/Supabase Storage) với cùng giao diện `saveImage/deleteImage/readUpload`; các kiểm tra “magic bytes”, giới hạn 5 MB, không nhận SVG nằm ở lớp trên và được giữ nguyên. Ảnh cơ sở mẫu (`/public/seed`) là SVG hư cấu.

## 5. Sao lưu & khôi phục (đã chạy thử cục bộ trên PostgreSQL 16)

Đã kiểm chứng thật: sao lưu → xoay vòng (`KEEP=2` giữ đúng 2 bản) → khôi phục vào DB trống (số `bookings`/`users`/`time_slots`/`audit_logs`/`_prisma_migrations` khớp bản gốc, ràng buộc `time_slots_no_overlap` còn nguyên) → khôi phục vào DB đã có dữ liệu thì **dừng, exit 1, không nhân đôi dòng** → `CONFIRM_OVERWRITE=yes` ghi đè được → file `.dump` bị sửa 1 byte thì checksum chặn → thiếu `TARGET_URL` thì từ chối. **Chưa thử** trên Neon/Supabase (cần `pg_dump` cùng phiên bản chính hoặc mới hơn máy chủ).

```bash
bash scripts/backup.sh                                   # → backups/sbb-<UTC>.dump + .sha256; giữ KEEP=14 bản
TARGET_URL="postgresql://…/db_moi" bash scripts/restore.sh backups/sbb-XXXX.dump   # chỉ vào DB TRỐNG; xung đột → dừng
CONFIRM_OVERWRITE=yes TARGET_URL=… bash scripts/restore.sh …                         # ghi đè có chủ đích
```

- Lịch đề xuất: mỗi ngày + trước mỗi lần deploy có migration; **chép ra nơi khác và mã hóa** (file chứa dữ liệu cá nhân của khách).
- Dịch vụ DB được quản lý (Neon/Supabase) có sao lưu/PITR riêng — dùng song song, đừng thay thế bằng script này.
- **Diễn tập khôi phục** ít nhất mỗi quý: khôi phục vào DB mới, chạy `npm run db:deploy`, mở `/api/health`, đối chiếu số đơn.
- Sau khôi phục, ảnh tải lên (object storage) là phần **không nằm trong dump** — sao lưu riêng.

## 6. Danh sách kiểm tra trước khi chạy thật

- [ ] `PAYMENT_DEMO_ENABLED=false`; thông báo rõ với chủ sân rằng **chuyển khoản do chủ sân xác nhận thủ công** (chưa có cổng VNPay/MoMo).
- [ ] `SESSION_SECRET`, `CRON_SECRET` là giá trị ngẫu nhiên riêng; không còn giá trị mẫu trong `.env`/biến môi trường.
- [ ] Không chạy seed; xóa/đổi mọi tài khoản `*@sbb.demo` nếu từng nạp nhầm.
- [ ] Cron chạy và `/api/health` được giám sát; có cảnh báo khi 503.
- [ ] SMTP cấu hình và đã gửi thử một email đặt lại mật khẩu thật; SPF/DKIM cho tên miền gửi.
- [ ] Object storage + driver (mục 4) nếu cho tải ảnh.
- [ ] Điều khoản/Chính sách bảo mật/Chính sách hủy ở `/admin/content` đã được **pháp lý rà soát** (nội dung mẫu chỉ là khung).
- [ ] Biên lai ghi rõ “không phải hóa đơn điện tử” — nếu cần hóa đơn VAT hợp lệ phải tích hợp nhà cung cấp hóa đơn điện tử.
- [ ] Đã chạy thử một lượt **trợ lý AI thật** (nếu bật `ANTHROPIC_API_KEY`) và đặt hạn mức chi tiêu; đã đọc `usage` để ước chi phí mỗi lượt trò chuyện.
- [ ] Sao lưu tự động + đã diễn tập khôi phục.
- [ ] `npm audit` được xem lại; theo dõi bản vá Prisma cho chuỗi `@prisma/config → effect` (công cụ lúc build/migrate, không nằm trên đường xử lý yêu cầu).
- [ ] Giới hạn tần suất dựa trên IP: đảm bảo proxy phía trước đặt đúng `X-Forwarded-For` (nếu không, mọi người dùng có thể bị tính chung một IP hoặc giả mạo IP).
- [ ] Bản đồ: thay tile OpenStreetMap công cộng bằng nhà cung cấp có hợp đồng nếu lưu lượng lớn.

## 7. Những gì CHƯA được kiểm chứng

Vercel/Neon/Supabase thật · Docker · SMTP thật · VNPay/MoMo (chưa tích hợp) · Anthropic API thật (chỉ client giả) · object storage · cron của Vercel · tải lớn (chỉ kiểm tra chỉ mục bằng `EXPLAIN` trên ~5.000 đơn; kiểm thử đồng thời ở mức 10–20 tiến trình) · trình đọc màn hình thật (chỉ kiểm tra tự động).
