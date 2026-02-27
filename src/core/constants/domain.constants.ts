// src/core/constants/domain.constants.ts

/** Order lifecycle — mirrors Prisma schema enum */
export enum OrderStatus {
  PENDING             = 'PENDING',
  COMPLETED           = 'COMPLETED',
  FAILED_OUT_OF_STOCK = 'FAILED_OUT_OF_STOCK',
}

/** Ingredient unit of measure — enforces UoM rule */
export enum IngredientUnit {
  GRAM   = 'g',
  ML     = 'ml',
  PIECES = 'pcs',
}

/** User roles — used by RBAC guard */
export enum UserRole {
  ADMIN   = 'ADMIN',
  MANAGER = 'MANAGER',
  STAFF   = 'STAFF',
}
