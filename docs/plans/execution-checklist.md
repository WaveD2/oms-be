# OMS Mini — Execution Checklist (Backend)

> **Hướng dẫn sử dụng:**
> - `[ ]` = Chưa làm | `[x]` = Hoàn thành | `[~]` = Đang làm | `[!]` = Bị block / cần review
> - Mỗi task có **Tiêu chí Xác nhận (AC)** — chỉ tick `[x]` khi AC được thỏa mãn hoàn toàn.
> - Thứ tự thực hiện: Phase 1 → 2 → 3 → 3.5 → 4. Không được bỏ qua Phase.

## QUY TẮC TESTING BẮT BUỘC (Non-Negotiable)

> **Áp dụng từ Phase 2 trở đi. Mọi API / service function phải có test trước khi tick `[x]`.**

### Cấu trúc file test
- Unit test đặt cạnh file service: `*.service.spec.ts` (colocated)
- E2E test đặt trong `test/`: `*.e2e-spec.ts`
- Chạy test: `npm test` | Coverage: `npm run test:cov` | CI: `npm run test:ci`

### Mỗi `public` method trong Service BẮT BUỘC có đủ 3 loại test
| Loại | Ký hiệu | Mô tả |
|---|---|---|
| Happy Path | `[HAPPY PATH]` | Flow thành công bình thường |
| Error Path | `[ERROR PATH]` | Exception có thể dự đoán (404, 409, 400) |
| Edge Case | `[EDGE CASE]` | Điều kiện biên đặc thù của OMS |

### Mock rules
- `PrismaService`, `RedisService`, `BullMQ` → **luôn mock** trong unit test
- `class-validator`, math/Decimal → **không mock** — để chạy thật
- Luôn gọi `jest.clearAllMocks()` trong `beforeEach`

### Coverage threshold (CI sẽ fail nếu dưới ngưỡng)
- Branches: **80%** | Functions: **85%** | Lines: **85%** | Statements: **85%**

### Forbidden patterns
- ❌ Tên test mơ hồ: `it('should work')` → ✅ Mô tả input + expected output
- ❌ `expect(result).toBeTruthy()` → ✅ Assert exact shape
- ❌ Không assert mock calls cho logic quan trọng
- ❌ Bỏ qua Concurrency Test cho OrdersService

---

---

## PHASE 1 — Kiến trúc Hạ tầng & Database

### 1.1 Khởi tạo Project & Prisma
- [x] **[P1-01]** Khởi tạo NestJS project (`nest new oms-backend`), cấu hình TypeScript strict mode.
- [x] **[P1-02]** Cài đặt dependencies: `@prisma/client`, `prisma`, `@nestjs/config`, `dotenv`.
- [x] **[P1-03]** Chạy `npx prisma init` — sinh ra `prisma/schema.prisma` và `.env` với `DATABASE_URL`.
- [x] **[P1-04]** Cấu hình `.env` và `.env.example`. Thêm `.env` vào `.gitignore`.

> **AC P1-01→04:** Project chạy được `npm run start:dev` không lỗi. File `prisma/schema.prisma` tồn tại.

---

### 1.2 Thiết kế Prisma Schema
- [x] **[P1-05]** Định nghĩa model `Ingredient`:
  - Trường: `id` (UUID), `name` (String), `unit` (String — chỉ lưu base unit: `'g'`, `'ml'`, `'pcs'`), `stock_quantity` (Decimal — `@db.Decimal(10,2)`), `deleted_at` (DateTime?), `created_at` (DateTime).
  - **Ràng buộc:** `unit` không được lưu `'kg'` hay `'liter'` — enforce bằng validation layer, không phải DB constraint.
- [x] **[P1-06]** Định nghĩa model `Dish`:
  - Trường: `id` (UUID), `name` (String), `price` (Decimal — `@db.Decimal(10,2)`), `is_active` (Boolean, default: true), `deleted_at` (DateTime?), `created_at` (DateTime).
