// src/core/response/api-response.interface.ts

export interface PaginationMeta {
  total:           number;
  page:            number;
  limit:           number;
  totalPages:      number;
  hasNextPage:     boolean;
  hasPreviousPage: boolean;
}

export interface ApiSuccessResponse<T> {
  success:    true;
  statusCode: number;
  message:    string;
  data:       T;
  meta?:      PaginationMeta;
}

export interface ApiErrorResponse {
  success:    false;
  statusCode: number;
  error:      string;
  message:    string;
  details?:   unknown;
  timestamp:  string;
  path:       string;
}
