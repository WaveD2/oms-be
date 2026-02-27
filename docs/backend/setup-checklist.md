# Checklist Setup Hạ Tầng Dự Án OMS

Dưới đây là checklist các bước cần thiết để hoàn thành việc setup hệ thống hạ tầng OMS theo kiến trúc đã định. Đánh dấu `[x]` khi hoàn thành mỗi bước.

## Phase 1: Environment & Secrets Management
- [x] Tạo file `.env` bằng cách copy từ `.env.example` (nếu có) hoặc tạo mới.
- [x] Cấu hình biến `DATABASE_URL` (ví dụ: `postgresql://postgres:password@localhost:5432/oms_db`).
- [x] Cấu hình biến `REDIS_URL` (ví dụ: `redis://localhost:6379`).
- [x] Thiết lập `PORT=3000`.
- [x] Thiết lập `NODE_ENV=development` cho môi trường dev, và chuẩn bị cấu hình `NODE_ENV=production` cho môi trường prod.

## Phase 2: Docker Infrastructure (Orchestration & Containerization)
- [x] Khởi tạo file `Dockerfile` với multi-stage build.
  - [x] Stage 1 (Builder): Sử dụng `node:20-alpine`, cài đặt dependencies, generate Prisma Client, và build code.
  - [x] Stage 2 (Production): Sử dụng `node:20-alpine`, copy code đã build, định nghĩa quyền `USER node` để tránh chạy bằng quyền root.
- [x] Tạo file `docker-compose.yml`.
  - [x] Định nghĩa custom network kiểu bridge (ví dụ: `oms_network`).
  - [x] Thêm service `postgres` (version cụ thể như `postgres:16-alpine`), mount volume `postgres_data`.
  - [x] Thêm service `redis` (version cụ thể như `redis:7-alpine`), mount volume `redis_data`.
  - [x] Thêm service `api` dùng Dockerfile vừa tạo, định nghĩa ports, phụ thuộc (`depends_on`) vào `postgres` và `redis`.
  - [x] Thêm service `prometheus` và `grafana` với các volume tương ứng.
  - [x] Thêm healthcheck cho PostgreSQL và Redis. Cấu hình service `api` chờ healthcheck của database và cache pass.
  - [x] Cấu hình resources limit (CPU, Memory) cho các service, đặc biệt là `api` để tránh OOM.

## Phase 3: NestJS Scaffolding & Core Modules
- [x] Khởi tạo dự án NestJS (ví dụ: `npx @nestjs/cli new oms-api`).
- [x] Cài đặt Prisma (`npm install prisma --save-dev`, `npx prisma init`).
- [x] Định nghĩa Prisma Schema cơ bản trong `schema.prisma`.
- [ ] Chạy initial migration (`npx prisma migrate dev --name init`).
- [x] Tạo Prisma Module/Service trong NestJS (`npx nest g module prisma`, `npx nest g service prisma`).
  - [x] Bật `onModuleInit` để kết nối và `onModuleDestroy` để ngắt kết nối an toàn.
- [x] Cài đặt BullMQ và Redis (`npm install @nestjs/bullmq bullmq`).
- [x] Cấu hình module BullMQ kết nối tới Redis (`BullModule.forRoot(...)`).
- [x] Cài đặt Swagger (`npm install @nestjs/swagger swagger-ui-express`).
- [x] Cấu hình DocumentBuilder mở giao diện docs tại `/docs`.

## Phase 4: Observability Setup (Monitoring)
- [x] Cài đặt module Prometheus cho NestJS (`npm install @willsoto/nestjs-prometheus prom-client`).
- [x] Khởi tạo module Prometheus và verify endpoint `http://localhost:3000/metrics`.
- [x] Tạo file cấu hình `prometheus.yml` định hướng scrape data từ endpoint metrics của ứng dụng.
- [x] Khởi động Grafana (có trong docker-compose), cấu hình truy cập Prometheus Data Source.
- [ ] Thêm hoặc import các base metrics Dashboard (CPU, Memory, Request rate) trên Grafana.

## Phase 5: Production Hardening (Bảo vệ Hệ thống)
- [x] Kích hoạt CORS (Cross-Origin Resource Sharing) trong `main.ts`.
- [x] Cài đặt và tích hợp Helmet (`npm install helmet`, thêm `app.use(helmet())`).
- [x] Kích hoạt Global Validation Pipe (`ValidationPipe` với `whitelist: true`, `forbidNonWhitelisted: true`).
- [ ] Cài đặt cơ chế Rate Limiting cơ bản (có thể dùng Redis hoặc local in-memory throttler của NestJS).
- [x] Implement Graceful Shutdown để đảm bảo các tiến trình (như job trong BullMQ) và kết nối DB bị kill an toàn khi tắt app (catch các error/signal như `SIGTERM`, `SIGINT`).

## Constraints Check (Vui lòng không tích nếu chưa verify)
- [x] CHƯA sử dụng bất kì image tag `:latest` nào trong `Dockerfile` hoặc `docker-compose.yml`. Tất cả đều đã khóa đúng version (ví dụ: `16-alpine`).
- [x] CHƯA hardcode mật khẩu hay credential nhạy cảm vào code hoặc các file bị track bởi git (Sử dụng 100% qua file `.env` đã được gitignore).
- [x] `Dockerfile` đã setup non-root user (`USER node`).
- [x] KHÔNG expose lộ cổng cơ sở dữ liệu (5432, 6379) ra ngoài Host trong thiết lập Docker Production Compose file (chỉ expose port ứng dụng API và Grafana).
