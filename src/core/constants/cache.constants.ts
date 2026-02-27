// src/core/constants/cache.constants.ts

export const CACHE_TTL = {
  SHORT:   60,
  DEFAULT: 300,
  LONG:    3_600,
  FOREVER: 0,
} as const;

export const CACHE_KEYS = {
  dishes: {
    all:  ()                    => 'dishes:all' as const,
    byId: (id: number | string) => `dishes:${id}` as const,
  },
  ingredients: {
    all:  ()                    => 'ingredients:all' as const,
    byId: (id: number | string) => `ingredients:${id}` as const,
  },
  orders: {
    byId: (id: string) => `orders:${id}` as const,
  },
} as const;
