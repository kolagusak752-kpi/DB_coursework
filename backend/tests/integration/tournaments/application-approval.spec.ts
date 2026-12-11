import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  tournament,
  tournament_application,
} from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let major: tournament;
let applicationA: tournament_application;
let applicationB: tournament_application;
let applicationC: tournament_application;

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

  const organizer = await prisma.user.create({
    data: {
      email: 'organizer@test.dev',
      nickname: 'organizer',
      hashed_password: 'x',
    },
  });

  major = await prisma.tournament.create({
    data: {
      name: 'Major',
      game: { create: { game_name: 'CS2' } },
      user: { connect: { id: organizer.id } },
      min_teams: 2,
      max_teams: 2,
      min_team_players: 1,
      max_team_players: 5,
    },
  });
  const teamA = await prisma.team.create({ data: { name: 'A' } });
  const teamB = await prisma.team.create({ data: { name: 'B' } });
  const teamC = await prisma.team.create({ data: { name: 'C' } });
  applicationA = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamA.id },
  });
  applicationB = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamB.id },
  });
  applicationC = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamC.id },
  });
});

afterAll(async () => {
  await app.close();
});

it('переводить заявку в accepted, реєстрація лишається відкритою', async () => {
  const res = await request(app.getHttpServer())
    .patch(`/tournaments/applications/${applicationA.id}/approve`)
    .expect(200);

  expect(res.body.status).toBe('accepted');
  const stored = await prisma.tournament.findUnique({
    where: { id: major.id },
  });
  expect(stored?.status).toBe('registration');
});

it('схвалення останнього вільного місця закриває реєстрацію', async () => {
  await request(app.getHttpServer())
    .patch(`/tournaments/applications/${applicationA.id}/approve`)
    .expect(200);
  await request(app.getHttpServer())
    .patch(`/tournaments/applications/${applicationB.id}/approve`)
    .expect(200);

  const stored = await prisma.tournament.findUnique({
    where: { id: major.id },
  });
  expect(stored?.status).toBe('registration_ended');
});

it('409, якщо реєстрацію вже закрито', async () => {
  await prisma.tournament.update({
    where: { id: major.id },
    data: { status: 'ongoing' },
  });

  await request(app.getHttpServer())
    .patch(`/tournaments/applications/${applicationA.id}/approve`)
    .expect(409);
});

it('race condition: з 3 паралельних схвалень на 2 місця проходять лише два (SELECT ... FOR UPDATE)', async () => {
  const responses = await Promise.all(
    [applicationA, applicationB, applicationC].map((a) =>
      request(app.getHttpServer()).patch(
        `/tournaments/applications/${a.id}/approve`,
      ),
    ),
  );

  const statuses = responses.map((r) => r.status).sort();
  expect(statuses).toEqual([200, 200, 409]);
  expect(
    await prisma.tournament_application.count({
      where: { status: 'accepted' },
    }),
  ).toBe(2);
});
