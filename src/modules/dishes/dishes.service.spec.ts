// src/modules/dishes/dishes.service.spec.ts
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DishSortBy, GetDishesQueryDto, SortOrder } from './dto/get-dishes-query.dto';
import { DishesService } from './dishes.service';

// ─── Mock Factory ─────────────────────────────────────────────────────────────
const mockPrismaService = {
  dish: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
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

const mockRecipe = {
  id: 'recipe-uuid-1',
  dishId: 'dish-uuid-1',
  ingredientId: 'ing-uuid-1',
  quantityRequired: '150',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  ingredient: mockIngredient,
};

const mockDish = {
  id: 'dish-uuid-1',
  name: 'Burger Bò',
  price: '75000',
  isActive: true,
  deletedAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  recipes: [mockRecipe],
};

const mockDeletedDish = {
  ...mockDish,
  id: 'dish-uuid-deleted',
  deletedAt: new Date('2026-01-15'),
};

const defaultQuery: GetDishesQueryDto = {
  page: 1,
  limit: 20,
  search: undefined,
  sortBy: DishSortBy.NAME,
  sortOrder: SortOrder.ASC,
  isActive: undefined,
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
    it('[HAPPY PATH] nên trả về danh sách dish kèm recipes và ingredients trong 1 query (không N+1)', async () => {
      // Arrange
      const mockList = [mockDish, { ...mockDish, id: 'dish-uuid-2', name: 'Salad Bò' }];
      mockPrismaService.dish.findMany.mockResolvedValue(mockList);
      mockPrismaService.dish.count.mockResolvedValue(2);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(2);
      expect(actualResult.data[0].recipes[0].ingredient.name).toBe('Thịt bò');
      expect(actualResult.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
      // Verify include được dùng — không N+1
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ include: expect.objectContaining({ recipes: expect.anything() }) }),
      );
      // findMany và count chỉ gọi 1 lần mỗi cái (Promise.all)
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledTimes(1);
      expect(mockPrismaService.dish.count).toHaveBeenCalledTimes(1);
    });

    it('[HAPPY PATH] nên filter deleted_at IS NULL — không trả về dish đã xóa', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      await service.findAll(defaultQuery);

      // Assert
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deletedAt: null }),
        }),
      );
    });

    it('[HAPPY PATH] nên filter theo isActive khi được truyền vào query', async () => {
      // Arrange
      const activeQuery: GetDishesQueryDto = { ...defaultQuery, isActive: true };
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      await service.findAll(activeQuery);

      // Assert
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ isActive: true }),
        }),
      );
    });

    it('[HAPPY PATH] nên áp dụng search case-insensitive theo tên dish', async () => {
      // Arrange
      const searchQuery: GetDishesQueryDto = { ...defaultQuery, search: 'burger' };
      mockPrismaService.dish.findMany.mockResolvedValue([mockDish]);
      mockPrismaService.dish.count.mockResolvedValue(1);

      // Act
      await service.findAll(searchQuery);

      // Assert
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            name: { contains: 'burger', mode: 'insensitive' },
          }),
        }),
      );
    });

    it('[HAPPY PATH] nên tính đúng pagination meta', async () => {
      // Arrange: 55 dishes, limit 10, page 2 → skip = 10, totalPages = 6
      const query: GetDishesQueryDto = { ...defaultQuery, page: 2, limit: 10 };
      mockPrismaService.dish.findMany.mockResolvedValue([]);
      mockPrismaService.dish.count.mockResolvedValue(55);

      // Act
      const actualResult = await service.findAll(query);

      // Assert
      expect(actualResult.meta).toEqual({ page: 2, limit: 10, total: 55, totalPages: 6 });
      expect(mockPrismaService.dish.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 }),
      );
    });

    it('[EDGE CASE] nên trả về data rỗng khi không có dish nào', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([]);
      mockPrismaService.dish.count.mockResolvedValue(0);

      // Act
      const actualResult = await service.findAll(defaultQuery);

      // Assert
      expect(actualResult.data).toHaveLength(0);
      expect(actualResult.meta.total).toBe(0);
      expect(actualResult.meta.totalPages).toBe(0);
    });

    it('[EDGE CASE] nên không thêm filter isActive khi isActive là undefined', async () => {
      // Arrange
      mockPrismaService.dish.findMany.mockResolvedValue([]);
      mockPrismaService.dish.count.mockResolvedValue(0);

      // Act
      await service.findAll({ ...defaultQuery, isActive: undefined });

      // Assert — where không được có key isActive
      const callArgs = mockPrismaService.dish.findMany.mock.calls[0][0] as { where: Record<string, unknown> };
      expect(callArgs.where).not.toHaveProperty('isActive');
    });
  });

  // ── softDelete ─────────────────────────────────────────────────────────────
  describe('softDelete', () => {
    it('[HAPPY PATH] nên soft-delete thành công khi dish tồn tại và chưa bị xóa', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(mockDish);
      mockPrismaService.dish.update.mockResolvedValue({ ...mockDish, deletedAt: new Date() });

      // Act
      await service.softDelete('dish-uuid-1');

      // Assert
      expect(mockPrismaService.dish.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dish-uuid-1' },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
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

    it('[EDGE CASE] nên KHÔNG gọi update khi dish không tồn tại', async () => {
      // Arrange
      mockPrismaService.dish.findUnique.mockResolvedValue(null);

      // Act
      await service.softDelete('non-existent-id').catch(() => undefined);

      // Assert
      expect(mockPrismaService.dish.update).not.toHaveBeenCalled();
    });
  });
});
