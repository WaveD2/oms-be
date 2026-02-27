// src/modules/dishes/dto/dish-response.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RecipeIngredientDto {
  @ApiProperty() declare readonly id: string;
  @ApiProperty() declare readonly name: string;
  @ApiProperty() declare readonly unit: string;
  @ApiProperty() declare readonly stockQuantity: string;
}

export class RecipeDto {
  @ApiProperty() declare readonly id: string;
  @ApiProperty() declare readonly quantityRequired: string;
  @ApiProperty({ type: RecipeIngredientDto }) declare readonly ingredient: RecipeIngredientDto;
}

export class DishResponseDto {
  @ApiProperty({ example: 'uuid-v4' }) declare readonly id: string;
  @ApiProperty({ example: 'Burger Bò' }) declare readonly name: string;
  @ApiProperty({ example: '75000.00' }) declare readonly price: string;
  @ApiProperty({ example: true }) declare readonly isActive: boolean;
  @ApiPropertyOptional({ example: null }) declare readonly deletedAt: Date | null;
  @ApiProperty() declare readonly createdAt: Date;
  @ApiProperty() declare readonly updatedAt: Date;
  @ApiProperty({ type: [RecipeDto] }) declare readonly recipes: RecipeDto[];
}
