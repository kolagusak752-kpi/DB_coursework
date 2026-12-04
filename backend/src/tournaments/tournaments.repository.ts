import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TournamentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findTournamentById(id: string) {
    return this.prisma.tournament.findUnique({
      where: { id },
    });
  }

  async findApplication(tournament_id: string, team_id: string) {
    return this.prisma.tournament_application.findFirst({
      where: {
        tournament_id,
        team_id,
      },
    });
  }

  async createApplicationWithMembers(
    tournament_id: string,
    team_id: string,
    member_ids: string[],
  ) {
    return await this.prisma.$transaction(async (tx) => {
      const application = await tx.tournament_application.create({
        data: {
          tournament_id,
          team_id,
        },
      });

      await tx.tournament_application_member.createMany({
        data: member_ids.map((user_id) => ({
          tournament_application_id: application.id,
          user_id,
        })),
      });

      return await tx.tournament_application.findUniqueOrThrow({
        where: { id: application.id },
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
    });
  }
}