import { BadRequestException, ConflictException } from '@nestjs/common';
import { TeamsRepository } from '../../../src/teams/teams.repository';
import { TeamsService } from '../../../src/teams/teams.service';
import { UsersRepository } from '../../../src/users/users.repository';

const tx = { tx: true };

let repo: Record<string, jest.Mock>;
let service: TeamsService;

beforeEach(() => {
  repo = {
    runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    findTeamForUpdate: jest.fn().mockResolvedValue({
      id: 'team-1',
      status: 'active',
      max_team_players: 5,
      deleted_at: null,
    }),
    findActiveMember: jest.fn(),
    deleteTeamMember: jest.fn(),
    lockTeamTournaments: jest.fn(),
    findOpenApplications: jest.fn(),
    softDeleteTeam: jest.fn(),
    markActiveMembersLeft: jest.fn().mockResolvedValue({ count: 1 }),
    markApplicationsDeleted: jest.fn(),
    reopenTournamentsRegistration: jest.fn(),
  };
  service = new TeamsService(
    repo as unknown as TeamsRepository,
    {} as UsersRepository,
  );
});

it('updateTeam: 400 без полів для оновлення, ще до звернення до БД', async () => {
  await expect(
    service.updateTeam('team-1', { updated_at: new Date().toISOString() }),
  ).rejects.toThrow(BadRequestException);

  expect(repo.runInTransaction).not.toHaveBeenCalled();
});

it('removeMember: не видаляє капітана', async () => {
  repo.findActiveMember.mockResolvedValue({
    id: 'member-1',
    team_member_role: [{ role: 'captain' }],
  });

  await expect(service.removeMember('team-1', 'user-1')).rejects.toThrow(
    ConflictException,
  );

  expect(repo.deleteTeamMember).not.toHaveBeenCalled();
});

it('disbandTeam: відкриває реєстрацію лише там, де звільнилось місце прийнятої заявки', async () => {
  const applications = [
    {
      id: 'a1',
      status: 'accepted',
      tournament_id: 't1',
      tournament: { id: 't1', status: 'registration_ended' },
    },
    {
      id: 'a2',
      status: 'pending',
      tournament_id: 't2',
      tournament: { id: 't2', status: 'registration_ended' },
    },
    {
      id: 'a3',
      status: 'accepted',
      tournament_id: 't3',
      tournament: { id: 't3', status: 'registration' },
    },
  ];
  repo.lockTeamTournaments.mockResolvedValue(
    applications.map((a) => a.tournament),
  );
  repo.findOpenApplications.mockResolvedValue(applications);

  await service.disbandTeam('team-1');

  expect(repo.markApplicationsDeleted).toHaveBeenCalledWith(
    ['a1', 'a2', 'a3'],
    tx,
  );
  expect(repo.reopenTournamentsRegistration).toHaveBeenCalledWith(['t1'], tx);
});
