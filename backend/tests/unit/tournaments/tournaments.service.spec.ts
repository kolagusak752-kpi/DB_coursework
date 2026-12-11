import { ConflictException } from '@nestjs/common';
import { TournamentsRepository } from '../../../src/tournaments/tournaments.repository';
import { TournamentsService } from '../../../src/tournaments/tournaments.service';
import { UsersRepository } from '../../../src/users/users.repository';

const tx = { tx: true };

let repo: Record<string, jest.Mock>;
let service: TournamentsService;

beforeEach(() => {
  repo = {
    runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    findApplicationById: jest.fn(),
    findTournamentForUpdate: jest.fn(),
    countApprovedApplications: jest.fn(),
    updateTournament: jest.fn(),
    updateApplication: jest.fn(),
  };
  service = new TournamentsService(
    repo as unknown as TournamentsRepository,
    {} as UsersRepository,
  );
});

it('approveApplication: повторне схвалення відхиляється ще до блокування турніру', async () => {
  repo.findApplicationById.mockResolvedValue({ id: 'a1', status: 'accepted' });

  await expect(service.approveApplication('a1')).rejects.toThrow(
    ConflictException,
  );

  expect(repo.findTournamentForUpdate).not.toHaveBeenCalled();
});

it('approveApplication: закриває реєстрацію, коли займається останнє місце', async () => {
  repo.findApplicationById.mockResolvedValue({
    id: 'a1',
    status: 'pending',
    tournament_id: 't1',
  });
  repo.findTournamentForUpdate.mockResolvedValue({
    id: 't1',
    status: 'registration',
    max_teams: 4,
  });
  repo.countApprovedApplications.mockResolvedValue(3);

  await service.approveApplication('a1');

  expect(repo.updateTournament).toHaveBeenCalledWith(
    't1',
    { status: 'registration_ended' },
    tx,
  );
});
