// src/core/response/response.builder.ts
import { HTTP_MESSAGES, HTTP_STATUS } from '../constants/http.constants';
import { ApiSuccessResponse, PaginationMeta } from './api-response.interface';

export class ResponseBuilder {
  static success<T>(
    data: T,
    message    = HTTP_MESSAGES.FETCHED,
    statusCode = HTTP_STATUS.OK,
  ): ApiSuccessResponse<T> {
    return { success: true, statusCode, message, data };
  }

  static created<T>(data: T, message = HTTP_MESSAGES.CREATED): ApiSuccessResponse<T> {
    return { success: true, statusCode: HTTP_STATUS.CREATED, message, data };
  }

  static paginated<T>(
    data:    T[],
    meta:    PaginationMeta,
    message = HTTP_MESSAGES.LIST_FETCHED,
  ): ApiSuccessResponse<T[]> {
    return { success: true, statusCode: HTTP_STATUS.OK, message, data, meta };
  }

  static deleted(message: string = HTTP_MESSAGES.DELETED): ApiSuccessResponse<null> {
    return { success: true, statusCode: HTTP_STATUS.OK, message, data: null };
  }
}
