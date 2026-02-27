# Infrastructure & Project Setup Master Plan

## 1. System Architecture Overview (Tổng quan hạ tầng)

Hệ thống OMS Backend được thiết kế theo kiến trúc Microservices-ready, tối ưu hóa cho High-Performance và Background Processing. Các thành phần tương tác với nhau nội bộ thông qua Docker Network:

- **NestJS (Node.js API):** Trái tim của hệ thống, xử lý business logic, REST API và quản lý Connection Pool tới DB.
- **PostgreSQL 16:** Relational Database chính, lưu trữ Master Data và Orders. NestJS tương tác thông qua Prisma ORM.
- **Redis 7:** In-memory Data Store, đóng vai trò Caching layer và Message Broker cho BullMQ.
- **BullMQ:** Message Queue tích hợp trong NestJS, đẩy các tác vụ nặng (như gửi email, sync tồn kho với hệ thống kế toán bên thứ 3) ra khỏi luồng xử lý HTTP chính, giúp API phản hồi cực nhanh.
- **Prometheus & Grafana:** Stack Observability. `willsoto/nestjs-prometheus` sẽ mở endpoint `/metrics` trên NestJS. Prometheus (pull model) sẽ cạp (scrape) data từ endpoint này và Grafana sẽ trực quan hóa thành các Dashboard theo dõi CPU, Memory, Request Rate, và Prisma Query Throttling.

## 2. Directory Structure (Cấu trúc thư mục Infra & Project)

```text
.
├── .dockerignore
├── .env                  # Development ENV (Credentials & Config)
├── .env.production       # Production ENV (Inject via CI/CD)
├── docker-compose.yml    # Orchestration cho toàn bộ Stack
├── Dockerfile            # Multi-stage Dockerfile cho NestJS
├── nest-cli.json
├── package.json
├── tsconfig.json
├── prisma/
│   ├── schema.prisma     # Mạng lưới thực thể (Models)
│   ├── seed.ts           # Dữ liệu mẫu ban đầu
│   └── migrations/       # File lịch sử thay đổi DB
├── config/
│   ├── prometheus.yml    # Cấu hình scrape cho Prometheus
│   └── grafana/
│       └── provisioning/ # Tự động nạp Dashboards/Datasource khi boot Grafana
└── src/
    ├── app.module.ts
    ├── main.ts
    ├── core/             # Module dùng chung (Prisma, Redis, Logger)
    └── modules/          # Business logic (Orders, Ingredients, BullMQ Consumers)
```

## 3. The Step-by-Step Setup Plan (Kế hoạch triển khai)

### Phase 1: Environment & Secrets Management
- Thiết lập tệp `.env` định nghĩa các biến môi trường lõi.
- **Mục tiêu:** Tách biệt Config ra khỏi Code (`12-Factor App`).
- **Các biến thiết yếu:**
  - `DATABASE_URL="postgresql://user:password@postgres:5432/oms_db?schema=public"`
  - `REDIS_URL="redis://redis:6379"`
  - `PORT=3000`
  - `NODE_ENV=production`

### Phase 2: Docker Infrastructure (Orchestration & Containerization)
- Xây dựng `Dockerfile` và `docker-compose.yml` đạt chuẩn Production.
- **Dockerfile (Multi-stage Build):**
  - *Stage 1 (Builder):* Base từ `node:20-alpine`, copy `package.json`, chạy `npm ci`, generate Prisma Client `npx prisma generate`, chạy `npm run build`.
  - *Stage 2 (Production):* Base từ `node:20-alpine`. Set `NODE_ENV=production`. Copy cấu trúc thư mục `dist`, `node_modules` (chỉ prod), và `prisma` từ Builder.
  - Sử dụng lệnh `USER node` ở cuối để Drop quyền root, đảm bảo Security.
- **Docker Compose:**
  - Định nghĩa mạng `oms_network` (kiểu `bridge`).
  - Cấu hình 5 services: `postgres` (`postgres:16-alpine`), `redis` (`redis:7-alpine`), `api` (NestJS build local), `prometheus` (`prom/prometheus:v2.50`), `grafana` (`grafana/grafana:10.4.x`).
  - Gắn Healthchecks cực thịnh cho `postgres` (thử ping DB bằng `pg_isready`) và `redis` (`redis-cli ping`).
  - Service `api` phải có `depends_on` DB và Cache kèm `condition: service_healthy`.
  - Thiết lập `deploy.resources` giới hạn RAM (VD: max 1GB cho Node.js) chống OOM.
  - Mount Volumes cho `postgres_data`, `redis_data`, và `grafana_data` để tránh mất dữ liệu khi restart container.

