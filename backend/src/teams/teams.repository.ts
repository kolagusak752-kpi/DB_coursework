import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../../generated/prisma/client';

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
}