- [x] **[P1-07]** Định nghĩa model `Recipe` (Pivot Table):
  - Trường: `id` (UUID), `dish_id` (UUID FK → Dish), `ingredient_id` (UUID FK → Ingredient), `quantity_required` (Decimal — `@db.Decimal(10,2)`, luôn tính theo Base Unit).
  - **Ràng buộc:** `DECIMAL` không được dùng `Float` — ghi chú rõ trong schema comment.
- [x] **[P1-08]** Định nghĩa model `Order`:
  - Trường: `id` (UUID), `status` (Enum: `PENDING` / `COMPLETED` / `FAILED_OUT_OF_STOCK`), `total_price` (Decimal), `created_at` (DateTime).
- [x] **[P1-09]** Định nghĩa model `OrderItem`:
  - Trường: `id` (UUID), `order_id` (UUID FK → Order), `dish_id` (UUID FK → Dish), `quantity` (Int).
- [x] **[P1-10]** Định nghĩa model `IdempotencyKey`:
  - Trường: `key` (String, `@id`), `response` (Json), `created_at` (DateTime). TTL 24h xử lý ở application layer.

> **AC P1-05→10:** Toàn bộ model không dùng `Float`. Mọi trường tiền tệ và định lượng dùng `Decimal`. Enum `OrderStatus` được khai báo đúng.

---

### 1.3 Index & Migration
- [x] **[P1-11]** Đánh Index B-Tree cho tất cả Foreign Key: `dish_id`, `ingredient_id`, `order_id` trên các bảng liên quan.
- [x] **[P1-12]** Thêm Index cho `idempotency_keys.key` (đã là `@id`, kiểm tra lại).
- [x] **[P1-13]** Thêm Index cho `ingredients.deleted_at` và `dishes.deleted_at` (phục vụ soft-delete filter).
- [x] **[P1-14]** Chạy `npx prisma migrate dev --name init` — kiểm tra file migration sinh ra đúng `snake_case`, không có kiểu `FLOAT`.

> **AC P1-11→14:** File SQL migration không chứa `FLOAT`. Tất cả FK có index. Lệnh migrate không lỗi.

---

## PHASE 2 — Seed Data & Master Data APIs

### 2.1 Seed Script
- [x] **[P2-01]** Viết `prisma/seed.ts`. Dữ liệu mẫu bắt buộc:
  - Ít nhất 5 `Ingredient` (VD: Thịt bò `5000g`, Bánh mì `100pcs`, Rau xà lách `2000g`, Tương ớt `1000ml`, Phô mai `3000g`).
  - Ít nhất 3 `Dish` (VD: Burger Bò, Salad Bò, Burger Phô mai).
  - `Recipe` đầy đủ cho từng Dish — tất cả `quantity_required` theo Base Unit (gram/ml/pcs).
- [x] **[P2-02]** Seed script phải dùng `upsert` (không phải `create`) để idempotent — chạy nhiều lần không lỗi duplicate.
- [x] **[P2-03]** Cấu hình `package.json` → `"prisma": { "seed": "ts-node prisma/seed.ts" }`. Chạy `npx prisma db seed` thành công.

> **AC P2-01→03:** Chạy seed 2 lần liên tiếp không lỗi. DB có đủ dữ liệu. Không có giá trị kg/liter trong cột `unit`.

---

### 2.2 Module Ingredients
- [x] **[P2-04]** Tạo `IngredientsModule`, `IngredientsController`, `IngredientsService`, `IngredientsRepository`.
- [x] **[P2-05]** Viết DTO `GetIngredientsQueryDto`: validate `page` (Int, min 1), `limit` (Int, min 1, max 100), `search` (String optional), `sortBy` (`name` | `stock_quantity`), `sortOrder` (`asc` | `desc`).
- [x] **[P2-06]** Implement `GET /api/v1/ingredients`:
  - Áp dụng filter `deleted_at IS NULL`.
  - Hỗ trợ pagination offset-based.
  - Hỗ trợ `search` theo `name` (case-insensitive `ilike`).
  - Response: `{ success: true, data: [...], meta: { page, limit, total, totalPages } }`.

