# Hệ thống OMS Mini (Bếp Trung Tâm) - Bản Vẽ Kỹ Thuật & Kế Hoạch Triển Khai Backend

## PHẦN 1: PHÂN TÍCH NGHIỆP VỤ & XỬ LÝ EDGE CASES (BUSINESS LOGIC)

### 1. Quản lý Dữ liệu Nền tảng (Master Data Management)
Hệ thống OMS xoay quanh 3 thực thể lõi tạo thành chuỗi cung ứng của Bếp:
- **Nguyên liệu (Ingredients):** Đơn vị cấu thành nhỏ nhất (VD: Thịt bò, Bánh mì, Tương ớt). Bắt buộc phải có `stock_quantity` (số lượng tồn kho hiện tại) và `unit` (đơn vị đo lường). 
  - **Quy tắc Bắt buộc (Base Unit Rule):** Toàn bộ hệ thống phải quy đổi và lưu trữ dưới dạng đơn vị nhỏ nhất (Base Unit - VD: gram, ml, pcs). Tuyệt đối cấm lưu theo kg/lít trong Database để tránh sai số và nổ logic khi trừ kho (UoM Mismatch). Mọi giao dịch nhập/xuất kho phải được thực hiện thông qua cập nhật nguyên vị (atomic update).
- **Món ăn (Dishes):** Sản phẩm hoàn thiện bán cho khách hàng (VD: Burger Bò). Có giá bán (`price`) và trạng thái kinh doanh (`is_active`).
- **Công thức (Recipes):** Bảng Pivot nối giữa `Dishes` và `Ingredients`. Một món ăn chứa N nguyên liệu, mỗi nguyên liệu yêu cầu một định lượng `quantity_required` cụ thể (tính theo Base Unit).

### 2. Logic Tính Toán & Trừ Tồn Kho (Core Order Processing)
Khi một Đơn hàng (Order) được tạo với nhiều món ăn (Order Items), hệ thống không được trừ kho theo từng món riêng rẽ, mà BẮT BUỘC phải qua 3 bước **Gom nhóm - Đối chiếu - Khấu trừ**:

*   **Bước 1: Bóc tách & Gom nhóm (Aggregation):**
    Phân rã toàn bộ giỏ hàng thành nguyên liệu gốc. Nếu khách đặt [2 Burger Bò] + [1 Salad Bò], hệ thống phải cộng dồn: `(2 * 150g Thịt bò) + (1 * 100g Thịt bò) = 400g Thịt bò cần thiết`.
*   **Bước 2: Đối chiếu & Khóa (Validation & Locking):**
    Khoá các dòng dữ liệu của nguyên liệu liên quan trong Database (Pessimistic Locking). So sánh `tổng lượng cần <= tồn kho hiện tại`.
*   **Bước 3: Khấu trừ Nguyên tử (Atomic Deduction):**
    Chỉ khi BẤT KỲ nguyên liệu nào cũng thỏa mãn quy tắc tồn kho, hệ thống thực thi lệnh trừ kho đồng loạt trong một Database Transaction duy nhất. Thiết lập trạng thái Đơn hàng thành công `COMPLETED`.

### 3. Các Rủi Ro Cốt Lõi (Critical Edge Cases)
*   **Edge Case 1: Bẫy quy đổi Đơn vị đo lường (UoM Mismatch) & Sai số thập phân:**
    *Tình huống:* Trong bảng recipes, user nhập cần "0.1 kg" thịt bò, nhưng trong kho ingredients lại lưu theo "gram". 1000g - 0.1kg sẽ làm nổ logic hệ thống.
    *Giải pháp bắt buộc:* Quy đổi và lưu trữ mọi định lượng về Base Unit (gram, ml). PostgreSQL KHÔNG ĐƯỢC dùng kiểu `FLOAT`. Bắt buộc dùng kiểu `DECIMAL(10, 2)` (hoặc Integer nếu là mg/ml) tại DB để tránh sai số thập phân.
*   **Edge Case 2: Race Condition cực đoan (Cạnh tranh đồng thời):**
    *Tình huống:* Kho còn đúng 150g Thịt bò (Đủ cho 1 Burger). User A và User B cùng bấm nút "Đặt Hàng" vào chính xác cùng 1 mili-giây.
    *Giải pháp bắt buộc:* Dùng `SELECT ... FOR UPDATE` (Pessimistic Locking) trong Prisma Transaction để ép các request đến cùng lúc phải xếp hàng chờ nhau xử lý tuần tự tại tầng Database.
