// src/core/constants/prisma.constants.ts

export const PRISMA_ERROR_CODES = {
  UNIQUE_CONSTRAINT:  'P2002',
  RECORD_NOT_FOUND:   'P2025',
  FOREIGN_KEY:        'P2003',
  REQUIRED_FIELD:     'P2011',
  TRANSACTION_FAILED: 'P2034',
} as const;
