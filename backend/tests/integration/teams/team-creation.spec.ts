import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { user } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { TeamsRepository } from '../../../src/teams/teams.repository';

let app: INestApplication<App>;
let prisma: PrismaService;
let captain: user;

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

  captain = await prisma.user.create({
    data: {
      email: 'captain@test.dev',
      nickname: 'captain',
      hashed_password: 'x',
    },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
});

it('в одній транзакції створює команду, учасника-капітана та його роль', async () => {
  const res = await request(app.getHttpServer())
    .post('/teams/create')
    .send({ captain_id: captain.id, name: 'Navi', max_team_players: 5 })
    .expect(201);

  expect(res.body.name).toBe('Navi');
  expect(res.body.team_member).toHaveLength(1);
  expect(res.body.team_member[0].user.id).toBe(captain.id);
  expect(res.body.team_member[0].team_member_role).toEqual([
    { role: 'captain' },
  ]);
});

it('404, якщо капітана не існує, і команда не створюється', async () => {
  await request(app.getHttpServer())
    .post('/teams/create')
    .send({
      captain_id: '00000000-0000-4000-8000-000000000000',
      name: 'Ghosts',
    })
    .expect(404);

  expect(await prisma.team.count()).toBe(0);
});

it('ROLLBACK: якщо падає вставка ролі, команда й учасник теж не зберігаються', async () => {
  jest
    .spyOn(app.get(TeamsRepository), 'createTeamMemberRole')
    .mockRejectedValueOnce(new Error('збій БД'));

  await request(app.getHttpServer())
    .post('/teams/create')
    .send({ captain_id: captain.id, name: 'Rollback' })
    .expect(500);

  expect(await prisma.team.count()).toBe(0);
  expect(await prisma.team_member.count()).toBe(0);
});
