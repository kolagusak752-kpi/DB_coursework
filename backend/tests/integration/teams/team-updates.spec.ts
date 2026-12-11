import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type { team, user } from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let captain: user;
let navi: team;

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
  const player = await prisma.user.create({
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
});

afterAll(async () => {
  await app.close();
});

describe('PATCH /teams/:teamId: оновлення (оптимістичне блокування)', () => {
  it('оновлює команду, якщо клієнт надіслав актуальний updated_at', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/teams/${navi.id}`)
      .send({ updated_at: navi.updated_at.toISOString(), name: 'Renamed' })
      .expect(200);

    expect(res.body.name).toBe('Renamed');
  });

  it('409, якщо updated_at застарів (команду вже хтось змінив)', async () => {
    const version = navi.updated_at.toISOString();

    await request(app.getHttpServer())
      .patch(`/teams/${navi.id}`)
      .send({ updated_at: version, name: 'First' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/teams/${navi.id}`)
      .send({ updated_at: version, name: 'Second' })
      .expect(409);

    const stored = await prisma.team.findUnique({ where: { id: navi.id } });
    expect(stored?.name).toBe('First');
  });
});

describe('DELETE /teams/:teamId: розформування (soft delete)', () => {
  it('позначає команду видаленою, а учасників вибулими, не видаляючи рядки', async () => {
    await request(app.getHttpServer()).delete(`/teams/${navi.id}`).expect(200);

    const stored = await prisma.team.findUnique({
      where: { id: navi.id },
      include: { team_member: true },
    });
    expect(stored?.status).toBe('disbanded');
    expect(stored?.deleted_at).not.toBeNull();
    expect(stored?.team_member.map((m) => m.status)).toEqual(['left', 'left']);
  });

  it('відкликає заявку і знову відкриває реєстрацію турніру, де звільнилось місце', async () => {
    const tournament = await prisma.tournament.create({
      data: {
        name: 'Major',
        status: 'registration_ended',
        min_teams: 2,
        max_teams: 8,
        min_team_players: 1,
        max_team_players: 5,
        game: { create: { game_name: 'CS2' } },
        user: { connect: { id: captain.id } },
      },
    });
    const application = await prisma.tournament_application.create({
      data: {
        tournament_id: tournament.id,
        team_id: navi.id,
        status: 'accepted',
      },
    });

    await request(app.getHttpServer()).delete(`/teams/${navi.id}`).expect(200);

    const storedApplication = await prisma.tournament_application.findUnique({
      where: { id: application.id },
    });
    const storedTournament = await prisma.tournament.findUnique({
      where: { id: tournament.id },
    });
    expect(storedApplication?.status).toBe('deleted');
    expect(storedTournament?.status).toBe('registration');
  });

  it('409, якщо команда грає в турнірі, що триває, і нічого не змінюється', async () => {
    const tournament = await prisma.tournament.create({
      data: {
        name: 'Major',
        status: 'ongoing',
        min_teams: 2,
        max_teams: 8,
        min_team_players: 1,
        max_team_players: 5,
        game: { create: { game_name: 'CS2' } },
        user: { connect: { id: captain.id } },
      },
    });
    await prisma.tournament_application.create({
      data: {
        tournament_id: tournament.id,
        team_id: navi.id,
        status: 'accepted',
      },
    });

    await request(app.getHttpServer()).delete(`/teams/${navi.id}`).expect(409);

    const stored = await prisma.team.findUnique({ where: { id: navi.id } });
    expect(stored?.status).toBe('active');
    expect(stored?.deleted_at).toBeNull();
  });
});