> **AC P2-04→06:** Postman `GET /api/v1/ingredients?page=1&limit=2&search=bò` trả về đúng format, đúng data, không N+1 query (kiểm tra Prisma log).

---

### 2.3 Module Dishes
- [x] **[P2-07]** Tạo `DishesModule`, `DishesController`, `DishesService`, `DishesRepository`.
- [x] **[P2-08]** Implement `GET /api/v1/dishes`:
  - Dùng Prisma `include: { recipes: { include: { ingredient: true } } }` — 1 query duy nhất.
  - Filter `deleted_at IS NULL` cho cả `Dish` và `Ingredient` trong include.
  - Hỗ trợ pagination, search, sort tương tự Ingredients.
- [x] **[P2-09]** Implement `DELETE /api/v1/dishes/:id` (Soft Delete):
  - Kiểm tra Dish tồn tại, chưa bị xóa.
  - Set `deleted_at = NOW()`.
  - Response: `{ success: true, data: null }` với HTTP `200`.
- [x] **[P2-10]** Implement `DELETE /api/v1/ingredients/:id` (Soft Delete với Integrity Check):
  - Kiểm tra Ingredient tồn tại, chưa bị xóa.
  - **Bắt buộc:** Kiểm tra xem Ingredient có đang được tham chiếu bởi bất kỳ `Recipe` nào không (join với Dish chưa bị xóa).
  - Nếu có → trả về `409 Conflict` với `error.code: "INGREDIENT_IN_USE"`, `details: [{ dish_id, dish_name }]`.
  - Nếu không → set `deleted_at = NOW()`.

> **AC P2-07→10:** Xóa Ingredient đang dùng trong Recipe → nhận `409`. Xóa Ingredient không dùng → nhận `200`. Ingredient đã xóa không xuất hiện trong `GET /api/v1/ingredients`.

---

## PHASE 3 — Core Order Engine & Audit Logging

### 3.1 Module Orders — Cấu trúc
- [ ] **[P3-01]** Tạo `OrdersModule`, `OrdersController`, `OrdersService`, `OrdersRepository`.
- [ ] **[P3-02]** Viết `CreateOrderDto`:
  - `items`: Array (min length 1) của `{ dishId: UUID, quantity: Int (min 1) }`.
  - `idempotencyKey`: String (UUID v4) — đọc từ header `Idempotency-Key` qua custom decorator.
- [ ] **[P3-03]** Viết `IdempotencyInterceptor`: Trước khi vào handler, kiểm tra `idempotency_keys` table. Nếu key tồn tại và chưa hết 24h → trả về response đã cache ngay lập tức, không gọi service.

> **AC P3-01→03:** Gửi 2 request giống hệt nhau với cùng `Idempotency-Key` → response thứ 2 trả về đúng response thứ 1, DB không tạo thêm Order mới.

---

### 3.2 Core Engine — Luồng Xử lý Đơn hàng
- [ ] **[P3-04]** **Bước Aggregation:** Từ `items[]`, load tất cả `Recipe` của các `dishId` liên quan. Tính `Map<ingredientId, totalRequired>` bằng cách cộng dồn `quantity_required * item.quantity` cho mọi item.
- [ ] **[P3-05]** **Bước Pessimistic Locking:** Mở `prisma.$transaction(async (tx) => { ... })`. Bên trong transaction, dùng raw query `SELECT ... FOR UPDATE` để lock các dòng `Ingredient` tương ứng. Lấy `stock_quantity` thực tế tại thời điểm lock.
- [ ] **[P3-06]** **Bước Validation:** So sánh từng `totalRequired` với `stock_quantity` đã lock. Gom tất cả ingredient thiếu vào mảng `missingIngredients: [{ ingredientId, name, required, available, shortage }]`.
- [ ] **[P3-07]** **Audit Logging (FAILED path):** Nếu `missingIngredients.length > 0`:
  - **Ngoài transaction đang lock** (dùng `prisma` client gốc, không phải `tx`): Tạo `Order` status `FAILED_OUT_OF_STOCK` + các `OrderItem` tương ứng.
  - Ném `BadRequestException` với `{ error.code: "OUT_OF_STOCK", details: missingIngredients }`.
  - Transaction lock tự động rollback — kho không thay đổi.
