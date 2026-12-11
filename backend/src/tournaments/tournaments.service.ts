import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TournamentsRepository } from './tournaments.repository';
import { CreateTournamentApplicationDto, GetTournamentApplicationsQueryDto } from './dto/application.dto';
import { GetTournamentsQueryDto } from './dto/tournament.dto';
import { tournament_status, user_status } from '../../generated/prisma/client';
import { UsersRepository } from 'src/users/users.repository';

@Injectable()
export class TournamentsService {
  constructor(private readonly tournamentsRepository: TournamentsRepository, private readonly usersRepository: UsersRepository) {}

  async createApplication(dto: CreateTournamentApplicationDto) {
    const tournament = await this.tournamentsRepository.findTournamentById(
      dto.tournament_id,
    );

    if (!tournament || tournament.status === tournament_status.deleted) {
      throw new NotFoundException('Турнір не знайдено');
    }

    if (tournament.status !== tournament_status.registration) {
      throw new ConflictException('Реєстрацію на цей турнір закрито');
    }

    if (
      dto.member_ids.length < tournament.min_team_players ||
      dto.member_ids.length > tournament.max_team_players
    ) {
      throw new BadRequestException(
        `Кількість гравців у заявці має бути від ${tournament.min_team_players} до ${tournament.max_team_players}`,
      );
    }

    const existingApplication =
      await this.tournamentsRepository.findApplication(
        dto.tournament_id,
        dto.team_id,
      );

    if (existingApplication) {
      throw new ConflictException('Ця команда вже подала заявку на турнір');
    }

    for(let i = 0; i < dto.member_ids.length; i++) {
      const member = await this.usersRepository.findUserById(dto.member_ids[i])
      if(!member || member.status !== user_status.active) {
        throw new ConflictException('У заявку не можна додавати видалених або заблокованих корстувачів');
      }
    }

    return this.tournamentsRepository.runInTransaction(async (tx) => {
      const application = await this.tournamentsRepository.createApplication(
        {
          tournament_id: dto.tournament_id,
          team_id: dto.team_id,
        },
        tx,
      );

      await this.tournamentsRepository.createApplicationMembers(
        dto.member_ids.map((user_id) => ({
          tournament_application_id: application.id,
          user_id,
        })),
        tx,
      );

      return this.tournamentsRepository.findApplicationWithDetails(
        application.id,
        tx,
      );
    });
  }

  async approveApplication(applicationId: string) {
    return this.tournamentsRepository.runInTransaction(async (tx) => {
      const application =
        await this.tournamentsRepository.findApplicationById(
          applicationId,
          tx,
        );
      if (!application) {
        throw new NotFoundException('Заявку на цей турнір не знайдено');
      }

      if (application.status === 'accepted') {
        throw new ConflictException('Цю заявку вже схвалено');
      }

      const tournament = await this.tournamentsRepository.findTournamentForUpdate(
          application.tournament_id,
          tx,
        );

      if (!tournament || tournament.status === tournament_status.deleted) {
        throw new NotFoundException('Турнір не знайдено');
      }

      if (tournament.status !== tournament_status.registration) {
        throw new ConflictException('Реєстрацію на цей турнір вже закрито');
      }

      const approvedCount =
        await this.tournamentsRepository.countApprovedApplications(
          application.tournament_id,
          tx,
        );

      if (approvedCount >= tournament.max_teams) {
        throw new ConflictException('Досягнуто максимальну кількість команд');
      }

      if (approvedCount + 1 >= tournament.max_teams) {
        await this.tournamentsRepository.updateTournament(
          application.tournament_id,
          { status: "registration_ended" },
          tx,
        );
      }

      return this.tournamentsRepository.updateApplication(
        applicationId,
        { status: 'accepted' },
        tx,
      );
    });
  }

  async deleteTournament(tournamentId: string) {
    const tournament =
      await this.tournamentsRepository.findTournamentById(tournamentId);

    if (!tournament) {
      throw new NotFoundException('Турнір не знайдено');
    }

    if (tournament.status === tournament_status.ongoing) {
      throw new ConflictException(
        'Неможливо видалити турнір, який вже триває',
      );
    }

    await this.tournamentsRepository.updateTournament(tournamentId, {
      status: tournament_status.deleted,
    });
    return { message: 'Турнір успішно видалено' };
}

async withdrawApplication(applicationId: string) {
    return this.tournamentsRepository.runInTransaction(async (tx) => {
      const application =
        await this.tournamentsRepository.findApplicationById(
          applicationId,
          tx,
        );

      if (!application) {
        throw new NotFoundException('Заявку не знайдено');
      }

      const tournament =
        await this.tournamentsRepository.findTournamentForUpdate(
          application.tournament_id,
          tx,
        );

      if (!tournament || tournament.status === tournament_status.deleted) {
        throw new NotFoundException('Турнір не знайдено');
      }

      if (
        tournament.status === tournament_status.ongoing ||
        tournament.status === tournament_status.finished
      ) {
        throw new ConflictException(
          'Неможливо відкликати заявку, якщо турнір вже триває або завершився',
        );
      }

      await this.tournamentsRepository.deleteApplicationMembers(
        applicationId,
        tx,
      );
      await this.tournamentsRepository.deleteApplication(applicationId, tx);

      if (
        application.status === 'accepted' &&
        tournament.status === tournament_status.registration_ended
      ) {
        await this.tournamentsRepository.updateTournament(
          application.tournament_id,
          { status: tournament_status.registration },
          tx,
        );
      }

      return { message: 'Заявку успішно видалено' };
    });
  }

  async getTournaments(query: GetTournamentsQueryDto) {
    const skip = (query.page - 1) * query.limit;

    const { items, total } =
      await this.tournamentsRepository.findManyTournaments({
        game_id: query.game_id,
        status: query.status,
        skip,
        take: query.limit,
      });

    return {
      items, total, page: query.page
    };
  }

  async getTournamentById(tournamentId: string) {
    const tournament =
      await this.tournamentsRepository.findTournamentDetailsById(tournamentId);

    if (!tournament) {
      throw new NotFoundException('Турнір не знайдено');
    }

    return tournament;
  }

  async getTournamentApplications(
    tournamentId: string,
    query: GetTournamentApplicationsQueryDto,
  ) {
    const tournament =
      await this.tournamentsRepository.findTournamentById(tournamentId);

    if (!tournament) {
      throw new NotFoundException('Турнір не знайдено');
    }

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await this.tournamentsRepository.findTournamentApplications({
      tournament_id: tournamentId,
      status: query.status,
      skip,
      take: query.limit,
    });
    return {
      items, total, page: query.page
    }
  }

  async getAnalytics() {
    return this.tournamentsRepository.getTournamentsAnalytics();
  }
}