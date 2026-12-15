import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { encounter, tournament } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let major: tournament;
let minor: tournament;
let finalEncounter: encounter;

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
      email: 'org@test.dev',
      nickname: 'organizer',
      hashed_password: 'x',
    },
  });
  const game = await prisma.game.create({ data: { game_name: 'CS2' } });
  const baseTournament = {
    game_id: game.id,
    organizer_id: organizer.id,
    min_teams: 2,
    max_teams: 8,
    min_team_players: 1,
    max_team_players: 5,
  };

  major = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Major' },
  });
  minor = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Minor' },
  });

  const teamA = await prisma.team.create({ data: { name: 'Navi' } });
  const appA = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamA.id, status: 'accepted' },
  });

  finalEncounter = await prisma.encounter.create({
    data: {
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 5,
      status: 'ongoing',
      encounter_participant: {
        create: [{ tournament_application_id: appA.id }],
      },
    },
  });
  await prisma.encounter.create({
    data: {
      tournament_id: major.id,
      stage: 'Semifinal',
      max_matches: 3,
      status: 'ongoing',
    },
  });
  await prisma.encounter.create({
    data: {
      tournament_id: minor.id,
      stage: 'Group',
      max_matches: 1,
      status: 'scheduled',
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('фільтрує за турніром і статусом, сортує та повертає пагінацію', async () => {
  const res = await request(app.getHttpServer())
    .get('/encounters')
    .query({
      tournament_id: major.id,
      status: 'ongoing',
      sortBy: 'max_matches',
      sortOrder: 'desc',
      page: 1,
      limit: 1,
    })
    .expect(200);

  expect(res.body.meta).toEqual({
    total: 2,
    page: 1,
    limit: 1,
    totalPages: 2,
  });
  expect(res.body.data).toHaveLength(1);
  expect(res.body.data[0].stage).toBe('Final');
});

it('повертає деталі зустрічі за ID разом з учасниками та командами, і 404 для неіснуючої', async () => {
  const res = await request(app.getHttpServer())
    .get(`/encounters/${finalEncounter.id}`)
    .expect(200);

  expect(res.body.id).toBe(finalEncounter.id);
  expect(res.body.encounter_participant).toHaveLength(1);
  expect(
    res.body.encounter_participant[0].tournament_application.team.name,
  ).toBe('Navi');

  await request(app.getHttpServer())
    .get('/encounters/00000000-0000-4000-8000-000000000000')
    .expect(404);
});
