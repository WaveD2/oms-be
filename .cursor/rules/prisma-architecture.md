# Database Architecture & Prisma Conventions

## 1. Schema Design & Naming Conventions

### PostgreSQL Naming Conventions
- **Tables and Columns**: Must strictly use `snake_case` in the PostgreSQL database.
- **Table Names**: Use plural nouns (e.g., `orders`, `ingredients`, `order_items`).
- **Column Names**: Use descriptive `snake_case` (e.g., `stock_quantity`, `total_price`).
- **Prisma Mapping**: You MUST map Prisma model names and fields to the underlying database schema using `@@map` and `@map`.

```prisma
model OrderItem {
  id        Int      @id @default(autoincrement())
  orderId   Int      @map("order_id")
  dishId    Int      @map("dish_id")
  quantity  Int
  
  order     Order    @relation(fields: [orderId], references: [id])
  dish      Dish     @relation(fields: [dishId], references: [id])

  @@map("order_items")
}
```

### Prisma Client Conventions
- **Model Names**: `PascalCase` in singular form (e.g., `Order`, `Ingredient`).
- **Fields**: `camelCase` in TypeScript representation, backed by `@map`.
- **Relations**: `camelCase` and accurately reflect the cardinality (e.g., `orderItems` for one-to-many, `order` for many-to-one).

### Primary Keys, Foreign Keys, and Timestamps
- **Primary Keys**: Use `UUID` (`@default(dbgenerated("gen_random_uuid()"))` or `@default(uuid())`) for distributed, high-scale tables (like `Order`). Use `Int` (`@default(autoincrement())`) for highly relational, internal-only join tables or lookup tables to optimize B-Tree index size.
- **Timestamps**: Every table MUST include:
  - `createdAt DateTime @default(now()) @map("created_at")`
  - `updatedAt DateTime @updatedAt @map("updated_at")`
- **Soft Deletes**: If soft deletes are required, use `deletedAt DateTime? @map("deleted_at")`.

### Indexing strategy
- **Foreign Keys**: You MUST create an index on all foreign keys (`@@index([orderId])`). PostgreSQL does not do this automatically, and missing FK indexes cause catastrophic table scans during joins or cascade deletes.
- **Searchable Fields**: Use `@@index` on frequently queried fields (e.g., `status`, `createdAt`, `email`).
- **Composite Indexes**: Use `@@index([status, createdAt])` for frequent multi-column queries.
- **Unique Constraints**: Use `@@unique` for natural keys (e.g., `ingredient_code`).

## 2. Data Integrity & Concurrency Control (Crucial for OMS)

### Preventing Negative Stock & Race Conditions
In the OMS, managing inventory correctly under high concurrency is paramount. Inventory deduction MUST be protected against race conditions to prevent negative stock.

- **Atomic Decrements**: For simple scenarios, use Prisma's atomic operations.
  ```typescript
  await prisma.ingredient.update({
    where: { id: ingredientId },
    data: { stockQuantity: { decrement: requiredAmount } }
  });
  ```
- **Constraint Enforcement**: Define a database-level `CHECK` constraint to prevent negative balances at the engine level: `ALTER TABLE ingredients ADD CONSTRAINT check_stock_positive CHECK (stock_quantity >= 0);`.

### Interactive Transactions (`prisma.$transaction`)
All multi-table write operations (e.g., Creating an Order and Deducting Ingredients) MUST be wrapped in a Prisma Interactive Transaction. This guarantees that if stock deduction fails, the order creation rolls back.

### Pessimistic Locking (`SELECT ... FOR UPDATE`)
When complex validation (e.g., checking expiration dates, assembling composite recipes) is required *before* deduction, atomic decrements are insufficient. You MUST use Pessimistic Locking utilizing Prisma's raw SQL execution inside the transaction context to lock the rows until the transaction commits.

```typescript
await prisma.$transaction(async (tx) => {
  // 1. Lock the rows explicitly
  const lockedIngredients = await tx.$queryRaw<Ingredient[]>`
    SELECT id, stock_quantity 
    FROM ingredients 
    WHERE id IN (${Prisma.join(ingredientIds)}) 
    FOR UPDATE;
  `;
  // 2. Perform in-memory validation guaranteeing state hasn't changed
  // 3. Execute updates
});
```

## 3. Query Optimization & Performance

