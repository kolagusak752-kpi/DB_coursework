import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, tournament_status } from '../../generated/prisma/client';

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

}