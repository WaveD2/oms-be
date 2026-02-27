// src/modules/ingredients/ingredients.service.ts
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Ingredient, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { buildMeta } from '../../core/helpers/pagination.helper';
import { ApiSuccessResponse } from '../../core/response/api-response.interface';
import { ResponseBuilder } from '../../core/response/response.builder';
import { GetIngredientsQueryDto } from './dto/get-ingredients-query.dto';

@Injectable()
export class IngredientsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: GetIngredientsQueryDto): Promise<ApiSuccessResponse<Ingredient[]>> {
    const { page, limit, search, sortBy, sortOrder } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.IngredientWhereInput = {
      deletedAt: null,
      ...(search && { name: { contains: search, mode: 'insensitive' } }),
    };

    const orderBy: Prisma.IngredientOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [data, total] = await Promise.all([
      this.prisma.ingredient.findMany({ where, orderBy, skip, take: limit }),
      this.prisma.ingredient.count({ where }),
    ]);

    return ResponseBuilder.paginated(data, buildMeta(total, { page, limit }));
  }

  async softDelete(id: string): Promise<ApiSuccessResponse<null>> {
    const ingredient = await this.prisma.ingredient.findUnique({ where: { id } });
    if (!ingredient || ingredient.deletedAt !== null) {
      throw new NotFoundException(`Không tìm thấy nguyên liệu với id: ${id}`);
    }

    const activeRecipes = await this.prisma.recipe.findMany({
      where: { ingredientId: id, dish: { deletedAt: null } },
      include: { dish: { select: { id: true, name: true } } },
    });

    if (activeRecipes.length > 0) {
      throw new ConflictException({
        message: 'Nguyên liệu đang được sử dụng trong công thức món ăn',
        error:   { code: 'INGREDIENT_IN_USE' },
        details: activeRecipes.map((r) => ({ dishId: r.dish.id, dishName: r.dish.name })),
      });
    }

    await this.prisma.ingredient.update({ where: { id }, data: { deletedAt: new Date() } });
    return ResponseBuilder.deleted('Xóa nguyên liệu thành công');
  }
}
