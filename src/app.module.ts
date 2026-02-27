// src/app.module.ts
import { Module } from '@nestjs/common';
import { PrismaModule } from './core/prisma/prisma.module';
import { RedisModule } from './core/redis/redis.module';
import { IngredientsModule } from './modules/ingredients/ingredients.module';
import { DishesModule } from './modules/dishes/dishes.module';

@Module({
  imports: [PrismaModule, RedisModule, IngredientsModule, DishesModule],
  controllers: [],
  providers: [],
})
export class AppModule {}
