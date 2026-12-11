import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { team, tournament, user } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { TournamentsRepository } from '../../../src/tournaments/tournaments.repository';

let app: INestApplication<App>;
let prisma: PrismaService;
let captain: user;
let player: user;
let navi: team;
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

  const organizer = await prisma.user.create({
    data: {
      email: 'organizer@test.dev',
      nickname: 'organizer',
      hashed_password: 'x',
    },
  });
  captain = await prisma.user.create({
    data: {
      email: 'captain@test.dev',
      nickname: 'captain',
      hashed_password: 'x',
    },
  });
  player = await prisma.user.create({
    data: {
      email: 'player@test.dev',
      nickname: 'player',
      hashed_password: 'x',
    },
  });

  navi = await prisma.team.create({
    data: {
      name: 'Navi',
      team_member: {
        create: [
          {
            user_id: captain.id,
            team_member_role: { create: { role: 'captain' } },
          },
          {
            user_id: player.id,
            team_member_role: { create: { role: 'player' } },
          },
        ],
      },
    },
  });

  major = await prisma.tournament.create({
    data: {
      name: 'Major',
      game: { create: { game_name: 'CS2' } },
      user: { connect: { id: organizer.id } },
      min_teams: 2,
      max_teams: 8,
      min_team_players: 2,
      max_team_players: 3,
    },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
});

it('в одній транзакції створює заявку та всіх заявлених гравців', async () => {
  const res = await request(app.getHttpServer())
    .post('/tournaments/applications')
    .send({
      tournament_id: major.id,
      team_id: navi.id,
      member_ids: [captain.id, player.id],
    })
    .expect(201);

  expect(res.body.status).toBe('pending');
  expect(res.body.team.id).toBe(navi.id);
  expect(await prisma.tournament_application_member.count()).toBe(2);
});

it('400, якщо гравців менше, ніж дозволяє турнір, і нічого не створюється', async () => {
  await request(app.getHttpServer())
    .post('/tournaments/applications')
    .send({
      tournament_id: major.id,
      team_id: navi.id,
      member_ids: [captain.id],
    })
    .expect(400);

  expect(await prisma.tournament_application.count()).toBe(0);
});

it('409 при повторній заявці тієї ж команди', async () => {
  const body = {
    tournament_id: major.id,
    team_id: navi.id,
    member_ids: [captain.id, player.id],
  };

  await request(app.getHttpServer())
    .post('/tournaments/applications')
    .send(body)
    .expect(201);
  await request(app.getHttpServer())
    .post('/tournaments/applications')
    .send(body)
    .expect(409);

  expect(await prisma.tournament_application.count()).toBe(1);
});

it('ROLLBACK: якщо падає вставка гравців, заявка теж не зберігається', async () => {
  jest
    .spyOn(app.get(TournamentsRepository), 'createApplicationMembers')
    .mockRejectedValueOnce(new Error('збій БД'));

  await request(app.getHttpServer())
    .post('/tournaments/applications')
    .send({
      tournament_id: major.id,
      team_id: navi.id,
      member_ids: [captain.id, player.id],
    })
    .expect(500);

  expect(await prisma.tournament_application.count()).toBe(0);
});
