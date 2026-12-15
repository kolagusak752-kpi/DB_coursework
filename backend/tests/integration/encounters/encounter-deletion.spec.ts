import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { encounter } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let ongoingEncounter: encounter;
let finishedEncounter: encounter;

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
  const player = await prisma.user.create({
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
    },
  });

  const teamA = await prisma.team.create({ data: { name: 'Navi' } });
  const teamB = await prisma.team.create({ data: { name: 'Spirit' } });
  const appA = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamA.id, status: 'accepted' },
  });
  const appB = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamB.id, status: 'accepted' },
  });

  ongoingEncounter = await prisma.encounter.create({
    data: {
      tournament_id: major.id,
      stage: 'Semifinal',
      max_matches: 3,
      status: 'ongoing',
      encounter_participant: {
        create: [
          { tournament_application_id: appA.id },
          { tournament_application_id: appB.id },
        ],
      },
      match: {
        create: {
          match_game_id: 'm1',
          map_order: 1,
          winner_tournament_application_id: appA.id,
          player_statistic: {
            create: {
              user_id: player.id,
              kills: 12,
              deaths: 4,
              assists: 3,
            },
          },
        },
      },
    },
  });

  finishedEncounter = await prisma.encounter.create({
    data: {
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 1,
      status: 'finished',
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('hard видалення зустрічі каскадно видаляє учасників, матчі та статистику гравців', async () => {
  const res = await request(app.getHttpServer())
    .delete(`/encounters/${ongoingEncounter.id}`)
    .expect(200);

  expect(res.body).toEqual({ deleted: true, id: ongoingEncounter.id });
  expect(
    await prisma.encounter.findUnique({ where: { id: ongoingEncounter.id } }),
  ).toBeNull();
  expect(
    await prisma.encounter_participant.count({
      where: { encounter_id: ongoingEncounter.id },
    }),
  ).toBe(0);
  expect(
    await prisma.match.count({ where: { encounter_id: ongoingEncounter.id } }),
  ).toBe(0);
  expect(await prisma.player_statistic.count()).toBe(0);
});

it('409 при спробі видалити завершену зустріч', async () => {
  await request(app.getHttpServer())
    .delete(`/encounters/${finishedEncounter.id}`)
    .expect(409);

  expect(
    await prisma.encounter.findUnique({ where: { id: finishedEncounter.id } }),
  ).not.toBeNull();
});

it('404 для неіснуючої зустрічі', async () => {
  await request(app.getHttpServer())
    .delete('/encounters/00000000-0000-4000-8000-000000000000')
    .expect(404);
});
