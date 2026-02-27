// src/modules/dishes/dishes.controller.ts
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Query, Version } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetDishesQueryDto } from './dto/get-dishes-query.dto';
import { DishResponseDto } from './dto/dish-response.dto';
import { DishesService, DishWithRecipes, PaginatedResult } from './dishes.service';

@ApiTags('Dishes')
@Controller('dishes')
export class DishesController {
  constructor(private readonly dishesService: DishesService) {}

  @Get()
  @Version('1')
  @ApiOperation({ summary: 'List all dishes with recipes and pagination' })
  @ApiResponse({ status: 200, description: 'Paginated dish list with recipes', type: DishResponseDto, isArray: true })
  async findAll(
    @Query() query: GetDishesQueryDto,
  ): Promise<{ success: true; data: DishWithRecipes[]; meta: PaginatedResult<DishWithRecipes>['meta'] }> {
    const result = await this.dishesService.findAll(query);
    return { success: true, data: result.data, meta: result.meta };
  }

  @Delete(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a dish' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Dish soft-deleted' })
  @ApiResponse({ status: 404, description: 'Dish not found' })
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ success: true; data: null }> {
    await this.dishesService.softDelete(id);
    return { success: true, data: null };
  }
}