- [ ] **[P3-08]** **Atomic Deduction (SUCCESS path):** Nếu kho đủ, trong cùng `tx`:
  - Chạy `UPDATE ingredients SET stock_quantity = stock_quantity - $required WHERE id = $id` cho từng ingredient.
  - Tạo `Order` status `COMPLETED` + `OrderItem` records.
  - Tính `total_price` = tổng `dish.price * item.quantity`.
  - Lưu `idempotency_key` + response vào bảng `IdempotencyKey`.
  - Commit transaction.

> **AC P3-04→08:**
> - Happy path: HTTP `201`, Order `COMPLETED`, `stock_quantity` giảm đúng theo Base Unit.
> - Fail path: HTTP `400`, kho không đổi, DB có row `FAILED_OUT_OF_STOCK` với đầy đủ `OrderItem`.
> - Không bao giờ `stock_quantity < 0`.

---

## PHASE 3.5 — API Contract & Cross-Cutting Concerns

### 3.5.1 Response Contract
- [ ] **[P35-01]** Tạo `ResponseInterceptor` (global): Wrap mọi response thành `{ success: true, data: <payload>, meta?: {...} }`.
- [ ] **[P35-02]** Tạo `GlobalExceptionFilter` (global): Catch mọi exception, trả về `{ success: false, error: { code, message, details? } }`. Ẩn stack trace khi `NODE_ENV=production`.

> **AC:** Mọi API — kể cả lỗi 404, 500 — đều trả về đúng envelope format. Không có response nào ra ngoài format này.

---

### 3.5.2 Error Codes Registry
- [ ] **[P35-03]** Tạo file `src/common/constants/error-codes.ts` định nghĩa tất cả error code dưới dạng enum/constant:
  - `VALIDATION_ERROR`, `OUT_OF_STOCK`, `DISH_NOT_FOUND`, `INGREDIENT_NOT_FOUND`, `INGREDIENT_IN_USE`, `IDEMPOTENCY_CONFLICT`, `INTERNAL_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `RATE_LIMIT_EXCEEDED`.

> **AC:** Không có magic string error code nào trong codebase. Tất cả dùng từ registry.

---

### 3.5.3 Validation Layer
- [ ] **[P35-04]** Cài `class-validator`, `class-transformer`. Đăng ký `ValidationPipe` global trong `main.ts` với options: `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- [ ] **[P35-05]** Kiểm tra lại toàn bộ DTO đã viết ở Phase 2 & 3 — đảm bảo mọi field có đủ decorator validate.
- [ ] **[P35-06]** `GlobalExceptionFilter` phải bắt `ValidationException` và map sang `{ error.code: "VALIDATION_ERROR", details: [{ field, message }] }`.

> **AC:** Gửi request thiếu field bắt buộc → nhận `400` với `details` chỉ rõ field nào sai.

---

### 3.5.4 Security
- [ ] **[P35-07]** Cài `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`. Tạo `AuthModule` với `JwtStrategy`.
- [ ] **[P35-08]** Đăng ký `JwtAuthGuard` làm global guard trong `AppModule`. Tạo decorator `@Public()` để bypass guard cho `/health` và `/metrics`.
- [ ] **[P35-09]** Cài `@nestjs/throttler`. Cấu hình global: `ttl: 60, limit: 60`. Override riêng `POST /api/v1/orders`: `ttl: 60, limit: 10`.
- [ ] **[P35-10]** Cài `helmet` — đăng ký trong `main.ts` để set security headers.

