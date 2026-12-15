import { ConflictException } from '@nestjs/common';
import {
  encounter_status,
  tournament_participant_status,
  tournament_status,
} from '../../../generated/prisma/client';
import { EncountersRepository } from '../../../src/encounters/encounters.repository';
import { EncountersService } from '../../../src/encounters/encounters.service';

const tx = { tx: true };

let repo: Record<string, jest.Mock>;
let service: EncountersService;

beforeEach(() => {
  repo = {
    runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    findTournamentById: jest.fn(),
    findEncounterById: jest.fn(),
    findTournamentApplicationsByIds: jest.fn(),
    createEncounter: jest.fn(),
    createEncounterParticipants: jest.fn(),
    findEncounterWithDetails: jest.fn(),
    lockEncounterForUpdate: jest.fn(),
    createMatch: jest.fn(),
    createPlayerStatistics: jest.fn(),
    updateEncounterStatus: jest.fn(),
    markParticipantAsWinner: jest.fn(),
    deleteEncounter: jest.fn(),
  };
  service = new EncountersService(repo as unknown as EncountersRepository);
});

it('createEncounter: відхиляє створення, якщо заявка не прийнята', async () => {
  repo.findTournamentById.mockResolvedValue({
    id: 't1',
    status: tournament_status.ongoing,
  });
  repo.findTournamentApplicationsByIds.mockResolvedValue([
    {
      id: 'a1',
      tournament_id: 't1',
      status: tournament_participant_status.accepted,
    },
    {
      id: 'a2',
      tournament_id: 't1',
      status: tournament_participant_status.pending,
    },
  ]);

  await expect(
    service.createEncounter({
      tournament_id: 't1',
      stage: 'Final',
      max_matches: 3,
      participant_application_ids: ['a1', 'a2'],
    }),
  ).rejects.toThrow(ConflictException);

  expect(repo.createEncounter).not.toHaveBeenCalled();
});

it('recordMatchResult: завершує Bo3 і позначає переможця при 2-й перемозі', async () => {
  repo.lockEncounterForUpdate.mockResolvedValue({ id: 'e1' });
  repo.findEncounterWithDetails.mockResolvedValue({
    id: 'e1',
    status: encounter_status.ongoing,
    max_matches: 3,
    encounter_participant: [
      { tournament_application_id: 'a1' },
      { tournament_application_id: 'a2' },
    ],
    match: [{ map_order: 1, winner_tournament_application_id: 'a1' }],
  });
  repo.createMatch.mockResolvedValue({ id: 'm2' });

  await service.recordMatchResult('e1', {
    match_game_id: 'g2',
    map_order: 2,
    winner_tournament_application_id: 'a1',
  });

  expect(repo.updateEncounterStatus).toHaveBeenCalledWith(
    'e1',
    encounter_status.finished,
    tx,
  );
  expect(repo.markParticipantAsWinner).toHaveBeenCalledWith('e1', 'a1', tx);
});

it('deleteEncounter: забороняє видалення завершеної зустрічі', async () => {
  repo.lockEncounterForUpdate.mockResolvedValue({ id: 'e1' });
  repo.findEncounterWithDetails.mockResolvedValue({
    id: 'e1',
    status: encounter_status.finished,
  });

  await expect(service.deleteEncounter('e1')).rejects.toThrow(
    ConflictException,
  );

  expect(repo.deleteEncounter).not.toHaveBeenCalled();
});