*   **Edge Case 3: Lưu vết Đơn hàng lỗi (Audit Logging):**
    *Tình huống:* Hệ thống báo thiếu kho -> Throw Error -> Đơn hàng bốc hơi (không được lưu). Kế toán không thống kê được "sản phẩm nào hụt bao nhiêu đơn vị bán?".
    *Giải pháp bắt buộc:* Tách lệnh tạo Order hỏng (trạng thái `FAILED_OUT_OF_STOCK`) ra khỏi cụm Rollback trừ kho để lưu lại vết đơn hàng trước khi đẩy lỗi 400 (`Bad Request`) về cho Client.
*   **Edge Case 4: Trạng thái bấp bênh khi Transaction Timeout:**
    *Tình huống:* Đứt kết nối cáp mạng của Node.js khi chưa Commit Transaction.
    *Giải pháp bắt buộc:* ACID của PostgreSQL sẽ tự động Rollback toàn bộ transaction. Tồn kho phục hồi nguyên trạng. Cần có Logging báo lỗi 500 rõ ràng.

---

## PHẦN 2: KẾ HOẠCH TRIỂN KHAI CHI TIẾT (MASTER EXECUTION PLAN) - STRICT BACKEND ONLY

### Phase 1: Kiến trúc Hạ tầng & Database (Infrastructure & Database)
*   **Mô tả:** Khởi tạo Backend Project, cấu hình Database và Prisma Schema chuẩn, áp dụng luật Base Unit.
*   **Các bước thực hiện:**
    1.  Khởi tạo Prisma: `npx prisma init`.
    2.  Thiết kế các thực thể (Models) trong `schema.prisma`. **Luật Base Unit (VD: gram, ml)** phải được áp dụng trên toàn bộ Cấu trúc:
        *   `ingredients`: id, name, unit (luôn lưu giá trị base string, VD: 'g', 'ml'), stock_quantity (Decimal), created_at
        *   `dishes`: id, name, price, created_at
        *   `recipes`: id, dish_id, ingredient_id, quantity_required (Decimal - luôn tính theo base unit)
        *   `orders`: id, status (PENDING/COMPLETED/FAILED_OUT_OF_STOCK), total_price
        *   `order_items`: id, order_id, dish_id, quantity
    3.  Đánh Index (B-Tree) đầy đủ cho các trường Khóa ngoại (`dish_id`, `ingredient_id`, `order_id`).
*   **Tiêu chí hoàn thành (DoD):**
    *   Lệnh `npx prisma migrate dev` sinh ra cấu trúc bảng PostgreSQL chuẩn xác dạng `snake_case`.

### Phase 2: Dữ liệu mẫu & API Master Data (Seeding & Master APIs)
*   **Mô tả:** Nạp dữ liệu giả lập chuẩn Base Unit và xây dựng API đọc Master Data.
*   **Các bước thực hiện:**
    1.  Viết Script `prisma/seed.ts`. Lưu ý chèn nguyên liệu bằng **Base Unit** (Ví dụ: lưu 5000g thay vì 5kg), món ăn và công thức tương ứng.
    2.  Backend NestJS: Tạo Module `IngredientsModule` và `DishesModule`.
    3.  Viết API `GET /api/ingredients` (Lấy danh sách tồn kho hiện tại).
    4.  Viết API `GET /api/dishes`. Sử dụng Prisma `include: { recipes: { include: { ingredient: true } } }` để lấy toàn bộ công thức đính kèm.
*   **Tiêu chí hoàn thành (DoD):**
    *   Chạy script seed nạp thành công Database (không lỗi FK).
    *   Postman request 2 API GET trả về JSON chuẩn, Prisma Log không bị dính "N+1 query problem".

