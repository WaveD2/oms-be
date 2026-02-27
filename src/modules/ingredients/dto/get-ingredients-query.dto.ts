// src/modules/ingredients/dto/get-ingredients-query.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export enum IngredientSortBy {
  NAME = 'name',
  STOCK_QUANTITY = 'stockQuantity',
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export class GetIngredientsQueryDto {
  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page: number = 1;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit: number = 20;

  @ApiPropertyOptional({ example: 'thịt', description: 'Search by ingredient name (case-insensitive)' })
  @IsOptional()
  @IsString()
  readonly search?: string;

  @ApiPropertyOptional({ enum: IngredientSortBy, default: IngredientSortBy.NAME })
  @IsOptional()
  @IsEnum(IngredientSortBy)
  readonly sortBy: IngredientSortBy = IngredientSortBy.NAME;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.ASC })
  @IsOptional()
  @IsEnum(SortOrder)
  readonly sortOrder: SortOrder = SortOrder.ASC;
}
