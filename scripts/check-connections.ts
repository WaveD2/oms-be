// scripts/check-connections.ts
// Chạy: npx ts-node -r tsconfig-paths/register scripts/check-connections.ts
import * as dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import Redis from 'ioredis';

// ─── ANSI color helpers ────────────────────────────────────────────────────────
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

function ok(label: string, detail?: string): void {
  console.log(`  ${GREEN}✔${RESET} ${BOLD}${label}${RESET}${detail ? `  ${CYAN}${detail}${RESET}` : ''}`);
}

function fail(label: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.log(`  ${RED}✘${RESET} ${BOLD}${label}${RESET}`);
  console.log(`    ${RED}→ ${message}${RESET}`);
}

function section(title: string): void {
  console.log(`\n${YELLOW}${BOLD}[ ${title} ]${RESET}`);
}

// ─── 1. Environment Variables ──────────────────────────────────────────────────
async function checkEnv(): Promise<boolean> {
  section('Environment Variables');
  const required: Record<string, string> = {
    DATABASE_URL: process.env.DATABASE_URL ?? '',
    REDIS_HOST: process.env.REDIS_HOST ?? '',
    REDIS_PORT: process.env.REDIS_PORT ?? '',
    REDIS_PASSWORD: process.env.REDIS_PASSWORD ?? '',
    JWT_SECRET: process.env.JWT_SECRET ?? '',
  };

  let allPresent = true;
  for (const [key, value] of Object.entries(required)) {
    if (!value) {
      fail(key, new Error('NOT SET or empty'));
      allPresent = false;
    } else {
      const masked = key.toLowerCase().includes('password') || key.toLowerCase().includes('secret') || key === 'DATABASE_URL'
        ? value.replace(/:[^:@]+@/, ':***@').slice(0, 60) + '...'
        : value;
      ok(key, masked);
    }
  }
  return allPresent;
}

// ─── 2. PostgreSQL via Prisma ──────────────────────────────────────────────────
async function checkPrisma(): Promise<boolean> {
  section('PostgreSQL / Prisma');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.$connect();
    ok('PrismaClient.$connect()', 'Connection established');

    // Raw ping query
    const result = await prisma.$queryRaw<[{ now: Date }]>`SELECT NOW() AS now`;
    ok('Raw query SELECT NOW()', `DB time: ${result[0].now.toISOString()}`);

    // Check if migrations have been applied (tables exist)
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;

    if (tables.length === 0) {
      console.log(`  ${YELLOW}⚠${RESET}  No tables found — run ${CYAN}npx prisma migrate dev${RESET} to apply migrations`);
    } else {
      const names = tables.map((t) => t.tablename).join(', ');
      ok(`Tables found (${tables.length})`, names);

      // Verify expected OMS tables
      const expected = ['ingredients', 'dishes', 'recipes', 'orders', 'order_items'];
      const existing = tables.map((t) => t.tablename);
      const missing = expected.filter((t) => !existing.includes(t));

      if (missing.length > 0) {
        console.log(`  ${YELLOW}⚠${RESET}  Missing OMS tables: ${RED}${missing.join(', ')}${RESET}`);
        console.log(`    ${YELLOW}→ Run: npx prisma migrate dev --name init${RESET}`);
      } else {
        ok('All OMS schema tables present', expected.join(', '));
      }
    }

    await prisma.$disconnect();
    await pool.end();
    return true;
  } catch (err) {
    fail('PostgreSQL connection FAILED', err);
    await prisma.$disconnect().catch(() => undefined);
    await pool.end().catch(() => undefined);
    return false;
  }
}

// ─── 3. Redis ──────────────────────────────────────────────────────────────────
async function checkRedis(): Promise<boolean> {
  section('Redis');
  const redis = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy: () => null, // No retry in health check — fail fast
  });

  return new Promise<boolean>((resolve) => {
    redis.on('error', async (err: Error) => {
      fail('Redis connection FAILED', err);
      await redis.quit().catch(() => undefined);
      resolve(false);
    });

    redis
      .connect()
      .then(async () => {
        ok('Redis.connect()', `${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`);

        // PING
        const pong = await redis.ping();
        ok('PING → PONG', pong);

        // SET / GET round-trip
        const testKey = 'oms:health:check';
        const testValue = `ok-${Date.now()}`;
        await redis.set(testKey, testValue, 'EX', 10);
        const retrieved = await redis.get(testKey);
        if (retrieved === testValue) {
          ok('SET / GET round-trip', `key="${testKey}" value="${testValue}"`);
        } else {
          fail('SET / GET round-trip', new Error(`Expected "${testValue}", got "${retrieved}"`));
        }
        await redis.del(testKey);

        // Check BullMQ connection (same Redis instance)
        const queueKey = 'bull:oms-orders:*';
        ok('BullMQ Redis namespace', `Will use prefix "${queueKey}"`);

        await redis.quit();
        resolve(true);
      })
      .catch(async (err: unknown) => {
        fail('Redis.connect() FAILED', err);
        await redis.quit().catch(() => undefined);
        resolve(false);
      });
  });
}

// ─── Main Runner ───────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  console.log(`\n${BOLD}${CYAN}╔══════════════════════════════════════════════╗${RESET}`);
  console.log(`${BOLD}${CYAN}║   OMS Mini — Service Connection Health Check ║${RESET}`);
  console.log(`${BOLD}${CYAN}╚══════════════════════════════════════════════╝${RESET}`);

  const envOk = await checkEnv();
  const prismaOk = await checkPrisma();
  const redisOk = await checkRedis();

  // ─── Summary ────────────────────────────────────────────────────────────────
  section('Summary');
  const results: [string, boolean][] = [
    ['Environment Variables', envOk],
    ['PostgreSQL / Prisma', prismaOk],
    ['Redis', redisOk],
  ];

  for (const [name, passed] of results) {
    if (passed) {
      ok(name, 'PASS');
    } else {
      fail(name, new Error('FAIL'));
    }
  }

  const allPassed = results.every(([, passed]) => passed);
  console.log('');
  if (allPassed) {
    console.log(`${GREEN}${BOLD}✔ All services are healthy. Ready to build.${RESET}\n`);
    process.exit(0);
  } else {
    console.log(`${RED}${BOLD}✘ One or more services failed. Fix the issues above before proceeding.${RESET}\n`);
    process.exit(1);
  }
}

main().catch((err: unknown) => {
  console.error(`${RED}Unexpected error:${RESET}`, err);
  process.exit(1);
});
