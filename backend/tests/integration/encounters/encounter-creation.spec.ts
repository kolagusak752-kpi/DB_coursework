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
let otherTournament: tournament;
let appA: tournament_application;
let appB: tournament_application;
let appPending: tournament_application;
let appOtherTournament: tournament_application;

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
  const game = await prisma.game.create({ data: { game_name: 'CS2' } });
  const baseTournament = {
    game_id: game.id,
    organizer_id: organizer.id,
    min_teams: 2,
    max_teams: 8,
    min_team_players: 1,
    max_team_players: 5,
  };

  major = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Major', status: 'ongoing' },
  });
  otherTournament = await prisma.tournament.create({
    data: { ...baseTournament, name: 'Minor', status: 'ongoing' },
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
  appPending = await prisma.tournament_application.create({
    data: { tournament_id: major.id, team_id: teamC.id, status: 'pending' },
  });
  appOtherTournament = await prisma.tournament_application.create({
    data: {
      tournament_id: otherTournament.id,
      team_id: teamA.id,
      status: 'accepted',
    },
  });
});

afterAll(async () => {
  await app.close();
});

it('створює зустріч і обох учасників в одній транзакції', async () => {
  const res = await request(app.getHttpServer())
    .post('/encounters')
    .send({
      tournament_id: major.id,
      stage: 'Semifinal',
      max_matches: 3,
      participant_application_ids: [appA.id, appB.id],
    })
    .expect(201);

  expect(res.body.status).toBe('scheduled');
  expect(res.body.stage).toBe('Semifinal');
  expect(res.body.max_matches).toBe(3);
  expect(res.body.encounter_participant).toHaveLength(2);
  expect(await prisma.encounter.count()).toBe(1);
  expect(await prisma.encounter_participant.count()).toBe(2);
});

it('409, якщо одна із заявок не має статусу accepted', async () => {
  await request(app.getHttpServer())
    .post('/encounters')
    .send({
      tournament_id: major.id,
      stage: 'Semifinal',
      max_matches: 3,
      participant_application_ids: [appA.id, appPending.id],
    })
    .expect(409);

  expect(await prisma.encounter.count()).toBe(0);
});

it('400, якщо заявка належить іншому турніру', async () => {
  await request(app.getHttpServer())
    .post('/encounters')
    .send({
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 3,
      participant_application_ids: [appA.id, appOtherTournament.id],
    })
    .expect(400);

  expect(await prisma.encounter.count()).toBe(0);
});

it('400, якщо турнір уже завершено, і 404, якщо турнір видалено', async () => {
  await prisma.tournament.update({
    where: { id: major.id },
    data: { status: 'finished' },
  });

  await request(app.getHttpServer())
    .post('/encounters')
    .send({
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 3,
      participant_application_ids: [appA.id, appB.id],
    })
    .expect(400);

  await prisma.tournament.update({
    where: { id: major.id },
    data: { status: 'deleted' },
  });

  await request(app.getHttpServer())
    .post('/encounters')
    .send({
      tournament_id: major.id,
      stage: 'Final',
      max_matches: 3,
      participant_application_ids: [appA.id, appB.id],
    })
    .expect(404);
});