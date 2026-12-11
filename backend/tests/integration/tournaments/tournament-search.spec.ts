import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { game, tournament, user } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let organizer: user;
let cs2: game;
let major: tournament;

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

  organizer = await prisma.user.create({
    data: {
      email: 'organizer@test.dev',
      nickname: 'organizer',
      hashed_password: 'x',
    },
  });
  cs2 = await prisma.game.create({ data: { game_name: 'CS2' } });
  major = await prisma.tournament.create({
    data: {
      name: 'Major',
      game_id: cs2.id,
      organizer_id: organizer.id,
      start_at: new Date('2026-01-01'),
      min_teams: 2,
      max_teams: 8,
      min_team_players: 1,
      max_team_players: 5,
    },
  });
});

afterAll(async () => {
  await app.close();
});

describe('GET /tournaments: список турнірів', () => {
  it('фільтрує за грою та статусом, сортує за датою старту (новіші першими), ділить на сторінки', async () => {
    const dota = await prisma.game.create({ data: { game_name: 'Dota 2' } });
    const tournamentData = {
      organizer_id: organizer.id,
      min_teams: 2,
      max_teams: 8,
      min_team_players: 1,
      max_team_players: 5,
    };
    await prisma.tournament.create({
      data: {
        ...tournamentData,
        name: 'Late',
        game_id: cs2.id,
        start_at: new Date('2026-03-01'),
      },
    });
    await prisma.tournament.create({
      data: {
        ...tournamentData,
        name: 'Finished',
        game_id: cs2.id,
        status: 'finished',
      },
    });
    await prisma.tournament.create({
      data: { ...tournamentData, name: 'TI', game_id: dota.id },
    });

    const res = await request(app.getHttpServer())
      .get(`/tournaments?game_id=${cs2.id}&status=registration&limit=1&page=2`)
      .expect(200);

    expect(res.body.total).toBe(2);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].name).toBe('Major');
  });
});

describe('GET /tournaments/:id/applications: заявки на турнір', () => {
  it('фільтрує за статусом і повертає команду та гравців', async () => {
    const captain = await prisma.user.create({
      data: {
        email: 'captain@test.dev',
        nickname: 'captain',
        hashed_password: 'x',
      },
    });
    const player = await prisma.user.create({
      data: {
        email: 'player@test.dev',
        nickname: 'player',
        hashed_password: 'x',
      },
    });
    const navi = await prisma.team.create({ data: { name: 'Navi' } });
    const other = await prisma.team.create({ data: { name: 'Other' } });
    await prisma.tournament_application.create({
      data: {
        tournament_id: major.id,
        team_id: navi.id,
        status: 'accepted',
        tournament_application_member: {
          create: [{ user_id: captain.id }, { user_id: player.id }],
        },
      },
    });
    await prisma.tournament_application.create({
      data: { tournament_id: major.id, team_id: other.id, status: 'pending' },
    });

    const res = await request(app.getHttpServer())
      .get(`/tournaments/${major.id}/applications?status=accepted`)
      .expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items[0].team.name).toBe('Navi');
    expect(res.body.items[0].tournament_application_member).toHaveLength(2);
    expect(
      res.body.items[0].tournament_application_member[0].user.nickname,
    ).toEqual(expect.any(String));
  });
});
