import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  encounter_status,
  tournament_participant_status,
  tournament_status,
} from '../../generated/prisma/client';
import {
  GetEncountersQuery,
  CreateEncounterDto,
  RecordMatchResultDto,
} from './dto/encounter.dto';
import { EncountersRepository } from './encounters.repository';

@Injectable()
export class EncountersService {
  constructor(private readonly encountersRepository: EncountersRepository) {}

  async createEncounter(dto: CreateEncounterDto) {
    return this.encountersRepository.runInTransaction(async (tx) => {
      const tournament = await this.encountersRepository.findTournamentById(
        dto.tournament_id,
        tx,
      );

      if (!tournament || tournament.status === tournament_status.deleted) {
        throw new NotFoundException('Турнір не знайдено');
      }

      if (tournament.status === tournament_status.finished) {
        throw new BadRequestException(
          'Не можна створити зустріч для завершеного турніру',
        );
      }

      if (dto.next_encounter_id) {
        const nextEncounter = await this.encountersRepository.findEncounterById(
          dto.next_encounter_id,
          tx,
        );

        if (!nextEncounter) {
          throw new NotFoundException('Наступна зустріч не знайдена');
        }

        if (nextEncounter.tournament_id !== dto.tournament_id) {
          throw new BadRequestException(
            'Наступна зустріч має належати цьому турніру',
          );
        }
      }

      const applications =
        await this.encountersRepository.findTournamentApplicationsByIds(
          dto.participant_application_ids,
          tx,
        );

      if (applications.length !== dto.participant_application_ids.length) {
        throw new NotFoundException(
          'Одна або більше заявка на турнір не знайдена',
        );
      }

      for (const app of applications) {
        if (app.tournament_id !== dto.tournament_id) {
          throw new BadRequestException(
            'Усі заявки учасників мають належати цьому турніру',
          );
        }

        if (app.status !== tournament_participant_status.accepted) {
          throw new ConflictException(
            'Усі заявки учасників мають бути прийняті',
          );
        }
      }

      const encounter = await this.encountersRepository.createEncounter(
        {
          tournament_id: dto.tournament_id,
          stage: dto.stage,
          max_matches: dto.max_matches,
          next_encounter_id: dto.next_encounter_id,
        },
        tx,
      );

      await this.encountersRepository.createEncounterParticipants(
        encounter.id,
        dto.participant_application_ids,
        tx,
      );

      return this.encountersRepository.findEncounterWithDetails(
        encounter.id,
        tx,
      );
    });
  }