### Preventing the "N+1 Query Problem"
- **Eager Loading**: You MUST use Prisma's `include` to fetch related entities in a single query when iterating over lists.
- **Batching**: If manual queries are unavoidable, use `Promise.all` with Batched queries or Prisma's DataLoader pattern.

### Avoiding Over-fetching
- **Select Specific Fields**: Do not blindly pull `*` from large tables (e.g., User tables with passwords). Use Prisma's `select` to specify exactly which fields are needed for the business logic or DTO response.
- **Rule of Thumb**: You cannot use `select` and `include` at the same level in Prisma. Use nested `select` parameters instead.

### Pagination Standards
- **Offset Pagination**: Use `skip` and `take` strictly for small datasets or admin dashboards where jumping to specific pages is required.
- **Cursor-based Pagination**: Use `cursor` and `take` for all public-facing, high-volume list APIs (e.g., an endless scrolling Order feed) to maintain consistent query planning performance as the dataset grows.

## 4. Negative Constraints (The "NEVER DO THESE" List)

- **NEVER** perform database writes inside a loop without batching. (e.g., `for (const item of items) { await prisma.create(...) }`). Use `createMany` or `updateMany`, or wrap `Promise.all` inside a transaction.
- **NEVER** read stock using a separate, non-transactional `findUnique`, calculate the difference in Node.js memory, and write back using `update`. This is a guaranteed race condition. If doing read-modify-write, you MUST lock the row using `FOR UPDATE` in a `$transaction`.
- **NEVER** catch Prisma transaction errors without properly identifying constraint violations (e.g., `P2002` for Unique constraint, or check constraint violations for negative stock) to throw actionable HTTP exceptions.
- **NEVER** map Prisma models without `@@map` and `@map`. Exposing camelCase table names to PostgreSQL is strictly forbidden.
- **NEVER** leave a foreign key relation unindexed. Every `@relation` pointing to an `Int` or `UUID` id must have a corresponding `@@index`.

## 5. Examples & Diagrams

### Transactional Inventory Deduction Example

```typescript
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OrderManagementService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrderWithDeduction(orderPayload: CreateOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Lock the required ingredients to prevent race conditions
      const ingredientIds = orderPayload.items.map(i => i.ingredientId);
      
      const lockedIngredients = await tx.$queryRaw<Array<{ id: number, stock_quantity: number }>>`
        SELECT id, stock_quantity 
        FROM ingredients 
        WHERE id IN (${Prisma.join(ingredientIds)}) 
        FOR UPDATE
      `;

      // 2. Validate stock sufficiency in memory (safe because rows are locked)
      for (const item of orderPayload.items) {
        const stockRecord = lockedIngredients.find(ing => ing.id === item.ingredientId);
        if (!stockRecord || stockRecord.stock_quantity < item.requiredQuantity) {
          throw new BadRequestException(`Insufficient stock for ingredient ${item.ingredientId}`);
        }
      }

      // 3. Perform deductions (safe from deadlocks if ordered consistently)
      for (const item of orderPayload.items) {
        await tx.ingredient.update({
          where: { id: item.ingredientId },
          data: { stockQuantity: { decrement: item.requiredQuantity } },
        });
      }

      // 4. Create the Order and OrderItems
      const newOrder = await tx.order.create({
        data: {
          status: 'PENDING',
          orderItems: {
            create: orderPayload.items.map(item => ({
              dishId: item.dishId,
              quantity: item.quantity,
            })),
          },
        },
        include: { orderItems: true },
      });

      return newOrder;
    });
  }
}
```

### Database Lock / Transaction Flow Diagram

```mermaid
sequenceDiagram
    participant C as Client
    participant API as NestJS Service
    participant TX as Prisma Transaction
    participant DB as PostgreSQL

    C->>API: POST /orders (payload)
    API->>TX: BEGIN prisma.$transaction
    
    Note right of TX: Pessimistic Locking
    TX->>DB: SELECT ... FOR UPDATE (ingredients)
    DB-->>TX: Rows Locked & Returned
    
    API->>API: Validate stock >= required
    
    alt Stock Insufficient
        API->>TX: throw BadRequestException
        TX->>DB: ROLLBACK
        DB-->>TX: Locks Released
        API-->>C: 400 Bad Request
    else Stock Sufficient
        TX->>DB: UPDATE ingredients SET stock = stock - X
        TX->>DB: INSERT INTO orders & order_items
        TX->>DB: COMMIT
        DB-->>TX: Locks Released, Data persisted
        API-->>C: 201 Created (Order Data)
    end
```
