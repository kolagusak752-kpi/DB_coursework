import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, encounter_status } from '../../generated/prisma/client';

@Injectable()
export class EncountersRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.prisma.$transaction(fn, options);
  }

  findTournamentById(id: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).tournament.findUnique({
      where: { id },
    });
  }

  findEncounterById(id: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).encounter.findUnique({
      where: { id },
    });
  }

  findTournamentApplicationsByIds(
    ids: string[],
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.findMany({
      where: { id: { in: ids } },
    });
  }

  createEncounter(
    data: {
      tournament_id: string;
      stage: string;
      max_matches: number;
      next_encounter_id?: string;
    },
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter.create({
      data: {
        tournament_id: data.tournament_id,
        stage: data.stage,
        max_matches: data.max_matches,
        next_encounter_id: data.next_encounter_id ?? null,
      },
    });
  }

  createEncounterParticipants(
    encounterId: string,
    applicationIds: string[],
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter_participant.createMany({
      data: applicationIds.map((applicationId) => ({
        encounter_id: encounterId,
        tournament_application_id: applicationId,
      })),
    });
  }

  findEncounterWithDetails(id: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).encounter.findUnique({
      where: { id },
      include: {
        encounter_participant: {
          include: {
            tournament_application: {
              include: {
                team: true,
              },
            },
          },
        },
        match: {
          orderBy: { map_order: 'asc' },
          include: {
            player_statistic: true,
          },
        },
      },
    });
  }

  async lockEncounterForUpdate(id: string, tx: Prisma.TransactionClient) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "encounter" WHERE id = ${id}::uuid FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  createMatch(
    data: {
      encounter_id: string;
      match_game_id: string;
      map_order: number;
      winner_tournament_application_id: string;
    },
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).match.create({
      data,
    });
  }

  createPlayerStatistics(
    matchId: string,
    stats: Array<{
      user_id: string;
      kills: number;
      deaths: number;
      assists: number;
    }>,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).player_statistic.createMany({
      data: stats.map((stat) => ({
        match_id: matchId,
        user_id: stat.user_id,
        kills: stat.kills,
        deaths: stat.deaths,
        assists: stat.assists,
      })),
    });
  }

  updateEncounterStatus(
    id: string,
    status: encounter_status,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter.update({
      where: { id },
      data: { status },
    });
  }

  markParticipantAsWinner(
    encounterId: string,
    applicationId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter_participant.update({
      where: {
        encounter_id_tournament_application_id: {
          encounter_id: encounterId,
          tournament_application_id: applicationId,
        },
      },
      data: { is_winner: true },
    });
  }

  deleteEncounter(id: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).encounter.delete({
      where: { id },
    });
  }

  runInRepeatableReadTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  findEncountersPaginated(
    params: {
      where: Prisma.encounterWhereInput;
      orderBy: Prisma.encounterOrderByWithRelationInput;
      skip: number;
      take: number;
    },
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter.findMany({
      where: params.where,
      orderBy: params.orderBy,
      skip: params.skip,
      take: params.take,
      include: {
        encounter_participant: true,
        match: true,
      },
    });
  }

  countEncounters(
    where: Prisma.encounterWhereInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).encounter.count({
      where,
    });
  }

  getTournamentPlayerLeaderboard(tournamentId: string, minMatches = 1) {
    return this.prisma.$queryRaw<
      Array<{
        rank: number;
        user_id: string;
        nickname: string;
        tournament_name: string;
        matches_played: number;
        total_kills: number;
        total_deaths: number;
        total_assists: number;
        kda: number;
      }>
    >`
      WITH player_stats AS (
        SELECT
          u.id AS user_id,
          u.nickname AS nickname,
          t.name AS tournament_name,
          COUNT(ps.match_id)::int AS matches_played,
          COALESCE(SUM(ps.kills), 0)::int AS total_kills,
          COALESCE(SUM(ps.deaths), 0)::int AS total_deaths,
          COALESCE(SUM(ps.assists), 0)::int AS total_assists,
          ROUND(
            (COALESCE(SUM(ps.kills), 0) + COALESCE(SUM(ps.assists), 0))::numeric
            / GREATEST(COALESCE(SUM(ps.deaths), 0), 1),
            2
          )::float AS kda
        FROM "player_statistic" ps
        JOIN "user" u ON u.id = ps.user_id
        JOIN "match" m ON m.id = ps.match_id
        JOIN "encounter" e ON e.id = m.encounter_id
        JOIN "tournament" t ON t.id = e.tournament_id
        WHERE t.id = ${tournamentId}::uuid
        GROUP BY u.id, u.nickname, t.name
        HAVING COUNT(ps.match_id) >= ${minMatches}
      )
      SELECT
        DENSE_RANK() OVER (ORDER BY kda DESC, total_kills DESC)::int AS rank,
        user_id,
        nickname,
        tournament_name,
        matches_played,
        total_kills,
        total_deaths,
        total_assists,
        kda
      FROM player_stats
      ORDER BY rank ASC, nickname ASC
    `;
  }
}
