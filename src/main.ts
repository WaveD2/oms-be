// src/main.ts
import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './core/filters/http-exception.filter';
import { loadAppConfig } from './config/app.config';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig();
  const app = await NestFactory.create(AppModule);

  // Bảo mật
  app.use(helmet());
  app.enableCors({ origin: '*' });

  // Tiền tố toàn cục & phiên bản URI
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Bộ lọc ngoại lệ toàn cục — phải đăng ký trước pipe
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Validation toàn cục
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist:            true,
      forbidNonWhitelisted: true,
      transform:            true,
    }),
  );

  // Swagger
  const swaggerConfig = new DocumentBuilder()
    .setTitle('OMS Mini API')
    .setDescription('Hệ thống Quản lý Đơn hàng — Backend Bếp Trung tâm')
    .setVersion('1.0')
    .addBearerAuth()
    .addTag('OMS')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, swaggerConfig));

  // Tắt máy chủ an toàn
  app.enableShutdownHooks();

  await app.listen(config.port);
  console.log(`Ứng dụng đang chạy tại: http://localhost:${config.port}/api/v1`);
  console.log(`Tài liệu Swagger: http://localhost:${config.port}/docs`);
}

bootstrap();
