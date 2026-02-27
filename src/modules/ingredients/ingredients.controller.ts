// src/modules/ingredients/ingredients.controller.ts
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Query, Version } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetIngredientsQueryDto } from './dto/get-ingredients-query.dto';
import { IngredientResponseDto } from './dto/ingredient-response.dto';
import { IngredientsService, PaginatedResult } from './ingredients.service';
import { Ingredient } from '@prisma/client';

@ApiTags('Ingredients')
@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly ingredientsService: IngredientsService) {}

  @Get()
  @Version('1')
  @ApiOperation({ summary: 'List all ingredients with pagination, search and sort' })
  @ApiResponse({ status: 200, description: 'Paginated ingredient list', type: IngredientResponseDto, isArray: true })
  async findAll(
    @Query() query: GetIngredientsQueryDto,
  ): Promise<{ success: true; data: Ingredient[]; meta: PaginatedResult<Ingredient>['meta'] }> {
    const result = await this.ingredientsService.findAll(query);
    return { success: true, data: result.data, meta: result.meta };
  }

  @Delete(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete an ingredient (fails if referenced by active recipes)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Ingredient soft-deleted' })
  @ApiResponse({ status: 404, description: 'Ingredient not found' })
  @ApiResponse({ status: 409, description: 'Ingredient is still in use by active recipes' })
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ success: true; data: null }> {
    await this.ingredientsService.softDelete(id);
    return { success: true, data: null };
  }
}
