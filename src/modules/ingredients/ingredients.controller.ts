// src/modules/ingredients/ingredients.controller.ts
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Query, Version } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Ingredient } from '@prisma/client';
import { ApiPaginatedResponse } from '../../core/decorators/api-paginated-response.decorator';
import { ApiSuccessResponse } from '../../core/response/api-response.interface';
import { GetIngredientsQueryDto } from './dto/get-ingredients-query.dto';
import { IngredientResponseDto } from './dto/ingredient-response.dto';
import { IngredientsService } from './ingredients.service';

@ApiTags('Nguyên liệu')
@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly ingredientsService: IngredientsService) {}

  @Get()
  @Version('1')
  @ApiOperation({ summary: 'Lấy danh sách nguyên liệu có phân trang, tìm kiếm và sắp xếp' })
  @ApiPaginatedResponse(IngredientResponseDto)
  async findAll(
    @Query() query: GetIngredientsQueryDto,
  ): Promise<ApiSuccessResponse<Ingredient[]>> {
    return this.ingredientsService.findAll(query);
  }

  @Delete(':id')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa mềm nguyên liệu (thất bại nếu đang dùng trong công thức)' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Xóa nguyên liệu thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy nguyên liệu' })
  @ApiResponse({ status: 409, description: 'Nguyên liệu đang được sử dụng trong công thức món ăn' })
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiSuccessResponse<null>> {
    return this.ingredientsService.softDelete(id);
  }
}
