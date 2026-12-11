import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AddTeamMemberDto,
  CreateTeamDto,
  FindTeamsQueryDto,
  PaginationQueryDto,
  UpdateTeamDto,
} from './dto/team.dto';
import { TeamsRepository } from './teams.repository';
import { UsersRepository } from '../users/users.repository';
import {
  team_role,
  team_status,
  tournament_participant_status,
  tournament_status,
  user_status,
} from '../../generated/prisma/client';

const PAGE_SIZE = 10;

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

  async addMember(teamId: string, dto: AddTeamMemberDto) {
    return this.teamsRepository.runInTransaction(async (tx) => {
      const team = await this.teamsRepository.findTeamForUpdate(teamId, tx);
      if (!team || team.deleted_at) {
        throw new NotFoundException('Команду не знайдено');
      }

      if (team.status !== team_status.active) {
        throw new ConflictException('Команда неактивна');
      }

      const user = await this.usersRepository.findUserById(dto.user_id, tx);
      if (!user || user.status !== user_status.active) {
        throw new NotFoundException('Користувача не знайдено');
      }

      const existingMember = await this.teamsRepository.findActiveMember(
        teamId,
        dto.user_id,
        tx,
      );
      if (existingMember) {
        throw new ConflictException('Користувач вже є у складі команди');
      }

      const activeMembers = await this.teamsRepository.countActiveMembers(
        teamId,
        tx,
      );
      if (
        team.max_team_players !== null &&
        activeMembers >= team.max_team_players
      ) {
        throw new ConflictException(
          `Склад команди заповнено (максимум ${team.max_team_players} гравців)`,
        );
      }

      const teamMember = await this.teamsRepository.createTeamMember(
        { team_id: teamId, user_id: dto.user_id },
        tx,
      );

      await this.teamsRepository.createTeamMemberRole(
        { team_member_id: teamMember.id, role: team_role.player },
        tx,
      );

      return this.teamsRepository.findTeamWithDetailsById(teamId, tx);
    });
  }

  async updateTeam(teamId: string, dto: UpdateTeamDto) {
    const { updated_at, ...data } = dto;

    if (
      data.name === undefined &&
      data.avatar_url === undefined &&
      data.max_team_players === undefined
    ) {
      throw new BadRequestException('Немає полів для оновлення');
    }

    return this.teamsRepository.runInTransaction(async (tx) => {
      const team = await this.teamsRepository.findActiveTeamById(teamId, tx);
      if (!team) {
        throw new NotFoundException('Команду не знайдено');
      }

      if (data.max_team_players !== undefined) {
        const activeMembers = await this.teamsRepository.countActiveMembers(
          teamId,
          tx,
        );
        if (activeMembers > data.max_team_players) {
          throw new BadRequestException(
            `У команді вже ${activeMembers} гравців, ліміт не може бути меншим`,
          );
        }
      }

      const { count } = await this.teamsRepository.updateTeamIfUnchanged(
        teamId,
        new Date(updated_at),
        data,
        tx,
      );

      if (count === 0) {
        throw new ConflictException(
          `Команду вже змінив інший користувач (останні зміни: ${team.updated_at.toISOString()}). Оновіть дані та спробуйте ще раз`,
        );
      }

      return this.teamsRepository.findTeamWithDetailsById(teamId, tx);
    });
  }

  async disbandTeam(teamId: string) {
    return this.teamsRepository.runInTransaction(async (tx) => {
      const team = await this.teamsRepository.findTeamForUpdate(teamId, tx);
      if (!team || team.deleted_at) {
        throw new NotFoundException('Команду не знайдено');
      }

      const tournaments = await this.teamsRepository.lockTeamTournaments(
        teamId,
        tx,
      );
      const openApplications = await this.teamsRepository.findOpenApplications(
        teamId,
        tx,
      );

      const playsOngoingTournament = openApplications.some(
        (application) =>
          application.status === tournament_participant_status.accepted &&
          application.tournament.status === tournament_status.ongoing,
      );
      if (playsOngoingTournament) {
        throw new ConflictException(
          'Неможливо розформувати команду, яка грає в турнірі, що триває',
        );
      }
      const applicationsToWithdraw = openApplications.filter((application) => {
        for (const tournament of tournaments) {
          if (application.tournament_id === tournament.id) {
            return true;
          }
        }
        return false;
      });

      await this.teamsRepository.softDeleteTeam(teamId, tx);

      const { count: membersLeft } =
        await this.teamsRepository.markActiveMembersLeft(teamId, tx);

      await this.teamsRepository.markApplicationsDeleted(
        applicationsToWithdraw.map((application) => application.id),
        tx,
      );

      const tournamentsToReopen: string[] = [];

        for(let i = 0; i < applicationsToWithdraw.length; i++) {
          if(applicationsToWithdraw[i].status === tournament_participant_status.accepted && applicationsToWithdraw[i].tournament.status === tournament_status.registration_ended) {
            tournamentsToReopen.push(applicationsToWithdraw[i].tournament_id);
          }
        }

      if (tournamentsToReopen.length > 0) {
        await this.teamsRepository.reopenTournamentsRegistration(
          tournamentsToReopen,
          tx,
        );
      }

      return {
        message: 'Команду розформовано',
        members_left: membersLeft,
        applications_withdrawn: applicationsToWithdraw.length,
      };
    });
  }

  async removeMember(teamId: string, userId: string) {
    return this.teamsRepository.runInTransaction(async (tx) => {
      const team = await this.teamsRepository.findTeamForUpdate(teamId, tx);
      if (!team || team.deleted_at) {
        throw new NotFoundException('Команду не знайдено');
      }

      const member = await this.teamsRepository.findActiveMember(
        teamId,
        userId,
        tx,
      );
      if (!member) {
        throw new NotFoundException('Гравця немає у складі команди');
      }

      const isCaptain = member.team_member_role.some(
        ({ role }) => role === team_role.captain,
      );
      if (isCaptain) {
        throw new ConflictException(
          'Не можна виключити капітана команди. Спершу передайте роль капітана або розформуйте команду',
        );
      }

      await this.teamsRepository.deleteTeamMember(member.id, tx);

      return { message: 'Гравця виключено з команди' };
    });
  }

  async findTeams(query: FindTeamsQueryDto) {
    const [items, total] = await this.teamsRepository.findTeams({
      search: query.search,
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });

    return { items, total, page: query.page };
  }

  async findTeamMembers(teamId: string, query: PaginationQueryDto) {
    const team = await this.teamsRepository.findActiveTeamById(teamId);
    if (!team) {
      throw new NotFoundException('Команду не знайдено');
    }

    const [items, total] = await this.teamsRepository.findTeamMembers({
      teamId,
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });

    return { items, total, page: query.page };
  }

  getActivityAnalytics(minApplications: number) {
    return this.teamsRepository.getTeamActivityAnalytics(minApplications);
  }
}
