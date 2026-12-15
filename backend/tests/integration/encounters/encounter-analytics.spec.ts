import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { tournament, user } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let major: tournament;
let alice: user;
let bob: user;
let carol: user;
let dave: user;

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

  alice = await prisma.user.create({
    data: { email: 'alice@test.dev', nickname: 'alice', hashed_password: 'x' },
  });
  bob = await prisma.user.create({
    data: { email: 'bob@test.dev', nickname: 'bob', hashed_password: 'x' },
  });
  carol = await prisma.user.create({
    data: { email: 'carol@test.dev', nickname: 'carol', hashed_password: 'x' },
  });
  dave = await prisma.user.create({
    data: { email: 'dave@test.dev', nickname: 'dave', hashed_password: 'x' },
  });
  const eve = await prisma.user.create({
    data: { email: 'eve@test.dev', nickname: 'eve', hashed_password: 'x' },
  });

  const game = await prisma.game.create({ data: { game_name: 'CS2' } });
  const baseTournament = {
    game_id: game.id,
    organizer_id: alice.id,
    min_teams: 2,
    max_teams: 8,
    min_team_players: 1,
    max_team_players: 5,
  };

  major = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Major' },
  });
  const other = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Other' },
  });

  const majorEnc = await prisma.encounter.create({
    data: { tournament_id: major.id, stage: 'Final', max_matches: 3 },
  });
  const otherEnc = await prisma.encounter.create({
    data: { tournament_id: other.id, stage: 'Final', max_matches: 1 },
  });

  await prisma.match.create({
    data: {
      encounter_id: majorEnc.id,
      match_game_id: 'm1',
      map_order: 1,
      player_statistic: {
        create: [
          { user_id: alice.id, kills: 10, deaths: 0, assists: 2 },
          { user_id: bob.id, kills: 10, deaths: 1, assists: 5 },
          { user_id: carol.id, kills: 12, deaths: 1, assists: 3 },
          { user_id: dave.id, kills: 5, deaths: 2, assists: 2 },
          { user_id: eve.id, kills: 30, deaths: 1, assists: 10 },
        ],
      },
    },
  });

  await prisma.match.create({
    data: {
      encounter_id: majorEnc.id,
      match_game_id: 'm2',
      map_order: 2,
      player_statistic: {
        create: [
          { user_id: alice.id, kills: 5, deaths: 0, assists: 3 },
          { user_id: bob.id, kills: 10, deaths: 1, assists: 5 },
          { user_id: carol.id, kills: 8, deaths: 1, assists: 7 },
          { user_id: dave.id, kills: 2, deaths: 2, assists: 0 },
        ],
      },
    },
  });

  await prisma.match.create({
    data: {
      encounter_id: otherEnc.id,
      match_game_id: 'other-m1',
      map_order: 1,
      player_statistic: {
        create: [{ user_id: dave.id, kills: 100, deaths: 0, assists: 50 }],
      },
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('рахує KDA з захистом від 0 смертей, відсікає через HAVING minMatches і ранжує через DENSE_RANK', async () => {
  const res = await request(app.getHttpServer())
    .get(`/encounters/leaderboard/${major.id}`)
    .query({ minMatches: 2 })
    .expect(200);

  expect(res.body).toEqual([
    {
      rank: 1,
      user_id: alice.id,
      nickname: 'alice',
      tournament_name: 'Major',
      matches_played: 2,
      total_kills: 15,
      total_deaths: 0,
      total_assists: 5,
      kda: 20,
    },
    {
      rank: 2,
      user_id: bob.id,
      nickname: 'bob',
      tournament_name: 'Major',
      matches_played: 2,
      total_kills: 20,
      total_deaths: 2,
      total_assists: 10,
      kda: 15,
    },
    {
      rank: 2,
      user_id: carol.id,
      nickname: 'carol',
      tournament_name: 'Major',
      matches_played: 2,
      total_kills: 20,
      total_deaths: 2,
      total_assists: 10,
      kda: 15,
    },
    {
      rank: 3,
      user_id: dave.id,
      nickname: 'dave',
      tournament_name: 'Major',
      matches_played: 2,
      total_kills: 7,
      total_deaths: 4,
      total_assists: 2,
      kda: 2.25,
    },
  ]);
});
