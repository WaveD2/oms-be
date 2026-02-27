// jest.config.ts
import type { Config } from 'jest';

const config: Config = {
  // ── Test discovery ────────────────────────────────────────────────────────
  rootDir: '.',
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],

  // ── TypeScript transform ──────────────────────────────────────────────────
  preset: 'ts-jest',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }],
  },

  // ── Module resolution ─────────────────────────────────────────────────────
  moduleFileExtensions: ['ts', 'js', 'json'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },

  // ── Environment ───────────────────────────────────────────────────────────
  testEnvironment: 'node',

  // ── Coverage ──────────────────────────────────────────────────────────────
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.module.ts',
    '!src/**/*.dto.ts',
    '!src/**/*.entity.ts',
    '!src/main.ts',
    '!src/config/**',
    '!**/*.d.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  // Enforce minimum coverage thresholds — CI will fail below these
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 85,
      lines: 85,
      statements: 85,
    },
  },

  // ── Performance ───────────────────────────────────────────────────────────
  clearMocks: true,       // Auto-clear mock.calls and mock.instances between tests
  resetMocks: false,      // Don't reset mock implementations (use jest.fn() explicitly)
  restoreMocks: false,

  // ── Output ────────────────────────────────────────────────────────────────
  verbose: true,
};

export default config;
