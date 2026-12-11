import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, tournament_status, tournament_participant_status } from '../../generated/prisma/client';

@Injectable()
export class TournamentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  async findTournamentById(id: string, tx?: Prisma.TransactionClient) {
    return this.getClient(tx).tournament.findUnique({
      where: { 
        id,
        status: { not: tournament_status.deleted },
      },
    });
  }

  async findTournamentForUpdate(
    tournamentId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const rows = await this.getClient(tx).$queryRaw<
      Array<{
        id: string;
        status: tournament_status;
        max_teams: number;
      }>
    >`
      SELECT id, status, max_teams
      FROM "tournament"
      WHERE id = ${tournamentId}::uuid
      FOR UPDATE
    `;

    return rows[0] ?? null;
  }

  async findApplication(
    tournament_id: string,
    team_id: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.findFirst({
      where: {
        tournament_id,
        team_id,
      },
    });
  }

  async findApplicationById(
    applicationId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.findUnique({
      where: { id: applicationId },
      include: {
        tournament: true
      }
    });
  }

  async countApprovedApplications(
    tournamentId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.count({
      where: {
        tournament_id: tournamentId,
        status: 'accepted',
      },
    });
  }

  async createApplication(
    data: { tournament_id: string; team_id: string },
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.create({
      data,
    });
  }

  async createApplicationMembers(
    data: Array<Prisma.tournament_application_memberUncheckedCreateInput>,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application_member.createMany({
      data,
    });
  }

  async findApplicationWithDetails(
    applicationId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.findUniqueOrThrow({
      where: { id: applicationId },
      include: {
        tournament: true,
        team: true,
        tournament_application_member: {
          include: {
            user: {
              select: {
                id: true,
                nickname: true,
                avatar_url: true,
              },
            },
          },
        },
      },
    });
  }

  async updateTournament(
    tournamentId: string,
    data: Prisma.tournamentUpdateInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament.update({
      where: { id: tournamentId },
      data,
    });
  }

  async updateApplication(
    applicationId: string,
    data: Prisma.tournament_applicationUpdateInput,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.update({
      where: { id: applicationId },
      data,
      include: {
        tournament: true,
        team: true,
        tournament_application_member: {
          include: {
            user: {
              select: {
                id: true,
                nickname: true,
                avatar_url: true,
              },
            },
          },
        },
      },
    });
  }
  async deleteApplicationMembers(
    applicationId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application_member.deleteMany({
      where: { tournament_application_id: applicationId },
    });
  }

  async deleteApplication(
    applicationId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.getClient(tx).tournament_application.delete({
      where: { id: applicationId },
    });
  }

async findManyTournaments(params: {
    game_id?: string;
    status?: tournament_status;
    skip: number;
    take: number;
  }) {
    const where: Prisma.tournamentWhereInput = {
      status: { not: tournament_status.deleted },
    };

    if (params.game_id) {
      where.game_id = params.game_id;
    }

    if (params.status && params.status !== tournament_status.deleted) {
      where.status = params.status;
    }

    const [items, total] = await this.prisma.$transaction(
      [
        this.prisma.tournament.findMany({
          where,
          skip: params.skip,
          take: params.take,
          orderBy: { start_at: 'desc' },
          include: {
            game: true,
            _count: {
              select: {
                tournament_application: {
                  where: { status: 'accepted' },
                },
              },
            },
          },
        }),
        this.prisma.tournament.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { items, total };
  }
  async findTournamentApplications(params: {
    tournament_id: string;
    status?: tournament_participant_status;
    skip: number;
    take: number;
  }) {
    const where: Prisma.tournament_applicationWhereInput = {
      tournament_id: params.tournament_id,
    };

    if (params.status) {
      where.status = params.status;
    }

    return this.prisma.$transaction(
      [
        this.prisma.tournament_application.findMany({
          where,
          skip: params.skip,
          take: params.take,
          orderBy: { created_at: 'desc' },
          include: {
            team: true,
            tournament_application_member: {
              include: {
                user: {
                  select: {
                    id: true,
                    nickname: true,
                    avatar_url: true,
                  },
                },
              },
            },
          },
        }),
        this.prisma.tournament_application.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async findTournamentDetailsById(id: string) {
    return this.prisma.tournament.findFirst({
      where: {
        id,
        status: { not: tournament_status.deleted },
      },
      include: {
        game: true,
        tournament_application: {
          include: {
            team: true,
            tournament_application_member: {
              include: {
                user: {
                  select: {
                    id: true,
                    nickname: true,
                    avatar_url: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async getTournamentsAnalytics() {
    return this.prisma.$queryRaw<
      Array<{
        tournament_id: string;
        title: string;
        game_name: string;
        accepted_teams: number;
        total_players: number;
        avg_roster: number;
        min_roster: number;
        max_roster: number;
        rank_in_game: number;
      }>
    >`
      WITH app_stats AS (
        SELECT
          ta.id,
          ta.tournament_id,
          COUNT(tam.user_id)::int AS players
        FROM "tournament_application" ta
        LEFT JOIN "tournament_application_member" tam
          ON tam.tournament_application_id = ta.id
        WHERE ta.status = 'accepted'
        GROUP BY ta.id, ta.tournament_id
      )
      SELECT
        t.id AS tournament_id,
        t.name AS title,
        g.game_name AS game_name,
        COUNT(a.id)::int AS accepted_teams,
        SUM(a.players)::int AS total_players,
        ROUND(AVG(a.players), 1)::float AS avg_roster,
        MIN(a.players)::int AS min_roster,
        MAX(a.players)::int AS max_roster,
        DENSE_RANK() OVER (
          PARTITION BY g.id
          ORDER BY COUNT(a.id) DESC
        )::int AS rank_in_game
      FROM "tournament" t
      JOIN "game" g ON g.id = t.game_id
      JOIN app_stats a ON a.tournament_id = t.id
      WHERE t.status != 'deleted'
      GROUP BY t.id, t.name, g.id, g.game_name
      HAVING COUNT(a.id) >= 1
      ORDER BY g.game_name ASC, rank_in_game ASC
    `;
  }

}