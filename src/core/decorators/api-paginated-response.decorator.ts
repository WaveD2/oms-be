// src/core/decorators/api-paginated-response.decorator.ts
import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';

export const ApiPaginatedResponse = <T extends Type<unknown>>(model: T) =>
  applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      schema: {
        allOf: [
          {
            properties: {
              success:    { type: 'boolean', example: true },
              statusCode: { type: 'number',  example: 200 },
              message:    { type: 'string',  example: 'List fetched successfully' },
              data:       { type: 'array',   items: { $ref: getSchemaPath(model) } },
              meta: {
                type: 'object',
                properties: {
                  total:           { type: 'number' },
                  page:            { type: 'number' },
                  limit:           { type: 'number' },
                  totalPages:      { type: 'number' },
                  hasNextPage:     { type: 'boolean' },
                  hasPreviousPage: { type: 'boolean' },
                },
              },
            },
          },
        ],
      },
    }),
  );
