// src/modules/ingredients/ingredients.service.spec.ts
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../core/prisma/prisma.service';
import { HTTP_MESSAGES, HTTP_STATUS } from '../../core/constants/http.constants';
import { GetIngredientsQueryDto, IngredientSortBy, SortOrder } from './dto/get-ingredients-query.dto';
import { IngredientsService } from './ingredients.service';

// ─── Mock Factory ─────────────────────────────────────────────────────────────
const mockPrismaService = {
  ingredient: {
    findMany:   jest.fn(),
    findUnique: jest.fn(),
    count:      jest.fn(),
    update:     jest.fn(),
  },
  recipe: {
    findMany: jest.fn(),
  },
};

// ─── Fixtures ─────────────────────────────────────────────────────────────────
const mockIngredient = {
  id:            'ing-uuid-1',
  name:          'Thịt bò',
  unit:          'g',
  stockQuantity: '5000',
  deletedAt:     null,
  createdAt:     new Date('2026-01-01'),
  updatedAt:     new Date('2026-01-01'),
};

const mockDeletedIngredient = {
  ...mockIngredient,
  id:        'ing-uuid-deleted',
  deletedAt: new Date('2026-01-15'),
};

const defaultQuery: GetIngredientsQueryDto = {
  page:      1,
  limit:     20,
  search:    undefined,
  sortBy:    IngredientSortBy.NAME,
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
    it('[HAPPY PATH] nên trả về ApiSuccessResponse với data và meta pagination đúng chuẩn', async () => {
      // Arrange
      const mockList = [mockIngredient, { ...mockIngredient, id: 'ing-uuid-2', name: 'Bánh mì' }];
      mockPrismaService.ingredient.findMany.mockResolvedValue(mockList);
      mockPrismaService.ingredient.count.mockResolvedValue(2);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert — envelope shape
      expect(actualResult.success).toBe(true);
      expect(actualResult.statusCode).toBe(HTTP_STATUS.OK);
      expect(actualResult.message).toBe(HTTP_MESSAGES.LIST_FETCHED);
      expect(actualResult.data).toHaveLength(2);
      expect(actualResult.meta).toMatchObject({
        page:            1,
        limit:           20,
        total:           2,
        totalPages:      1,
        hasNextPage:     false,
        hasPreviousPage: false,
      });
    });

    it('[HAPPY PATH] nên filter deleted_at IS NULL — không trả về ingredient đã xóa', async () => {
      // Arrange
      mockPrismaService.ingredient.findMany.mockResolvedValue([mockIngredient]);
      mockPrismaService.ingredient.count.mockResolvedValue(1);

      // Act
      await service.findAll(defaultQuery);

      // Assert
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
      );
    });

    it('[HAPPY PATH] nên áp dụng search case-insensitive khi có query search', async () => {
      // Arrange
      const searchQuery: GetIngredientsQueryDto = { ...defaultQuery, search: 'bò' };
      mockPrismaService.ingredient.findMany.mockResolvedValue([mockIngredient]);
      mockPrismaService.ingredient.count.mockResolvedValue(1);

      // Act
      await service.findAll(searchQuery);

      // Assert
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ name: { contains: 'bò', mode: 'insensitive' } }),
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
      expect(actualResult.meta?.totalPages).toBe(3);
      expect(actualResult.meta?.hasNextPage).toBe(true);
    });

    it('[HAPPY PATH] nên tính đúng skip và hasNextPage khi page > 1', async () => {
      // Arrange: page 2, limit 10, total 30 → skip=10, hasNextPage=true
      const query: GetIngredientsQueryDto = { ...defaultQuery, page: 2, limit: 10 };
      mockPrismaService.ingredient.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.count.mockResolvedValue(30);

      // Act
      const actualResult = await service.findAll(query);

      // Assert
      expect(mockPrismaService.ingredient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 }),
      );
      expect(actualResult.meta?.hasPreviousPage).toBe(true);
      expect(actualResult.meta?.hasNextPage).toBe(true);
    });

    it('[EDGE CASE] nên trả về data rỗng và totalPages = 0 khi không có nguyên liệu nào', async () => {
      // Arrange
      mockPrismaService.ingredient.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.count.mockResolvedValue(0);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(0);
      expect(actualResult.meta?.total).toBe(0);
      expect(actualResult.meta?.totalPages).toBe(0);
      expect(actualResult.meta?.hasNextPage).toBe(false);
      expect(actualResult.meta?.hasPreviousPage).toBe(false);
    });
  });

  // ── softDelete ─────────────────────────────────────────────────────────────
  describe('softDelete', () => {
    it('[HAPPY PATH] nên trả về ApiSuccessResponse deleted khi soft-delete thành công', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue([]);
      mockPrismaService.ingredient.update.mockResolvedValue({ ...mockIngredient, deletedAt: new Date() });

      // Act
      const actualResult = await service.softDelete('ing-uuid-1');

      // Assert
      expect(actualResult.success).toBe(true);
      expect(actualResult.statusCode).toBe(HTTP_STATUS.OK);
      expect(actualResult.data).toBeNull();
      expect(mockPrismaService.ingredient.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ing-uuid-1' },
          data:  expect.objectContaining({ deletedAt: expect.any(Date) }),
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
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue([
        { id: 'recipe-1', dish: { id: 'dish-1', name: 'Burger Bò' } },
      ]);

      // Act & Assert
      await expect(service.softDelete('ing-uuid-1')).rejects.toThrow(ConflictException);
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });

    it('[ERROR PATH] nên trả về details chứa danh sách dish đang dùng ingredient khi throw ConflictException', async () => {
      // Arrange
      mockPrismaService.ingredient.findUnique.mockResolvedValue(mockIngredient);
      mockPrismaService.recipe.findMany.mockResolvedValue([
        { id: 'r-1', dish: { id: 'dish-1', name: 'Burger Bò' } },
        { id: 'r-2', dish: { id: 'dish-2', name: 'Salad Bò' } },
      ]);

      // Act & Assert
      try {
        await service.softDelete('ing-uuid-1');
        fail('Expected ConflictException');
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

      // Assert
      expect(mockPrismaService.ingredient.update).not.toHaveBeenCalled();
    });
  });
});
