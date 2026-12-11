import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalFilters(new PrismaExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
});

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE TABLE "user", "game", "team" CASCADE`;

  for (let i = 0; i <= 10; i++) {
    await prisma.team.create({
      data: { name: `Spirit${i}`, created_at: new Date(2026, 0, 1, 12, i) },
    });
  }
  await prisma.team.create({ data: { name: 'Liquid' } });
});

afterAll(async () => {
  await app.close();
});

it('шукає без урахування регістру', async () => {
  const res = await request(app.getHttpServer())
    .get('/teams?search=SPIRIT')
    .expect(200);

  expect(res.body.total).toBe(11);
});

it('сортує від нових до старих і ділить на сторінки по 10', async () => {
  const page1 = await request(app.getHttpServer())
    .get('/teams?search=spirit')
    .expect(200);
  const page2 = await request(app.getHttpServer())
    .get('/teams?search=spirit&page=2')
    .expect(200);

  expect(page1.body.items).toHaveLength(10);
  expect(page1.body.items[0].name).toBe('Spirit10');
  expect(page2.body.items).toHaveLength(1);
  expect(page2.body.items[0].name).toBe('Spirit0');
});