> **AC:** Request không có JWT → `401`. Request vượt rate limit → `429`. `/health` không cần JWT.

---

### 3.5.5 Observability
- [ ] **[P35-11]** Cài `pino-http` (hoặc `winston`). Cấu hình logger với format JSON, output ra stdout.
- [ ] **[P35-12]** Tạo `TraceInterceptor` (global): Sinh `traceId` (UUID v4) cho mỗi request, lưu vào `AsyncLocalStorage`. Inject `traceId` vào mọi log call trong vòng đời request.
- [ ] **[P35-13]** Mỗi log entry bắt buộc có: `timestamp`, `level`, `traceId`, `userId` (từ JWT), `method`, `path`, `statusCode`, `durationMs`.
- [ ] **[P35-14]** Log levels: `INFO` cho request thành công, `WARN` cho `FAILED_OUT_OF_STOCK`, `ERROR` cho exception 5xx. Không log password, token, raw JWT.

> **AC:** Gửi 1 request → log stdout có đủ 8 trường bắt buộc. Không có token nào xuất hiện trong log.

---

### 3.5.6 API Versioning
- [ ] **[P35-15]** Cấu hình `VersioningType.URI` trong `main.ts`. Set `defaultVersion: '1'`.
- [ ] **[P35-16]** Đổi prefix tất cả controller sang `/api/v1/...`. Kiểm tra lại toàn bộ route.

> **AC:** `GET /api/v1/ingredients` hoạt động. `GET /api/ingredients` trả về `404`.

---

### 3.5.7 Healthcheck & Monitoring
- [ ] **[P35-17]** Cài `@nestjs/terminus`. Tạo `HealthController` expose `GET /health` (không cần auth).
  - Check: `PrismaHealthIndicator` (DB ping), `MemoryHealthIndicator` (heap < 300MB), `DiskHealthIndicator` (storage > 10%).
- [ ] **[P35-18]** Cài `@willsoto/nestjs-prometheus`. Expose `GET /metrics` (Prometheus format, không cần auth).
  - Metric bắt buộc: `http_requests_total` (counter), `http_request_duration_ms` (histogram), `orders_created_total` (counter by status).

> **AC:** `GET /health` trả về `{ "status": "ok" }` khi DB up. `GET /metrics` trả về text Prometheus format.

---

## PHASE 4 — Testing & Quality Assurance

### 4.1 Môi trường Test
- [ ] **[P4-01]** Cấu hình Jest với `ts-jest`. Tạo file `jest.config.ts`.
- [ ] **[P4-02]** Tạo database test riêng biệt (`DATABASE_URL_TEST` trong `.env.test`). Viết helper `resetDatabase()` chạy `prisma migrate reset --force` trước mỗi test suite.
- [ ] **[P4-03]** Viết `test/helpers/seed-test-data.ts` — seed data chuẩn Base Unit cho test (Thịt bò: `300g` — đủ cho đúng 2 Burger Bò `150g/burger`).

> **AC:** Chạy `npm run test` từ đầu trên DB trống không lỗi setup.

---

### 4.2 Unit/Integration Test — Happy Path
- [ ] **[P4-04]** Test: `POST /api/v1/orders` với giỏ hàng đủ nguyên liệu.
  - Assert: HTTP `201`.
  - Assert: Response `data.status === 'COMPLETED'`.
  - Assert: `stock_quantity` của Thịt bò trong DB giảm đúng `150g` (từ `300g` → `150g`).
  - Assert: `OrderItem` được tạo đúng.

> **AC:** Test pass, không có assertion nào bị skip.

---

