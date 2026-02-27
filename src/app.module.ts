// src/app.module.ts
import { Module } from '@nestjs/common';
import { PrismaModule } from './core/prisma/prisma.module';
import { RedisModule } from './core/redis/redis.module';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [],
  providers: [],
})
export class AppModule {}
