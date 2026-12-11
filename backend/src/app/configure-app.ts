import { INestApplication, ValidationPipe } from '@nestjs/common';
import { PrismaExceptionFilter } from '../filters/prisma-exception.filter';

export function configureApp<T extends INestApplication>(app: T): T {
  app.useGlobalFilters(new PrismaExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  return app;
}
