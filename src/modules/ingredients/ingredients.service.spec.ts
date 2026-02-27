// src/modules/ingredients/ingredients.service.spec.ts
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../core/prisma/prisma.service';
import { GetIngredientsQueryDto, IngredientSortBy, SortOrder } from './dto/get-ingredients-query.dto';
import { IngredientsService } from './ingredients.service';

// ─── Mock Factory ─────────────────────────────────────────────────────────────
const mockPrismaService = {
  ingredient: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
  },
  recipe: {
    findMany: jest.fn(),
  },
};

// ─── Fixtures ─────────────────────────────────────────────────────────────────
const mockIngredient = {
  id: 'ing-uuid-1',
  name: 'Thịt bò',
  unit: 'g',
  stockQuantity: '5000',
  deletedAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const mockDeletedIngredient = {
  ...mockIngredient,
  id: 'ing-uuid-deleted',
  deletedAt: new Date('2026-01-15'),
};

const defaultQuery: GetIngredientsQueryDto = {
  page: 1,
  limit: 20,
  search: undefined,
  sortBy: IngredientSortBy.NAME,
  sortOrder: SortOrder.ASC,
};

// ─── Test Suite ───────────────────────────────────────────────────────────────
describe('IngredientsService', () => {
  let service: IngredientsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IngredientsService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<IngredientsService>(IngredientsService);
    jest.clearAllMocks();
  });

  // ── findAll ────────────────────────────────────────────────────────────────
  describe('findAll', () => {
    it('[HAPPY PATH] nên trả về danh sách nguyên liệu với meta pagination đúng', async () => {
      // Arrange
      const mockList = [mockIngredient, { ...mockIngredient, id: 'ing-uuid-2', name: 'Bánh mì' }];
      mockPrismaService.ingredient.findMany.mockResolvedValue(mockList);
      mockPrismaService.ingredient.count.mockResolvedValue(2);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(2);
      expect(actualResult.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledTimes(1);
      expect(mockPrismaService.ingredient.count).toHaveBeenCalledTimes(1);
    });

    it('[HAPPY PATH] nên filter deleted_at IS NULL — không trả về ingredient đã xóa', async () => {
      // Arrange
      mockPrismaService.ingredient.findMany.mockResolvedValue([mockIngredient]);
      mockPrismaService.ingredient.count.mockResolvedValue(1);

      // Act
      await service.findAll(defaultQuery);

      // Assert — where clause phải có deletedAt: null
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deletedAt: null }),
        }),
      );
    });

    it('[HAPPY PATH] nên áp dụng search case-insensitive khi có query search', async () => {
      // Arrange
      const searchQuery: GetIngredientsQueryDto = { ...defaultQuery, search: 'bò' };
      mockPrismaService.ingredient.findMany.mockResolvedValue([mockIngredient]);
      mockPrismaService.ingredient.count.mockResolvedValue(1);

      // Act
      await service.findAll(searchQuery);

      // Assert — where clause phải có name filter với mode insensitive
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            name: { contains: 'bò', mode: 'insensitive' },
          }),
        }),
      );
    });

    it('[HAPPY PATH] nên tính đúng totalPages khi tổng records không chia hết cho limit', async () => {
      // Arrange: 25 records, limit 10 → 3 pages
      const query: GetIngredientsQueryDto = { ...defaultQuery, limit: 10 };
      mockPrismaService.ingredient.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.count.mockResolvedValue(25);

      // Act
      const actualResult = await service.findAll(query);

      // Assert
      expect(actualResult.meta.totalPages).toBe(3);
    });

    it('[HAPPY PATH] nên tính đúng skip khi page > 1', async () => {
      // Arrange: page 3, limit 10 → skip = 20
      const query: GetIngredientsQueryDto = { ...defaultQuery, page: 3, limit: 10 };
      mockPrismaService.ingredient.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.count.mockResolvedValue(30);

      // Act
      await service.findAll(query);

      // Assert
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 10 }),
      );
    });

    it('[EDGE CASE] nên trả về data rỗng và totalPages = 0 khi không có nguyên liệu nào', async () => {
      // Arrange
      mockPrismaService.ingredient.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.count.mockResolvedValue(0);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(0);
      expect(actualResult.meta.total).toBe(0);
      expect(actualResult.meta.totalPages).toBe(0);
    });
  });

  // ── softDelete ─────────────────────────────────────────────────────────────
  describe('softDelete', () => {
    it('[HAPPY PATH] nên soft-delete thành công khi ingredient tồn tại và không có recipe active', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.update.mockResolvedValue({ ...mockIngredient, deletedAt: new Date() });

      // Act
      await service.softDelete('ing-uuid-1');

      // Assert
      expect(mockPrismaService.ingredient.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ing-uuid-1' },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });

    it('[ERROR PATH] nên throw NotFoundException khi ingredient không tồn tại', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(null);

      // Act & Assert
      await expect(service.softDelete('non-existent-id')).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });

    it('[ERROR PATH] nên throw NotFoundException khi ingredient đã bị soft-delete trước đó', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockDeletedIngredient);

      // Act & Assert
      await expect(service.softDelete('ing-uuid-deleted')).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });

    it('[ERROR PATH] nên throw ConflictException với INGREDIENT_IN_USE khi ingredient đang dùng trong recipe active', async () => {
      // Arrange
      const mockActiveRecipes = [
        {
          id: 'recipe-1',
          dishId: 'dish-uuid-1',
          ingredientId: 'ing-uuid-1',
          quantityRequired: '150',
          dish: { id: 'dish-uuid-1', name: 'Burger Bò' },
        },
      ];
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue(mockActiveRecipes);

      // Act & Assert
      await expect(service.softDelete('ing-uuid-1')).rejects.toThrow(ConflictException);
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });

    it('[ERROR PATH] nên trả về details chứa danh sách dish đang dùng ingredient khi throw ConflictException', async () => {
      // Arrange
      const mockActiveRecipes = [
        { id: 'r-1', dish: { id: 'dish-1', name: 'Burger Bò' } },
        { id: 'r-2', dish: { id: 'dish-2', name: 'Salad Bò' } },
      ];
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue(mockActiveRecipes);

      // Act & Assert
      try {
        await service.softDelete('ing-uuid-1');
        fail('Expected ConflictException to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        const response = (error as ConflictException).getResponse() as Record<string, unknown>;
        expect(response['error']).toEqual({ code: 'INGREDIENT_IN_USE' });
        expect(response['details']).toHaveLength(2);
        expect((response['details'] as { dishName: string }[])[0].dishName).toBe('Burger Bò');
      }
    });

    it('[EDGE CASE] nên KHÔNG gọi update khi ingredient đang được dùng — kho không bị ảnh hưởng', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue([
        { id: 'r-1', dish: { id: 'dish-1', name: 'Burger Bò' } },
      ]);

      // Act
      await service.softDelete('ing-uuid-1').catch(() => undefined);

      // Assert — update tuyệt đối không được gọi
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });
  });
});