### Phase 3: NestJS Scaffolding & Core Modules
- Khởi tạo khung dự án mã nguồn.
- **Prisma:** Cài đặt Prisma, tạo `PrismaService` bật Lifecycle Hook `onModuleInit` để kết nối DB, và xử lý Graceful Shutdown bằng `onModuleDestroy()`.
- **Redis & BullMQ:** Cài `@nestjs/bullmq` và `bullmq`. Cấu hình `BullModule.forRoot()` trỏ tới `REDIS_URL`. Tạo một Worker/Queue mẫu (VD: `EmailQueue`).
- **Swagger:** Setup `DocumentBuilder` trong `main.ts`, mở đường dẫn truy cập tài liệu API tại `/docs`. Chỉ Build Swagger trên Môi trường Dev/Staging hoặc thêm mã bảo vệ nếu Public.

### Phase 4: Observability Setup (Monitoring)
- Cắm "mắt thần" theo dõi sức khỏe hệ thống.
- **NestJS:** Cài đặt gói `@willsoto/nestjs-prometheus` và `prom-client`. Đăng ký `PrometheusModule.register()`. Kiểm tra endpoint `http://localhost:3000/metrics` phải nhả ra format Text chuẩn của Prometheus.
- **Prometheus Component:** Config file `prometheus.yml` với `scrape_configs` nhắm vào target `api:3000`.
- **Grafana Component:** Thiết lập Data Source trỏ tới http://prometheus:9090. Import sẵn Dashboards (có thể dùng file JSON setup sẵn qua folder Provisioning) như *Node.js Application Dashboard* hoặc tự vẽ biểu đồ đo lường HTTP Latency và Load của BullMQ.

### Phase 5: Production Hardening (Bảo vệ Hệ thống)
- Thiết lập các lớp phòng thủ cuối cùng trước khi Release.
- Enable `CORS` trong `main.ts` với whitelist Domain cụ thể.
- Đeo "Mủ bảo hiểm" HTTP Headers bằng thư viện `helmet` (`app.use(helmet())`).
- Kích hoạt **Rate Limiting** toàn cục (chống DDoS/Spam API) kết nối chung với Redis bằng thư viện `@nestjs/throttler` (ThrottlerStorageRedisService).
- Áp dụng Global Validation Pipe với `{ whitelist: true, forbidNonWhitelisted: true, transform: true }` để auto filter các rác thải mà user cố nhồi vào Payload.

## 4. Negative Constraints (The "NEVER DO THESE" List for Setup)

**AI Code Agents / Developers MUST STRICTLY AVOID the following deadly sins in this project infrastructure:**

- **NEVER use `latest` tags on anything:** Do not use `node:latest`, `postgres`, or `redis`. Base software changes break logic silently. Stick to minor/patch locked versions (e.g., `postgres:16.2-alpine`).
- **NEVER run Node.js as the `root` user:** Inside the Dockerfile Production stage, you MUST add `USER node` before the `CMD` instruction to prevent privilege escalation attacks inside the host machine.
- **NEVER expose raw Database ports in Production Compose:** Unless running a local dev environment, DO NOT map ports like `5432:5432` or `6379:6379` directly to the host OS. Internal services should only talk via the Docker bridge network. Only map the API port (`3000`) and the Grafana port (`3001`).
- **NEVER store credentials in `docker-compose.yml` or committing `.env`:** Variables like `POSTGRES_PASSWORD` or `REDIS_PASSWORD` must be dynamically passed from heavily restricted environment environments, not hardcoded into git-tracked YAMLs.
- **NEVER load full datasets locally inside loop scopes:** In an OMS setup, database memory spikes easily. Always map limits and handle chunks when using Redis batch keys or Prisma selections.
- **NEVER ignore Graceful Shutdown Handling:** If an API pod shuts down, Kubernetes/Docker Compose sends `SIGTERM`. You MUST catch this in `main.ts`, wait for BullMQ active jobs to finish or pause, manually disconnect Prisma, then close the app. Force killing leads to corrupted Orders.
