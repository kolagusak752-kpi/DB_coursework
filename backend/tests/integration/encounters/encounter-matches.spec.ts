import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  encounter,
  tournament_application,
  user,
} from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let bo3: encounter;
let appA: tournament_application;
let appB: tournament_application;
let appOutsider: tournament_application;
let playerA: user;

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
  playerA = await prisma.user.create({
    data: {
      email: 'alice@test.dev',
      nickname: 'alice',
      hashed_password: 'x',
    },
  });
  const game = await prisma.game.create({ data: { game_name: 'CS2' } });
  const major = await prisma.tournament.create({
    data: {
      name: 'Major',
      game_id: game.id,
      organizer_id: organizer.id,
      min_teams: 2,
      max_teams: 8,
      min_team_players: 1,
      max_team_players: 5,
      status: 'ongoing',
    },
  });

  const teamA = await prisma.team.create({ data: { name: 'Navi' } });
  const teamB = await prisma.team.create({ data: { name: 'Spirit' } });
  const teamC = await prisma.team.create({ data: { name: 'Liquid' } });

  appA = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamA.id, status: 'accepted' },
  });
  appB = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamB.id, status: 'accepted' },
  });
  appOutsider = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamC.id, status: 'accepted' },
  });

  bo3 = await prisma.encounter.create({
    data: {
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 3,
      encounter_participant: {
        create: [
          { tournament_application_id: appA.id },
          { tournament_application_id: appB.id },
        ],
      },
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('веде серію Bo3: 1-ша карта переводить в ongoing, 2-га перемога завершує зустріч і позначає переможця', async () => {
  const first = await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-1',
      map_order: 1,
      winner_tournament_application_id: appA.id,
      player_stats: [{ user_id: playerA.id, kills: 20, deaths: 5, assists: 4 }],
    })
    .expect(201);

  expect(first.body.status).toBe('ongoing');
  expect(first.body.match).toHaveLength(1);
  expect(first.body.match[0].player_statistic).toHaveLength(1);

  const second = await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-2',
      map_order: 2,
      winner_tournament_application_id: appA.id,
    })
    .expect(201);

  expect(second.body.status).toBe('finished');
  const winnerRow = second.body.encounter_participant.find(
    (p: { tournament_application_id: string }) =>
      p.tournament_application_id === appA.id,
  );
  const loserRow = second.body.encounter_participant.find(
    (p: { tournament_application_id: string }) =>
      p.tournament_application_id === appB.id,
  );
  expect(winnerRow.is_winner).toBe(true);
  expect(loserRow.is_winner).toBe(false);

  await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-3',
      map_order: 3,
      winner_tournament_application_id: appB.id,
    })
    .expect(409);
});

it('400, якщо вказаний переможець не є учасником зустрічі', async () => {
  await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-1',
      map_order: 1,
      winner_tournament_application_id: appOutsider.id,
    })
    .expect(400);

  expect(await prisma.match.count()).toBe(0);
});

it('ROLLBACK: помилка при збереженні player_stats відкочує створення матчу', async () => {
  const res = await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-1',
      map_order: 1,
      winner_tournament_application_id: appA.id,
      player_stats: [
        {
          user_id: '00000000-0000-4000-8000-000000000000',
          kills: 10,
          deaths: 2,
          assists: 1,
        },
      ],
    });

  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(await prisma.match.count()).toBe(0);
  expect(await prisma.player_statistic.count()).toBe(0);
});

it('race condition: 2 паралельні вирішальні карти у Bo3 — проходить лише одна (SELECT ... FOR UPDATE)', async () => {
  await request(app.getHttpServer())
    .post(`/encounters/${bo3.id}/matches`)
    .send({
      match_game_id: 'cs2-map-1',
      map_order: 1,
      winner_tournament_application_id: appA.id,
    })
    .expect(201);

  const responses = await Promise.all([
    request(app.getHttpServer()).post(`/encounters/${bo3.id}/matches`).send({
      match_game_id: 'cs2-map-2',
      map_order: 2,
      winner_tournament_application_id: appA.id,
    }),
    request(app.getHttpServer()).post(`/encounters/${bo3.id}/matches`).send({
      match_game_id: 'cs2-map-3',
      map_order: 3,
      winner_tournament_application_id: appA.id,
    }),
  ]);

  const statuses = responses.map((r) => r.status).sort();
  expect(statuses).toEqual([201, 409]);
  expect(await prisma.match.count({ where: { encounter_id: bo3.id } })).toBe(2);
});