### 4.3 Unit/Integration Test — Audit Log Path
- [ ] **[P4-05]** Test: `POST /api/v1/orders` với giỏ hàng thiếu nguyên liệu (yêu cầu `305g` Thịt bò, kho chỉ có `300g`).
  - Assert: HTTP `400`.
  - Assert: `error.code === 'OUT_OF_STOCK'`.
  - Assert: `details` chứa entry cho Thịt bò với `shortage: 5`.
  - Assert: `stock_quantity` trong DB **không thay đổi** (vẫn `300g`).
  - Assert: DB có đúng 1 row `Order` với `status === 'FAILED_OUT_OF_STOCK'`.
  - Assert: `OrderItem` của Order thất bại đó tồn tại đầy đủ.

> **AC:** Tất cả 6 assertion pass.

---

### 4.4 Concurrency Test — Race Condition
- [ ] **[P4-06]** Setup: Seed kho Thịt bò = `300g`. Mỗi Order yêu cầu `150g` (1 Burger Bò).
- [ ] **[P4-07]** Bắn đồng thời 5 request `POST /api/v1/orders` bằng `Promise.all([...5 requests...])`.
- [ ] **[P4-08]** Assert sau khi tất cả resolve:
  - Đúng **2** response có `status === 'COMPLETED'`.
  - Đúng **3** response có `status === 'FAILED_OUT_OF_STOCK'` (hoặc HTTP `400`).
  - `stock_quantity` Thịt bò trong DB = **`0g`** (không âm, không dương).
  - Tổng số `Order` trong DB = **5** (2 COMPLETED + 3 FAILED).

> **AC:** Tất cả assertion pass. `stock_quantity` không bao giờ < 0.

---

### 4.5 Test — Idempotency
- [ ] **[P4-09]** Gửi 2 request `POST /api/v1/orders` với cùng `Idempotency-Key`.
  - Assert: Cả 2 response giống hệt nhau (same `orderId`, same `status`).
  - Assert: DB chỉ có **1** Order được tạo (không phải 2).

> **AC:** Test pass.

---

### 4.6 Test — Soft Delete Integrity
- [ ] **[P4-10]** Test xóa `Ingredient` đang được dùng trong `Recipe` → Assert `409 Conflict`.
- [ ] **[P4-11]** Test xóa `Ingredient` không được dùng → Assert `200`, `deleted_at` được set.
- [ ] **[P4-12]** Test `GET /api/v1/ingredients` sau khi soft-delete → Assert ingredient đã xóa không xuất hiện.

> **AC:** Tất cả 3 test pass.

---

## TỔNG KẾT TIẾN ĐỘ

| Phase | Tổng Tasks | Hoàn thành | Tỷ lệ |
|---|---|---|---|
| Phase 1 — Infrastructure & DB | 14 | 14 | 100% |
| Phase 2 — Seed & Master APIs | 10 | 10 | 100% |
| Phase 3 — Core Order Engine | 8 | 0 | 0% |
| Phase 3.5 — API Contract | 18 | 0 | 0% |
| Phase 4 — Testing & QA | 12 | 0 | 0% |
| **TỔNG** | **62** | **0** | **0%** |

---

## RÀNG BUỘC KHÔNG ĐƯỢC VI PHẠM (Non-Negotiable Rules)

1. **Tuyệt đối không dùng `Float`** cho bất kỳ trường định lượng hay tiền tệ nào trong DB.
2. **Tuyệt đối không hard delete** `Ingredient` hoặc `Dish`.
3. **Tuyệt đối không trừ kho từng món riêng lẻ** — phải Aggregation trước.
4. **Tuyệt đối không để `stock_quantity` âm** — Pessimistic Lock là bắt buộc.
5. **Order `FAILED_OUT_OF_STOCK` phải được lưu** ngoài transaction rollback.
6. **Không log PII** (password, token, raw JWT) dưới bất kỳ hình thức nào.
7. **Mọi API (trừ `/health`, `/metrics`) phải có JWT Auth** — không có route public nào khác.
