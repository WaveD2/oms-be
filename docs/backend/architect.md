# Backend Architecture Documentation (NestJS)

## 1. Executive Summary

### 1.1 Project Overview

This is the central backend API service built using **NestJS** and **TypeScript**. The system follows a modular, scalable architecture specifically designed to be robust, easily testable, and friendly for AI-assisted development. We prioritize clean code, layered separation of concerns (Layered Architecture), and strict type safety.

### 1.2 Key Architectural Principles

1. **Modular Architecture**: Features are strictly encapsulated in separate Domain modules.
2. **Layered Design**: Clear separation between Transport (Controllers), Business Logic (Services), and Data Access (Prisma).
3. **Type Safety & Validation**: Class-validator with DTOs and Prisma generated types for End-to-End type safety.
4. **Caching First**: Hot/Frequent read paths are cached using Redis.
5. **API-First Documentation**: Every endpoint must be documented via Swagger annotations.
6. **Focus on Testability**: Business logic is isolated in services to maximize unit testing coverage via Jest.

---

## 2. Technology Stack

### 2.1 Core Framework
- **NestJS (latest)**: Progressive Node.js framework providing the core architectural skeleton.
- **TypeScript (Strict Mode)**: Core programming language.

### 2.2 Data & Caching
- **PostgreSQL**: Primary relational database.
- **Prisma ORM**: Next-generation Node/TypeScript ORM for type-safe database access, schema migrations, and querying.
- **Redis**: In-memory data store used for caching, rate limiting, and background queues (if needed).

### 2.3 API & Documentation
- **Swagger (@nestjs/swagger)**: Auto-generated OpenAPI documentation.

### 2.4 Testing & Quality
- **Jest**: Comprehensive testing framework for Unit and Integration tests.
- **Supertest**: E2E testing for the API endpoints.

---

## 3. Architecture Patterns

### 3.1 Domain-Driven Module Organization

The application is broken down into specific feature modules. Each module represents a cohesive business domain.

#### Module Structure
```
src/modules/{domain}/
├── dto/                 # Data Transfer Objects (Validation rules)
│   ├── create-{domain}.dto.ts
│   └── update-{domain}.dto.ts
├── entities/            # Domain models / Serialization classes
│   └── {domain}.entity.ts
├── {domain}.controller.ts # Route handling and request validation
├── {domain}.service.ts    # Core business logic
├── {domain}.module.ts     # Module wiring
└── {domain}.service.spec.ts # Unit tests
```

### 3.2 Layered Data Flow

1. **Controller Layer (`*.controller.ts`)**
   - **Responsibility**: Receive HTTP requests, validate Input Payload (DTOs), handle HTTP codes, return formatted responses.
   - **Rule**: Controllers MUST NOT contain business logic. They only call Services.

2. **Service Layer (`*.service.ts`)**
   - **Responsibility**: Execute core business rules, coordinate data reads/writes, and apply security rules.
   - **Rule**: Services should be fully testable without requiring an HTTP context.

3. **Data Access / Repository Layer (`PrismaService`)**
   - **Responsibility**: Interact directly with PostgreSQL.
   - **Rule**: We use Prisma directly within services for straightforward CRUD, but isolate complex queries into custom repository methods if necessary.

### 3.3 Dependency Injection & Dynamic Imports (Lazy Loading)

- **Standard Injection**: Always use constructor-based dependency injection.
- **Dynamic Imports**: For parts of the application that are resource-heavy or rarely used (e.g., specific reporting logic, external heavy SDKs), use **Lazy Modules** to improve boot time.
- Use `ModuleRef` if you need to dynamically instantiate providers to avoid Circular Dependencies.

```typescript
// Example of Lazy loading a module in NestJS
import { LazyModuleLoader } from '@nestjs/core';

@Injectable()
export class ReportService {
  constructor(private lazyModuleLoader: LazyModuleLoader) {}

  async generateHeavyReport() {
    const { HeavyReportModule } = await import('./heavy-report/heavy-report.module');
    const moduleRef = await this.lazyModuleLoader.load(() => HeavyReportModule);
    const heavyService = moduleRef.get(HeavyReportService);
    return heavyService.execute();
  }
}
```

---

## 4. Project Structure

```
src/
├── app.module.ts            # Root application module
├── main.ts                  # Application entry point/bootstrap
├── common/                  # Cross-cutting concerns
│   ├── decorators/          # Custom NestJS decorators (e.g., @CurrentUser)
│   ├── filters/             # Global exception filters
│   ├── guards/              # Authentication/Authorization guards
│   ├── interceptors/        # Request/Response interceptors (e.g., TransformInterceptor)
│   ├── pipes/               # Custom validation pipes
│   └── utils/               # Helper functions
├── config/                  # Configuration schemas and environment variables
├── core/                    # Core modules (Prisma, Redis, Logger)
│   ├── prisma/
│   │   └── prisma.module.ts
│   └── redis/
│       └── redis.module.ts
└── modules/                 # Business domain modules
    ├── users/
    ├── auth/
    └── orders/
```

