// src/modules/dishes/dishes.service.spec.ts
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../core/prisma/prisma.service';
import { HTTP_MESSAGES, HTTP_STATUS } from '../../core/constants/http.constants';
import { GetDishesQueryDto, DishSortBy, SortOrder } from './dto/get-dishes-query.dto';
import { DishesService } from './dishes.service';

// ─── Mock Factory ─────────────────────────────────────────────────────────────
const mockPrismaService = {
  dish: {
    findMany:   jest.fn(),
    findUnique: jest.fn(),
    count:      jest.fn(),
    update:     jest.fn(),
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

const mockRecipe = {
  id:           'recipe-uuid-1',
  dishId:       'dish-uuid-1',
  ingredientId: 'ing-uuid-1',
  quantity:     '200',
  ingredient:   mockIngredient,
};

const mockDish = {
  id:        'dish-uuid-1',
  name:      'Burger Bò',
  price:     '85000',
  isActive:  true,
  deletedAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  recipes:   [mockRecipe],
};

const mockDeletedDish = {
  ...mockDish,
  id:        'dish-uuid-deleted',
  deletedAt: new Date('2026-01-15'),
};

const defaultQuery: GetDishesQueryDto = {
  page:      1,
  limit:     20,
  search:    undefined,
  sortBy:    DishSortBy.NAME,
  sortOrder: SortOrder.ASC,
  isActive:  undefined,
};

// ─── Test Suite ───────────────────────────────────────────────────────────────
describe('DishesService', () => {
  let service: DishesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DishesService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<DishesService>(DishesService);
    jest.clearAllMocks();
  });

  // ── findAll ────────────────────────────────────────────────────────────────
  describe('findAll', () => {
    it('[HAPPY PATH] nên trả về ApiSuccessResponse với data và meta pagination đúng chuẩn', async () => {
      // Arrange
      const mockList = [mockDish, { ...mockDish, id: 'dish-uuid-2', name: 'Salad Gà' }];
      mockPrismaService.dish.findMany.mockResolvedValue(mockList);
      mockPrismaService.dish.count.mockResolvedValue(2);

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

    it('[HAPPY PATH] nên include recipes với ingredient trong mỗi dish — không N+1', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert — data chứa nested recipes + ingredient
      expect(actualResult.data[0].recipes).toHaveLength(1);
      expect(actualResult.data[0].recipes[0].ingredient).toEqual(mockIngredient);
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: { recipes: { include: { ingredient: true } } },
        }),
      );
    });

    it('[HAPPY PATH] nên filter theo isActive khi được truyền vào', async () => {
      // Arrange
      const query: GetDishesQueryDto = { ...defaultQuery, isActive: true };
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      await service.findAll(query);

      // Assert
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ isActive: true }),
        }),
      );
    });

    it('[HAPPY PATH] nên filter deletedAt IS NULL — không trả về dish đã xóa', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      await service.findAll(defaultQuery);

      // Assert
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
      );
    });

    it('[HAPPY PATH] nên tính đúng hasNextPage và hasPreviousPage khi ở trang giữa', async () => {
      // Arrange: page 2, limit 5, total 15 → 3 pages
      const query: GetDishesQueryDto = { ...defaultQuery, page: 2, limit: 5 };
      mockPrismaService.dish.findMany.mockResolvedValue([]);
      mockPrismaService.dish.count.mockResolvedValue(15);

      // Act
      const actualResult = await service.findAll(query);

      // Assert
      expect(actualResult.meta?.hasNextPage).toBe(true);
      expect(actualResult.meta?.hasPreviousPage).toBe(true);
    });

    it('[EDGE CASE] nên trả về data rỗng và totalPages = 0 khi không có dish nào', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([]);
      mockPrismaService.dish.count.mockResolvedValue(0);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(0);
      expect(actualResult.meta?.total).toBe(0);
      expect(actualResult.meta?.totalPages).toBe(0);
    });
  });

  // ── softDelete ─────────────────────────────────────────────────────────────
  describe('softDelete', () => {
    it('[HAPPY PATH] nên trả về ApiSuccessResponse deleted khi soft-delete thành công', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(mockDish);
      mockPrismaService.dish.update.mockResolvedValue({ ...mockDish, deletedAt: new Date() });

      // Act
      const actualResult = await service.softDelete('dish-uuid-1');

      // Assert
      expect(actualResult.success).toBe(true);
      expect(actualResult.statusCode).toBe(HTTP_STATUS.OK);
      expect(actualResult.data).toBeNull();
      expect(mockPrismaService.dish.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dish-uuid-1' },
          data:  expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });

    it('[ERROR PATH] nên throw NotFoundException khi dish không tồn tại', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(null);

      // Act & Assert
      await expect(service.softDelete('non-existent-id')).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.dish.update).not.toHaveBeenCalled();
    });

    it('[ERROR PATH] nên throw NotFoundException khi dish đã bị soft-delete trước đó', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(mockDeletedDish);

      // Act & Assert
      await expect(service.softDelete('dish-uuid-deleted')).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.dish.update).not.toHaveBeenCalled();
    });

    it('[EDGE CASE] nên KHÔNG gọi update khi dish không tồn tại — DB không bị ảnh hưởng', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(null);

      // Act
      await service.softDelete('ghost-id').catch(() => undefined);

      // Assert
      expect(mockPrismaService.dish.update).not.toHaveBeenCalled();
    });
  });
});
