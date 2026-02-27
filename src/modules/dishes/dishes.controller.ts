// src/modules/dishes/dishes.controller.ts
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Query, Version } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../core/decorators/api-paginated-response.decorator';
import { ApiSuccessResponse } from '../../core/response/api-response.interface';
import { GetDishesQueryDto } from './dto/get-dishes-query.dto';
import { DishResponseDto } from './dto/dish-response.dto';
import { DishesService, DishWithRecipes } from './dishes.service';

@ApiTags('Món ăn')
@Controller('dishes')
export class DishesController {
  constructor(private readonly dishesService: DishesService) {}

  @Get()
  @Version('1')
  @ApiOperation({ summary: 'Lấy danh sách món ăn kèm công thức đầy đủ và phân trang' })
  @ApiPaginatedResponse(DishResponseDto)
  async findAll(
    @Query() query: GetDishesQueryDto,
  ): Promise<ApiSuccessResponse<DishWithRecipes[]>> {
    return this.dishesService.findAll(query);
  }

  @Delete(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa mềm món ăn' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Xóa món ăn thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy món ăn' })
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiSuccessResponse<null>> {
    return this.dishesService.softDelete(id);
  }
}
