// src/modules/dishes/dishes.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { buildMeta } from '../../core/helpers/pagination.helper';
import { ApiSuccessResponse } from '../../core/response/api-response.interface';
import { ResponseBuilder } from '../../core/response/response.builder';
import { GetDishesQueryDto } from './dto/get-dishes-query.dto';

const DISH_INCLUDE = {
  recipes: { include: { ingredient: true } },
} satisfies Prisma.DishInclude;

export type DishWithRecipes = Prisma.DishGetPayload<{ include: typeof DISH_INCLUDE }>;

@Injectable()
export class DishesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: GetDishesQueryDto): Promise<ApiSuccessResponse<DishWithRecipes[]>> {
    const { page, limit, search, sortBy, sortOrder, isActive } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.DishWhereInput = {
      deletedAt: null,
      ...(search     && { name: { contains: search, mode: 'insensitive' } }),
      ...(isActive !== undefined && { isActive }),
    };

    const orderBy: Prisma.DishOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [data, total] = await Promise.all([
      this.prisma.dish.findMany({ where, orderBy, skip, take: limit, include: DISH_INCLUDE }),
      this.prisma.dish.count({ where }),
    ]);

    return ResponseBuilder.paginated(data, buildMeta(total, { page, limit }));
  }

  async softDelete(id: string): Promise<ApiSuccessResponse<null>> {
    const dish = await this.prisma.dish.findUnique({ where: { id } });
    if (!dish || dish.deletedAt !== null) {
      throw new NotFoundException(`Không tìm thấy món ăn với id: ${id}`);
    }

    await this.prisma.dish.update({ where: { id }, data: { deletedAt: new Date() } });
    return ResponseBuilder.deleted('Xóa món ăn thành công');
  }
}