---

## 5. Coding Standards & Formats

### 5.1 Naming Conventions
- **Classes/Interfaces/Decorators**: `PascalCase` (e.g., `UserService`, `CreateUserDto`).
- **Methods/Variables**: `camelCase` (e.g., `findAll`, `isActive`).
- **Files**: `kebab-case` with type suffix (e.g., `user.controller.ts`, `auth.guard.ts`).
- **Boolean Variables**: Prefix with `is`, `has`, `should`, `can` (e.g., `hasPermissions`).

### 5.2 Formatting Rules
- **Return Types**: ALL methods *must* explicitly declare return types. Do not rely entirely on inference for public class APIs.
- **No `any`**: Strictly define types. Use `unknown` if absolutely necessary and narrow it down.
- **Imports**: Group imports (1. External libs, 2. Internal core/common, 3. Internal local modules).
- **Asynchronous**: Always use `async/await`. Do not mix with `.then().catch()`.

### 5.3 Payload Validation (DTOs)
- All incoming payloads must be validated using `class-validator` and `class-transformer`.
- Always use `ApiProperty` from `@nestjs/swagger` on DTO fields to strictly document the API.

```typescript
export class CreateOrderDto {
  @ApiProperty({ description: 'The unique code of the product' })
  @IsString()
  @IsNotEmpty()
  productCode: string;

  @ApiProperty({ minimum: 1, default: 1 })
  @IsInt()
  @Min(1)
  quantity: number;
}
```

### 5.4 Caching Strategy (Redis)
- Use standard NestJS `CacheModule` configured with Redis store for caching endpoints.
- For custom caching, inject `CACHE_MANAGER`.
- Keep TTLs explicit. Use constant variables for TTL keys.

```typescript
@Get('stats')
@UseInterceptors(CacheInterceptor)
@CacheKey('order_stats_daily')
@CacheTTL(3600) // 1 hour
getStats() { ... }
```

---

## 6. Testing Strategy

### 6.1 Unit Tests (`*.spec.ts`)
- Target: `Services` and `Controllers`.
- Mock all external dependencies (e.g., PrismaService, Redis).
- Follow the **Arrange-Act-Assert** pattern.
- Aim for high branch coverage on business logic.

### 6.2 E2E Tests (`test/**/*.e2e-spec.ts`)
- Target: Full API requests.
- Use a dedicated test database, dropping/resetting schemas using Prisma test utilities.
- Verify status codes, complete response bodies, and database mutations.

---

## 7. AI Agent Guidelines

When interacting with this codebase, AI Agents MUST:
1. **Respect Prisma Schema**: Any DB changes must go through `schema.prisma`. Do not write raw SQL unless optimized by `prisma.$queryRaw`.
2. **Swagger Completeness**: Ensure new controllers have `@ApiTags()`, and methods have `@ApiOperation()`, `@ApiResponse()`.
3. **Module Isolation**: Do not cross-import services directly from other modules without importing the containing Module into the caller Module's `imports` array.
4. **Error Handling**: Throw specialized NestJS Exceptions (e.g., `NotFoundException`, `BadRequestException`), do not return `{ error: '...' }` objects manually. Use GlobalFilters for custom standard responses.
5. **No Logic in Controllers**: The agent must extract business and data-checking logic exclusively to `xyz.service.ts`.


## 8. API Design & Routing Standards (Quy chuẩn API)

All endpoints MUST strictly follow RESTful conventions and versioning.

### 8.1 URL Structure
- **Format:** `[domain]/api/[version]/[module-resource]`
- **Global Prefix:** The application must be configured to use `/api` as the global prefix (`app.setGlobalPrefix('api')`).
- **Versioning:** Use URI versioning (`v1`).
- **Example:** `https://api.oms-system.com/api/v1/orders`

### 8.2 RESTful Naming Rules
- Use **nouns, not verbs** for route paths (e.g., `/api/v1/users`, NOT `/api/v1/getUsers`).
- Use plural nouns for collections (`/api/v1/dishes`, `/api/v1/ingredients`).
- Sub-resources must be nested logically: `GET /api/v1/orders/:id/items`.
- Custom actions (non-CRUD) should be mapped carefully using verb suffixes if necessary, but keep them rare: `POST /api/v1/orders/:id/cancel`.

---