### Phase 3: Trái tim Hệ thống & Lưu vết Lỗi (Core Engine & Audit Logging)
*   **Mô tả:** Xây dựng luồng Transaction trừ kho kết hợp Lưu vết Đơn hàng bị từ chối do Out-of-stock (Audit Logging).
*   **Các bước thực hiện:**
    1.  Tạo `OrdersModule` với API `POST /api/orders` (Payload: mảng `dishId` và `batch_quantity`).
    2.  *Bước Gom dữ liệu:* Calculate tổng lượng nguyên liệu yêu cầu (ở dạng Base Unit) của cả giỏ hàng.
    3.  *Pessimistic Locking:* Mở luồng Transaction bằng `prisma.$transaction`. Dùng `SELECT ... FOR UPDATE` lấy tồn kho thật trong database.
    4.  *Audit Logging (Thất bại do Thiếu kho):* Nếu check thấy `stock_quantity < aggregated_quantity`, tạo một Order mới nằm riêng Database độc lập đánh dấu trạng thái `FAILED_OUT_OF_STOCK`. Sau đó ném `BadRequestException({ missing_ingredients: [...] })` ngắt quy trình.
    5.  *Thực thi Thành công:* Nếu Kho đủ, chạy lệnh `UPDATE` trừ đi toàn bộ nguyên liệu tương ứng + tạo Order trạng thái `COMPLETED` trong cùng 1 Transaction khóa chặt.
*   **Tiêu chí hoàn thành (DoD):**
    *   Postman gửi Request có đủ đồ -> HTTP `201`, Order được tạo (COMPLETED), Tồn Kho giảm chính xác ở mức Base Unit.
    *   Postman gửi Request thiếu đồ -> HTTP `400`. **Bắt buộc:** Kho không thay đổi, Trả về JSON list các chất thiếu, VÀ Database vẫn đẻ ra một bản ghi Order mang danh `FAILED_OUT_OF_STOCK` có chứa Order Items để Audit.

### Phase 3.5: Chuẩn Hóa API Contract & Cross-Cutting Concerns

#### 3.5.1 Response Contract (Chuẩn hóa cấu trúc trả về cho FE)
Mọi API response đều phải tuân theo envelope format thống nhất:
```json
// Success
{ "success": true, "data": <payload>, "meta": { "page": 1, "total": 100 } }

// Error
{ "success": false, "error": { "code": "OUT_OF_STOCK", "message": "...", "details": [...] } }
```

#### 3.5.2 Error Handling Format
- Tất cả exception phải được bắt tại một `GlobalExceptionFilter` duy nhất.
- Không để lộ stack trace ra ngoài môi trường production.
- Mỗi loại lỗi nghiệp vụ phải có `error.code` định danh rõ ràng (VD: `OUT_OF_STOCK`, `DISH_NOT_FOUND`, `VALIDATION_ERROR`).

#### 3.5.3 HTTP Status Convention
| Tình huống | HTTP Status |
|---|---|
| Tạo resource thành công | `201 Created` |
| Đọc / Cập nhật thành công | `200 OK` |
| Thiếu kho / Validation thất bại | `400 Bad Request` |
| Không tìm thấy resource | `404 Not Found` |
| Lỗi hệ thống / DB timeout | `500 Internal Server Error` |
| Rate limit bị vượt | `429 Too Many Requests` |
| Chưa xác thực | `401 Unauthorized` |
| Không có quyền | `403 Forbidden` |

#### 3.5.4 Security
- **Authentication:** Toàn bộ API (trừ healthcheck) phải được bảo vệ bằng JWT Bearer Token qua `AuthGuard`.
- **Rate Limiting:** Áp dụng `ThrottlerModule` của NestJS. Giới hạn mặc định: 60 request/phút/IP. Endpoint `POST /api/orders` giới hạn chặt hơn: 10 request/phút/user.
- **Input Sanitization:** Không cho phép raw SQL injection qua Prisma parameterized queries (mặc định). Validate và strip toàn bộ field không khai báo trong DTO.

#### 3.5.5 Idempotency
- `POST /api/orders` phải hỗ trợ header `Idempotency-Key` (UUID v4 do client sinh).
- Server lưu `idempotency_key` vào bảng `idempotency_keys` (TTL 24h). Nếu key đã tồn tại, trả lại response gốc đã cache mà không xử lý lại.
- Mục tiêu: Chặn double-submit khi client retry do network timeout.

#### 3.5.6 Observability (Logging & Tracing)
- **Structured Logging:** Dùng `pino` hoặc `winston` với format JSON. Mỗi log entry bắt buộc có: `timestamp`, `level`, `traceId`, `userId`, `method`, `path`, `durationMs`.
- **Trace ID:** Sinh `traceId` (UUID) tại `RequestInterceptor` và gắn vào mọi log trong vòng đời của request đó (dùng `AsyncLocalStorage`).
- **Log Levels:** `INFO` cho happy path, `WARN` cho `FAILED_OUT_OF_STOCK`, `ERROR` cho exception không mong đợi.
- **Không log PII:** Tuyệt đối không ghi thông tin nhạy cảm (password, token) vào log.

