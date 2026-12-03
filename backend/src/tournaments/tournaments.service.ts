import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TournamentsRepository } from './tournaments.repository';
import { CreateTournamentApplicationDto } from './dto/application.dto';

@Injectable()
export class TournamentsService {
  constructor(private readonly tournamentsRepository: TournamentsRepository) {}

  async createApplication(dto: CreateTournamentApplicationDto) {
    const tournament = await this.tournamentsRepository.findTournamentById(
      dto.tournament_id,
    );

    if (!tournament) {
      throw new NotFoundException('Турнір не знайдено');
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

    return await this.tournamentsRepository.createApplicationWithMembers(
      dto.tournament_id,
      dto.team_id,
      dto.member_ids,
    );
  }
}