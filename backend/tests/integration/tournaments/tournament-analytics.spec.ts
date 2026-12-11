import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { tournament } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let major: tournament;
let minor: tournament;
let ti: tournament;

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

  const alice = await prisma.user.create({
    data: { email: 'alice@test.dev', nickname: 'alice', hashed_password: 'x' },
  });
  const bob = await prisma.user.create({
    data: { email: 'bob@test.dev', nickname: 'bob', hashed_password: 'x' },
  });
  const carol = await prisma.user.create({
    data: { email: 'carol@test.dev', nickname: 'carol', hashed_password: 'x' },
  });
  const navi = await prisma.team.create({ data: { name: 'Navi' } });
  const spirit = await prisma.team.create({ data: { name: 'Spirit' } });
  const liquid = await prisma.team.create({ data: { name: 'Liquid' } });
  const cs2 = await prisma.game.create({ data: { game_name: 'CS2' } });
  const dota = await prisma.game.create({ data: { game_name: 'Dota 2' } });

  const tournamentData = {
    organizer_id: alice.id,
    min_teams: 2,
    max_teams: 8,
    min_team_players: 1,
    max_team_players: 5,
  };
  major = await prisma.tournament.create({
    data: { ...tournamentData, name: 'Major', game_id: cs2.id },
  });
  minor = await prisma.tournament.create({
    data: { ...tournamentData, name: 'Minor', game_id: cs2.id },
  });
  const old = await prisma.tournament.create({
    data: {
      ...tournamentData,
      name: 'Old',
      game_id: cs2.id,
      status: 'deleted',
    },
  });
  ti = await prisma.tournament.create({
    data: { ...tournamentData, name: 'TI', game_id: dota.id },
  });

  await prisma.tournament_application.create({
    data: {
      tournament_id: major.id,
      team_id: navi.id,
      status: 'accepted',
      tournament_application_member: {
        create: [{ user_id: alice.id }, { user_id: bob.id }],
      },
    },
  });
  await prisma.tournament_application.create({
    data: {
      tournament_id: major.id,
      team_id: spirit.id,
      status: 'accepted',
      tournament_application_member: { create: [{ user_id: carol.id }] },
    },
  });
  await prisma.tournament_application.create({
    data: {
      tournament_id: major.id,
      team_id: liquid.id,
      status: 'pending',
      tournament_application_member: { create: [{ user_id: carol.id }] },
    },
  });
  await prisma.tournament_application.create({
    data: {
      tournament_id: minor.id,
      team_id: spirit.id,
      status: 'accepted',
      tournament_application_member: { create: [{ user_id: carol.id }] },
    },
  });
  await prisma.tournament_application.create({
    data: { tournament_id: old.id, team_id: navi.id, status: 'accepted' },
  });
  await prisma.tournament_application.create({
    data: {
      tournament_id: ti.id,
      team_id: navi.id,
      status: 'accepted',
      tournament_application_member: {
        create: [{ user_id: alice.id }, { user_id: bob.id }],
      },
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('рахує лише прийняті заявки, пропускає видалені турніри і ранжує турніри всередині гри (DENSE_RANK)', async () => {
  const res = await request(app.getHttpServer())
    .get('/tournaments/analytics')
    .expect(200);

  expect(res.body).toEqual([
    {
      tournament_id: major.id,
      title: 'Major',
      game_name: 'CS2',
      accepted_teams: 2,
      total_players: 3,
      avg_roster: 1.5,
      min_roster: 1,
      max_roster: 2,
      rank_in_game: 1,
    },
    {
      tournament_id: minor.id,
      title: 'Minor',
      game_name: 'CS2',
      accepted_teams: 1,
      total_players: 1,
      avg_roster: 1,
      min_roster: 1,
      max_roster: 1,
      rank_in_game: 2,
    },
    {
      tournament_id: ti.id,
      title: 'TI',
      game_name: 'Dota 2',
      accepted_teams: 1,
      total_players: 2,
      avg_roster: 2,
      min_roster: 2,
      max_roster: 2,
      rank_in_game: 1,
    },
  ]);
});
