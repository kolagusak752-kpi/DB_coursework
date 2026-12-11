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
let player: user;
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
      max_team_players: 5,
      team_member: {
        create: [
          {
            user_id: captain.id,
            joined_at: new Date('2026-01-01'),
            team_member_role: { create: { role: 'captain' } },
          },
          {
            user_id: player.id,
            joined_at: new Date('2026-01-02'),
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

describe('GET /teams/:teamId/members: перегляд складу', () => {
  it('повертає лише активних учасників за датою вступу і без пароля', async () => {
    const former = await prisma.user.create({
      data: {
        email: 'former@test.dev',
        nickname: 'former',
        hashed_password: 'x',
      },
    });
    await prisma.team_member.create({
      data: { team_id: navi.id, user_id: former.id, status: 'left' },
    });

    const res = await request(app.getHttpServer())
      .get(`/teams/${navi.id}/members`)
      .expect(200);

    expect(res.body.total).toBe(2);
    expect(res.body.items[0].user.id).toBe(captain.id);
    expect(res.body.items[1].user.id).toBe(player.id);
    expect(res.body.items[0].user.hashed_password).toBeUndefined();
  });
});

describe('POST /teams/:teamId/members: додавання гравця', () => {
  it('додає гравця з роллю player', async () => {
    const newbie = await prisma.user.create({
      data: {
        email: 'newbie@test.dev',
        nickname: 'newbie',
        hashed_password: 'x',
      },
    });

    await request(app.getHttpServer())
      .post(`/teams/${navi.id}/members`)
      .send({ user_id: newbie.id })
      .expect(201);

    const member = await prisma.team_member.findFirst({
      where: { team_id: navi.id, user_id: newbie.id },
      include: { team_member_role: true },
    });
    expect(member?.team_member_role[0].role).toBe('player');
  });

  it('409, якщо склад уже повний', async () => {
    await prisma.team.update({
      where: { id: navi.id },
      data: { max_team_players: 2 },
    });
    const newbie = await prisma.user.create({
      data: {
        email: 'newbie@test.dev',
        nickname: 'newbie',
        hashed_password: 'x',
      },
    });

    await request(app.getHttpServer())
      .post(`/teams/${navi.id}/members`)
      .send({ user_id: newbie.id })
      .expect(409);
  });

  it('race condition: з 5 паралельних запитів на 1 вільне місце проходить лише один (SELECT ... FOR UPDATE)', async () => {
    await prisma.team.update({
      where: { id: navi.id },
      data: { max_team_players: 3 },
    });
    const users = await prisma.user.createManyAndReturn({
      data: ['u1', 'u2', 'u3', 'u4', 'u5'].map((nick) => ({
        email: `${nick}@test.dev`,
        nickname: nick,
        hashed_password: 'x',
      })),
    });

    const responses = await Promise.all(
      users.map((u) =>
        request(app.getHttpServer())
          .post(`/teams/${navi.id}/members`)
          .send({ user_id: u.id }),
      ),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(
      await prisma.team_member.count({ where: { team_id: navi.id } }),
    ).toBe(3);
  });
});

describe('DELETE /teams/:teamId/members/:userId: виключення гравця (hard delete)', () => {
  it('фізично видаляє учасника, а його ролі видаляються каскадно', async () => {
    await request(app.getHttpServer())
      .delete(`/teams/${navi.id}/members/${player.id}`)
      .expect(200);

    expect(await prisma.team_member.count()).toBe(1);
    expect(await prisma.team_member_role.count()).toBe(1);
  });

  it('409 при спробі виключити капітана', async () => {
    await request(app.getHttpServer())
      .delete(`/teams/${navi.id}/members/${captain.id}`)
      .expect(409);

    expect(await prisma.team_member.count()).toBe(2);
  });
});
