import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { team } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let navi: team;
let spirit: team;
let liquid: team;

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

  navi = await prisma.team.create({ data: { name: 'Navi' } });
  spirit = await prisma.team.create({ data: { name: 'Spirit' } });
  liquid = await prisma.team.create({ data: { name: 'Liquid' } });

  const organizer = await prisma.user.create({
    data: {
      email: 'organizer@test.dev',
      nickname: 'organizer',
      hashed_password: 'x',
    },
  });
  const game = await prisma.game.create({ data: { game_name: 'CS2' } });
  const tournamentData = {
    game_id: game.id,
    organizer_id: organizer.id,
    min_teams: 2,
    max_teams: 8,
    min_team_players: 1,
    max_team_players: 5,
  };
  const cup = await prisma.tournament.create({
    data: { ...tournamentData, name: 'Cup', status: 'finished' },
  });
  const league = await prisma.tournament.create({
    data: { ...tournamentData, name: 'League', status: 'finished' },
  });
  const old = await prisma.tournament.create({
    data: { ...tournamentData, name: 'Old', status: 'deleted' },
  });

  const cupNavi = await prisma.tournament_application.create({
    data: { tournament_id: cup.id, team_id: navi.id, status: 'accepted' },
  });
  const cupSpirit = await prisma.tournament_application.create({
    data: { tournament_id: cup.id, team_id: spirit.id, status: 'accepted' },
  });
  await prisma.tournament_application.create({
    data: { tournament_id: cup.id, team_id: liquid.id, status: 'rejected' },
  });
  await prisma.encounter.create({
    data: {
      tournament_id: cup.id,
      stage: 'final',
      max_matches: 3,
      status: 'finished',
      encounter_participant: {
        create: [
          { tournament_application_id: cupNavi.id, is_winner: true },
          { tournament_application_id: cupSpirit.id, is_winner: false },
        ],
      },
    },
  });
  await prisma.encounter.create({
    data: {
      tournament_id: cup.id,
      stage: 'final',
      max_matches: 3,
      status: 'scheduled',
      encounter_participant: {
        create: [
          { tournament_application_id: cupNavi.id },
          { tournament_application_id: cupSpirit.id },
        ],
      },
    },
  });

  const leagueNavi = await prisma.tournament_application.create({
    data: { tournament_id: league.id, team_id: navi.id, status: 'accepted' },
  });
  const leagueSpirit = await prisma.tournament_application.create({
    data: { tournament_id: league.id, team_id: spirit.id, status: 'accepted' },
  });
  await prisma.encounter.create({
    data: {
      tournament_id: league.id,
      stage: 'final',
      max_matches: 3,
      status: 'finished',
      encounter_participant: {
        create: [
          { tournament_application_id: leagueNavi.id, is_winner: false },
          { tournament_application_id: leagueSpirit.id, is_winner: true },
        ],
      },
    },
  });

  await prisma.tournament_application.create({
    data: { tournament_id: old.id, team_id: navi.id, status: 'accepted' },
  });
});

afterAll(async () => {
  await app.close();
});

it('рахує статистику кожної команди і ранжує їх з урахуванням нічиїх (RANK)', async () => {
  const res = await request(app.getHttpServer())
    .get('/teams/analytics/activity')
    .expect(200);

  expect(res.body).toEqual([
    {
      team_id: navi.id,
      name: 'Navi',
      applications_total: 2,
      applications_accepted: 2,
      encounters_played: 2,
      encounters_won: 1,
      win_rate: 50,
      team_rank: 1,
    },
    {
      team_id: spirit.id,
      name: 'Spirit',
      applications_total: 2,
      applications_accepted: 2,
      encounters_played: 2,
      encounters_won: 1,
      win_rate: 50,
      team_rank: 1,
    },
    {
      team_id: liquid.id,
      name: 'Liquid',
      applications_total: 1,
      applications_accepted: 0,
      encounters_played: 0,
      encounters_won: 0,
      win_rate: null,
      team_rank: 3,
    },
  ]);
});

it('HAVING відсікає команди, у яких заявок менше за min_applications', async () => {
  const res = await request(app.getHttpServer())
    .get('/teams/analytics/activity?min_applications=2')
    .expect(200);

  expect(res.body.map((row: { name: string }) => row.name)).toEqual([
    'Navi',
    'Spirit',
  ]);
});
