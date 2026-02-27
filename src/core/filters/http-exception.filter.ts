// src/core/filters/http-exception.filter.ts
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { PRISMA_ERROR_CODES } from '../constants/prisma.constants';
import { ApiErrorResponse } from '../response/api-response.interface';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx      = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request  = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message    = 'Lỗi máy chủ nội bộ';
    let details: unknown;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else {
        const bodyObj = body as Record<string, unknown>;
        message = (bodyObj['message'] as string) ?? message;
        details = bodyObj['details'];
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      ({ statusCode, message } = this.mapPrismaError(exception));
    } else {
      this.logger.error('Lỗi không xác định', exception instanceof Error ? exception.stack : exception);
    }

    const statusName = HttpStatus[statusCode as keyof typeof HttpStatus];
    const errorLabel = typeof statusName === 'string'
      ? statusName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Error';

    const payload: ApiErrorResponse = {
      success:   false,
      statusCode,
      error:     errorLabel,
      message,
      details,
      timestamp: new Date().toISOString(),
      path:      request.url,
    };

    response.status(statusCode).json(payload);
  }

  private mapPrismaError(
    err: Prisma.PrismaClientKnownRequestError,
  ): { statusCode: number; message: string } {
    switch (err.code) {
      case PRISMA_ERROR_CODES.UNIQUE_CONSTRAINT:
        return {
          statusCode: HttpStatus.CONFLICT,
          message:    `Vi phạm ràng buộc duy nhất trên: ${(err.meta?.['target'] as string[])?.join(', ')}`,
        };
      case PRISMA_ERROR_CODES.RECORD_NOT_FOUND:
        return { statusCode: HttpStatus.NOT_FOUND,   message: 'Không tìm thấy bản ghi' };
      case PRISMA_ERROR_CODES.FOREIGN_KEY:
        return { statusCode: HttpStatus.BAD_REQUEST, message: 'Bản ghi liên kết không tồn tại' };
      default:
        return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Lỗi cơ sở dữ liệu' };
    }
  }
}
