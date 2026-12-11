import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type {
  tournament,
  tournament_application,
} from '../../../generated/prisma/client';
import { AppModule } from '../../../src/app/app.module';
import { PrismaExceptionFilter } from '../../../src/filters/prisma-exception.filter';
import { PrismaService } from '../../../src/prisma/prisma.service';

let app: INestApplication<App>;
let prisma: PrismaService;
let major: tournament;
let application: tournament_application;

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
  const captain = await prisma.user.create({
    data: {
      email: 'captain@test.dev',
      nickname: 'captain',
      hashed_password: 'x',
    },
  });
  const navi = await prisma.team.create({ data: { name: 'Navi' } });

  major = await prisma.tournament.create({
    data: {
      name: 'Major',
      game: { create: { game_name: 'CS2' } },
      user: { connect: { id: organizer.id } },
      min_teams: 2,
      max_teams: 8,
      min_team_players: 1,
      max_team_players: 5,
    },
  });
  application = await prisma.tournament_application.create({
    data: {
      tournament_id: major.id,
      team_id: navi.id,
      status: 'accepted',
      tournament_application_member: { create: [{ user_id: captain.id }] },
    },
  });
});

afterAll(async () => {
  await app.close();
});

describe('DELETE /tournaments/:id: видалення турніру (soft delete)', () => {
  it('позначає турнір видаленим, не видаляючи рядок, і ховає його зі списку', async () => {
    await request(app.getHttpServer())
      .delete(`/tournaments/${major.id}`)
      .expect(200);

    const stored = await prisma.tournament.findUnique({
      where: { id: major.id },
    });
    expect(stored?.status).toBe('deleted');

    const list = await request(app.getHttpServer())
      .get('/tournaments')
      .expect(200);
    expect(list.body.total).toBe(0);
  });

  it('409 для турніру, що вже триває', async () => {
    await prisma.tournament.update({
      where: { id: major.id },
      data: { status: 'ongoing' },
    });

    await request(app.getHttpServer())
      .delete(`/tournaments/${major.id}`)
      .expect(409);
  });
});

describe('DELETE /tournaments/applications/:id: відкликання заявки (hard delete)', () => {
  it('фізично видаляє заявку разом з гравцями і знову відкриває реєстрацію', async () => {
    await prisma.tournament.update({
      where: { id: major.id },
      data: { status: 'registration_ended' },
    });

    await request(app.getHttpServer())
      .delete(`/tournaments/applications/${application.id}`)
      .expect(200);

    expect(await prisma.tournament_application.count()).toBe(0);
    expect(await prisma.tournament_application_member.count()).toBe(0);
    const stored = await prisma.tournament.findUnique({
      where: { id: major.id },
    });
    expect(stored?.status).toBe('registration');
  });

  it('409, якщо турнір уже завершено: історія участі зберігається', async () => {
    await prisma.tournament.update({
      where: { id: major.id },
      data: { status: 'finished' },
    });

    await request(app.getHttpServer())
      .delete(`/tournaments/applications/${application.id}`)
      .expect(409);

    expect(await prisma.tournament_application.count()).toBe(1);
  });
});
