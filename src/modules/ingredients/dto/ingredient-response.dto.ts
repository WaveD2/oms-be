// src/modules/ingredients/dto/ingredient-response.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class IngredientResponseDto {
  @ApiProperty({ example: 'uuid-v4' })
  declare readonly id: string;

  @ApiProperty({ example: 'Thịt bò' })
  declare readonly name: string;

  @ApiProperty({ example: 'g', description: "Base unit: 'g' | 'ml' | 'pcs'" })
  declare readonly unit: string;

  @ApiProperty({ example: '5000.00', description: 'Stock quantity in base unit' })
  declare readonly stockQuantity: string;

  @ApiProperty({ example: true })
  declare readonly isActive: boolean;

  @ApiPropertyOptional({ example: null })
  declare readonly deletedAt: Date | null;

  @ApiProperty()
  declare readonly createdAt: Date;

  @ApiProperty()
  declare readonly updatedAt: Date;
}
