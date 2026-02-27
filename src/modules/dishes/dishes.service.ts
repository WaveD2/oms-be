// src/modules/dishes/dishes.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { GetDishesQueryDto } from './dto/get-dishes-query.dto';

const DISH_INCLUDE = {
  recipes: {
    include: {
      ingredient: true,
    },
  },
} satisfies Prisma.DishInclude;

export type DishWithRecipes = Prisma.DishGetPayload<{ include: typeof DISH_INCLUDE }>;

export interface PaginatedResult<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

@Injectable()
export class DishesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: GetDishesQueryDto): Promise<PaginatedResult<DishWithRecipes>> {
    const { page, limit, search, sortBy, sortOrder, isActive } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.DishWhereInput = {
      deletedAt: null,
      ...(search && { name: { contains: search, mode: 'insensitive' } }),
      ...(isActive !== undefined && { isActive }),
    };

    const orderBy: Prisma.DishOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [data, total] = await Promise.all([
      this.prisma.dish.findMany({ where, orderBy, skip, take: limit, include: DISH_INCLUDE }),
      this.prisma.dish.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async softDelete(id: string): Promise<void> {
    const dish = await this.prisma.dish.findUnique({ where: { id } });
    if (!dish || dish.deletedAt !== null) {
      throw new NotFoundException(`Dish ${id} not found`);
    }

    await this.prisma.dish.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