  async recordMatchResult(encounterId: string, dto: RecordMatchResultDto) {
    return this.encountersRepository.runInTransaction(async (tx) => {
      const locked = await this.encountersRepository.lockEncounterForUpdate(
        encounterId,
        tx,
      );

      if (!locked) {
        throw new NotFoundException('Зустріч не знайдена');
      }

      const encounter =
        await this.encountersRepository.findEncounterWithDetails(
          encounterId,
          tx,
        );

      if (!encounter) {
        throw new NotFoundException('Зустріч не знайдена');
      }

      if (encounter.status === encounter_status.finished) {
        throw new ConflictException('Зустріч уже завершилась');
      }

      if (dto.map_order > encounter.max_matches) {
        throw new BadRequestException(
          'Номер карти не може перевищувати максимальну кількість матчів у зустрічі',
        );
      }

      if (encounter.match.length >= encounter.max_matches) {
        throw new ConflictException(
          'Максимальну кількість матчів для цієї зустрічі вже записано',
        );
      }

      const mapAlreadyExists = encounter.match.some(
        (m) => m.map_order === dto.map_order,
      );
      if (mapAlreadyExists) {
        throw new ConflictException(
          `Матч із номером карти ${dto.map_order} уже існує`,
        );
      }

      const isParticipant = encounter.encounter_participant.some(
        (p) =>
          p.tournament_application_id === dto.winner_tournament_application_id,
      );
      if (!isParticipant) {
        throw new BadRequestException(
          'Переможець має бути учасником цієї зустрічі',
        );
      }

      const match = await this.encountersRepository.createMatch(
        {
          encounter_id: encounterId,
          match_game_id: dto.match_game_id,
          map_order: dto.map_order,
          winner_tournament_application_id:
            dto.winner_tournament_application_id,
        },
        tx,
      );

      if (dto.player_stats && dto.player_stats.length > 0) {
        await this.encountersRepository.createPlayerStatistics(
          match.id,
          dto.player_stats,
          tx,
        );
      }

      const previousWins = encounter.match.filter(
        (m) =>
          m.winner_tournament_application_id ===
          dto.winner_tournament_application_id,
      ).length;
      const totalWins = previousWins + 1;
      const winsNeeded = Math.floor(encounter.max_matches / 2) + 1;
      const totalMatchesPlayed = encounter.match.length + 1;

      if (
        totalWins >= winsNeeded ||
        totalMatchesPlayed >= encounter.max_matches
      ) {
        await this.encountersRepository.updateEncounterStatus(
          encounterId,
          encounter_status.finished,
          tx,
        );

        if (totalWins >= winsNeeded) {
          await this.encountersRepository.markParticipantAsWinner(
            encounterId,
            dto.winner_tournament_application_id,
            tx,
          );
        }
      } else if (encounter.status === encounter_status.scheduled) {
        await this.encountersRepository.updateEncounterStatus(
          encounterId,
          encounter_status.ongoing,
          tx,
        );
      }

      return this.encountersRepository.findEncounterWithDetails(
        encounterId,
        tx,
      );
    });
  }

  async deleteEncounter(encounterId: string) {
    return this.encountersRepository.runInTransaction(async (tx) => {
      const locked = await this.encountersRepository.lockEncounterForUpdate(
        encounterId,
        tx,
      );

      if (!locked) {
        throw new NotFoundException('Зустріч не знайдено');
      }

      const encounter =
        await this.encountersRepository.findEncounterWithDetails(
          encounterId,
          tx,
        );

      if (!encounter) {
        throw new NotFoundException('Зустріч не знайдено');
      }

      if (encounter.status === encounter_status.finished) {
        throw new ConflictException('Неможливо видалити завершену зустріч');
      }

      await this.encountersRepository.deleteEncounter(encounterId, tx);

      return {
        deleted: true,
        id: encounterId,
      };
    });
  }

  async getEncounters(query: GetEncountersQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.encounterWhereInput = {};
    if (query.tournament_id) {
      where.tournament_id = query.tournament_id;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.stage) {
      where.stage = query.stage;
    }

    const allowedSortFields = ['stage', 'max_matches', 'status', 'id'] as const;
    const sortBy = allowedSortFields.includes(
      query.sortBy as (typeof allowedSortFields)[number],
    )
      ? (query.sortBy as (typeof allowedSortFields)[number])
      : 'stage';
    const sortOrder: Prisma.SortOrder =
      query.sortOrder === 'desc' ? 'desc' : 'asc';

    const orderBy: Prisma.encounterOrderByWithRelationInput = {
      [sortBy]: sortOrder,
    };

    return this.encountersRepository.runInRepeatableReadTransaction(
      async (tx) => {
        const items = await this.encountersRepository.findEncountersPaginated(
          { where, orderBy, skip, take: limit },
          tx,
        );
        const total = await this.encountersRepository.countEncounters(
          where,
          tx,
        );

        return {
          data: items,
          meta: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
          },
        };
      },
    );
  }

  async getEncounterById(encounterId: string) {
    const encounter =
      await this.encountersRepository.findEncounterWithDetails(encounterId);

    if (!encounter) {
      throw new NotFoundException('Зустріч не знайдено');
    }

    return encounter;
  }

  async getTournamentLeaderboard(tournamentId: string, minMatches?: number) {
    const parsedMinMatches = Math.max(1, Number(minMatches) || 1);
    return this.encountersRepository.getTournamentPlayerLeaderboard(
        tournamentId,
        parsedMinMatches,
    );
  }
}
