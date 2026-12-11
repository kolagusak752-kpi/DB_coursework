import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  Prisma,
  team_member_status,
  team_status,
  tournament_participant_status,
  tournament_status,
} from '../../generated/prisma/client';

export interface TeamActivityRow {
  team_id: string;
  name: string;
  applications_total: number;
  applications_accepted: number;
  encounters_played: number;
  encounters_won: number;
  win_rate: number | null;
  team_rank: number;
}

@Injectable()
export class TeamsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  createTeam(
    data: Prisma.teamUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).team.create({ data });
  }

  createTeamMember(
    data: Prisma.team_memberUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).team_member.create({ data });
  }

  createTeamMemberRole(
    data: Prisma.team_member_roleUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).team_member_role.create({ data });
  }

  findTeamWithDetailsById(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team.findUniqueOrThrow({
      where: { id: teamId },
      include: {
        team_member: {
          where: { status: team_member_status.active },
          orderBy: { joined_at: 'asc' },
          include: {
            team_member_role: { select: { role: true } },
            user: {
              select: { id: true, nickname: true, avatar_url: true },
            },
          },
        },
      },
    });
  }

  findActiveTeamById(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team.findUnique({
      where: { id: teamId, deleted_at: null },
    });
  }

  async findTeamForUpdate(teamId: string, tx: Prisma.TransactionClient) {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: team_status;
        max_team_players: number | null;
        deleted_at: Date | null;
      }>
    >`
      SELECT id, status, max_team_players, deleted_at
      FROM "team"
      WHERE id = ${teamId}::uuid
      FOR UPDATE
    `;

    return rows[0] ?? null;
  }

  updateTeamIfUnchanged(
    teamId: string,
    updatedAt: Date,
    data: Prisma.teamUpdateManyMutationInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).team.updateMany({
      where: { id: teamId, updated_at: updatedAt, deleted_at: null },
      data: { ...data, updated_at: new Date() },
    });
  }

  countActiveMembers(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team_member.count({
      where: { team_id: teamId, status: team_member_status.active },
    });
  }

  findActiveMember(
    teamId: string,
    userId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).team_member.findFirst({
      where: {
        team_id: teamId,
        user_id: userId,
        status: team_member_status.active,
      },
      include: { team_member_role: { select: { role: true } } },
    });
  }

  deleteTeamMember(teamMemberId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team_member.delete({
      where: { id: teamMemberId },
    });
  }

  softDeleteTeam(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team.update({
      where: { id: teamId },
      data: {
        status: team_status.disbanded,
        deleted_at: new Date(),
      },
    });
  }

  markActiveMembersLeft(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).team_member.updateMany({
      where: { team_id: teamId, status: team_member_status.active },
      data: { status: team_member_status.left, leave_at: new Date() },
    });
  }

  // Турніри, на які команда подавала заявки і які ще не завершені
  async lockTeamTournaments(teamId: string, tx: Prisma.TransactionClient) {
    return tx.$queryRaw<Array<{ id: string; status: tournament_status }>>`
      SELECT t.id, t.status
      FROM "tournament" t
      JOIN "tournament_application" ta ON ta.tournament_id = t.id
      WHERE ta.team_id = ${teamId}::uuid
        AND t.status IN ('registration', 'registration_ended', 'ongoing')
      ORDER BY t.id
      FOR UPDATE OF t
    `;
  }

  findOpenApplications(teamId: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).tournament_application.findMany({
      where: {
        team_id: teamId,
        status: {
          in: [
            tournament_participant_status.pending,
            tournament_participant_status.accepted,
          ],
        },
      },
      include: { tournament: { select: { id: true, status: true } } },
    });
  }

  markApplicationsDeleted(
    applicationIds: string[],
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.updateMany({
      where: { id: { in: applicationIds } },
      data: { status: tournament_participant_status.deleted },
    });
  }

  reopenTournamentsRegistration(
    tournamentIds: string[],
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament.updateMany({
      where: {
        id: { in: tournamentIds },
        status: tournament_status.registration_ended,
      },
      data: { status: tournament_status.registration },
    });
  }

  findTeams(params: { search?: string; skip: number; take: number }) {
    const where: Prisma.teamWhereInput = {
      deleted_at: null,
      ...(params.search && {
        name: { contains: params.search, mode: 'insensitive' },
      }),
    };

    // REPEATABLE READ: один снімок на обидва запити, тому total
    // відповідає тим самим даним, з яких взята сторінка
    return this.prisma.$transaction(
      [
        this.prisma.team.findMany({
          where,
          orderBy: { created_at: 'desc' },
          skip: params.skip,
          take: params.take,
          include: {
            _count: {
              select: {
                team_member: { where: { status: team_member_status.active } },
              },
            },
          },
        }),
        this.prisma.team.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  findTeamMembers(params: { teamId: string; skip: number; take: number }) {
    const where: Prisma.team_memberWhereInput = {
      team_id: params.teamId,
      status: team_member_status.active,
    };

    return this.prisma.$transaction(
      [
        this.prisma.team_member.findMany({
          where,
          orderBy: { joined_at: 'asc' },
          skip: params.skip,
          take: params.take,
          include: {
            team_member_role: { select: { role: true } },
            user: {
              select: {
                id: true,
                nickname: true,
                name: true,
                avatar_url: true,
              },
            },
          },
        }),
        this.prisma.team_member.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  getTeamActivityAnalytics(minApplications: number) {
    return this.prisma.$queryRaw<TeamActivityRow[]>`
      WITH team_stats AS (
        SELECT
          tm.id                                                    AS team_id,
          tm.name,
          COUNT(DISTINCT ta.id)                                    AS applications_total,
          COUNT(DISTINCT ta.id) FILTER (WHERE ta.status = 'accepted') AS applications_accepted,
          COUNT(e.id)                                              AS encounters_played,
          COUNT(e.id) FILTER (WHERE ep.is_winner)                  AS encounters_won
        FROM "team" tm
        JOIN "tournament_application" ta     ON ta.team_id = tm.id
        JOIN "tournament" t                  ON t.id = ta.tournament_id
        LEFT JOIN "encounter_participant" ep ON ep.tournament_application_id = ta.id
        LEFT JOIN "encounter" e              ON e.id = ep.encounter_id AND e.status = 'finished'
        WHERE t.status != 'deleted'
        GROUP BY tm.id, tm.name
        HAVING COUNT(DISTINCT ta.id) >= ${minApplications}
      )
      SELECT
        team_id,
        name,
        applications_total::int    AS applications_total,
        applications_accepted::int AS applications_accepted,
        encounters_played::int     AS encounters_played,
        encounters_won::int        AS encounters_won,
        ROUND(100.0 * encounters_won / NULLIF(encounters_played, 0), 2)::float8 AS win_rate,
        RANK() OVER (ORDER BY encounters_won DESC, applications_accepted DESC)::int AS team_rank
      FROM team_stats
      ORDER BY team_rank, name
    `;
  }
}