#### 3.5.7 Validation Layer
- Dùng `class-validator` + `class-transformer` kết hợp `ValidationPipe` global trong NestJS.
- Bật `whitelist: true` (strip unknown fields) và `forbidNonWhitelisted: true` (throw error nếu có field lạ).
- Mọi DTO phải khai báo đầy đủ decorator: `@IsUUID`, `@IsInt`, `@Min(1)`, `@IsDecimal`, v.v.
- Lỗi validation phải trả về `400` với `error.code: "VALIDATION_ERROR"` và `details` là mảng các field lỗi.

#### 3.5.8 Soft Delete & Data Integrity
- Các entity `Dish` và `Ingredient` phải có trường `deleted_at TIMESTAMP NULL`.
- **Không dùng hard delete.** Mọi lệnh "xóa" chỉ set `deleted_at = NOW()`.
- **Ràng buộc nghiệp vụ:** Không được soft-delete một `Ingredient` đang được tham chiếu bởi `Recipe` đang active. Phải kiểm tra trước và trả về lỗi `409 Conflict`.
- Mọi query đọc dữ liệu phải thêm điều kiện `WHERE deleted_at IS NULL` (có thể dùng Prisma middleware để tự động hóa).

#### 3.5.9 API Versioning
- Áp dụng URI versioning: `/api/v1/...`.
- Cấu hình `VersioningType.URI` trong NestJS `main.ts`.
- Mặc định version là `v1`. Khi có breaking change, tạo `v2` song song, không xóa `v1` ngay.

#### 3.5.10 Pagination & Filtering
- Mọi API trả về danh sách (`GET /api/v1/ingredients`, `GET /api/v1/dishes`) phải hỗ trợ:
  - `?page=1&limit=20` (cursor-based hoặc offset-based, mặc định limit=20, max=100).
  - `?search=<keyword>` (tìm kiếm theo `name`, case-insensitive).
  - `?sortBy=name&sortOrder=asc`.
- Response phải có `meta: { page, limit, total, totalPages }`.

#### 3.5.11 Healthcheck & Monitoring
- Expose endpoint `GET /health` (không cần auth) dùng `@nestjs/terminus`.
- Kiểm tra: DB connectivity (`PrismaHealthIndicator`), disk space, memory heap.
- Response format:
```json
{ "status": "ok", "info": { "database": { "status": "up" } }, "details": { ... } }
```
- Endpoint `/metrics` (Prometheus format) expose qua `@willsoto/nestjs-prometheus` để tích hợp Grafana.

---

### Phase 4: Đảm Bảo Chất Lượng & Testing (SQA & Testing)
*   **Mô tả:** Chạy Testing nghiêm ngặt để chứng minh khả năng chặn Bug ở Cấp độ Hệ thống.
*   **Các bước thực hiện:**
    1.  Thiết lập môi trường Jest với Database Test riêng (reset sau mỗi Suite). Dùng Mock Data đã convert về Base Unit.
    2.  Viết Unit/Integration Test 1 (Happy Path): Kiểm thử thành công hoàn toàn.
    3.  Viết Unit/Integration Test 2 (Audit Log Path): Tạo giỏ hàng thiếu đồ (Thiếu 5g Bò), verify HTTP response 400. Kéo Database Orders để verify có row `FAILED_OUT_OF_STOCK` vừa được sinh ra.
    4.  Viết **Concurrency Test (Quan trọng nhất)**: Sử dụng hàm `Promise.all` bắn đồng thời 5 Orders tới API POST ở Phase 3. Setup kho chỉ đủ duy nhất chịu được 2 request (Thịt bò 150*2).
*   **Tiêu chí hoàn thành (DoD):**
    *   Mọi bài Test trả kết quả Pass.
    *   *Concurrency Test:* Hệ gen ra **đúng 2 request COMPLETED (Kho bị trừ đi chuẩn 300g)** và **đúng 3 request FAILED_OUT_OF_STOCK**. Kho cam kết không bao giờ sinh ra số Hữu tỷ Âm (`-xx gram`).
