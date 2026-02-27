// src/core/helpers/pagination.helper.ts
import { PAGINATION } from '../constants/pagination.constants';
import { PaginationMeta } from '../response/api-response.interface';

export interface PaginationQuery {
  page?:  number;
  limit?: number;
}

export function parsePagination(query: PaginationQuery): { skip: number; take: number } {
  const page  = Math.max(1, query.page  ?? PAGINATION.DEFAULT_PAGE);
  const limit = Math.min(query.limit    ?? PAGINATION.DEFAULT_LIMIT, PAGINATION.MAX_LIMIT);
  return { skip: (page - 1) * limit, take: limit };
}

export function buildMeta(total: number, query: PaginationQuery): PaginationMeta {
  const page       = Math.max(1, query.page  ?? PAGINATION.DEFAULT_PAGE);
  const limit      = Math.min(query.limit    ?? PAGINATION.DEFAULT_LIMIT, PAGINATION.MAX_LIMIT);
  const totalPages = Math.ceil(total / limit);
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage:     page < totalPages,
    hasPreviousPage: page > 1,
  };
}
