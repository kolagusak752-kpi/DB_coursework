import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateTeamDto } from './dto/team.dto';
import { TeamsRepository } from './teams.repository';
import { UsersRepository } from '../users/users.repository';
import { team_role, user_status } from '../../generated/prisma/client';

@Injectable()
export class TeamsService {
  constructor(
    private readonly teamsRepository: TeamsRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  async createTeam(dto: CreateTeamDto) {
    const { captain_id, ...teamData } = dto;

    return this.teamsRepository.runInTransaction(async (tx) => {
      
      const captain = await this.usersRepository.findUserById(captain_id, tx);
      if (!captain || captain.status !== user_status.active) {
        throw new NotFoundException('Користувача не знайдено');
      }

      const team = await this.teamsRepository.createTeam(teamData, tx);

      const teamMember = await this.teamsRepository.createTeamMember(
        { team_id: team.id, user_id: captain_id },
        tx,
      );

      await this.teamsRepository.createTeamMemberRole(
        { team_member_id: teamMember.id, role: team_role.captain },
        tx,
      );

      return this.teamsRepository.findTeamWithDetailsById(team.id, tx);
    });
  }
}
