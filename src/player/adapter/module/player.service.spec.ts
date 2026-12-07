import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PlayerService } from './player.service';
import { IPlayerService } from '../../app/module';
import { IPlayerRepository, ITeamPlayerRepository, Player, TeamPlayer } from '../../domain';
import { ITeamRepository } from '../../../team/domain';
import { DataSource } from 'typeorm';
import { LicenceService } from '../../../competition/licence.service';
import { PlayerEntity } from '../../framework/database/schema/player.entity';
import { IFileStorage } from '../../../shared/domain/file-storage.interface';

// ---------------------------------------------------------------------------
// Helpers : builders de faux objets métier
// ---------------------------------------------------------------------------

const makePlayer = (overrides: Partial<Player> = {}): Player =>
  ({
    id: 'player-uuid-1',
    name: 'Kofi Mensah',
    age: 22,
    phone: '+22891234567',
    avatar: null,
    inscriptions: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  } as Player);

const makeTeamPlayer = (overrides: Partial<TeamPlayer> = {}): TeamPlayer =>
  ({
    id: 'tp-uuid-1',
    player: makePlayer(),
    team: {
      id: 'team-uuid-1',
      name: 'FC Lomé',
      tournoi: { id: 'tournoi-uuid-1', name: 'Tournoi A' },
    } as any,
    numeroMaillot: 10,
    poste: 'ATTAQUANT',
    buts: 0,
    passes: 0,
    statut: 'ACTIF',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  } as TeamPlayer);

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

const mockPlayerRepo = () => ({
  players: {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    findAndCount: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
});

const mockTeamPlayerRepo = () => ({
  inscriptions: {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
});

const mockTeamRepo = () => ({
  teams: {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
  },
});

const mockDataSource = () => ({
  transaction: jest.fn(),
  query: jest.fn(),
});

// ---------------------------------------------------------------------------
// Suite de tests
// ---------------------------------------------------------------------------

describe('PlayerService', () => {
  let service: PlayerService;
  let playerRepo: ReturnType<typeof mockPlayerRepo>;
  let teamPlayerRepo: ReturnType<typeof mockTeamPlayerRepo>;
  let teamRepo: ReturnType<typeof mockTeamRepo>;
  let dataSource: ReturnType<typeof mockDataSource>;
  let cloudinary: jest.Mocked<IFileStorage>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: IPlayerService, useClass: PlayerService },
        {
          provide: 'IFileStorage',
          useValue: {
            upload: jest
              .fn()
              .mockResolvedValue(
                'https://res.cloudinary.com/test/players/player.png',
              ),
          },
        },
        { provide: IPlayerRepository, useFactory: mockPlayerRepo },
        { provide: ITeamPlayerRepository, useFactory: mockTeamPlayerRepo },
        { provide: ITeamRepository, useFactory: mockTeamRepo },
        { provide: DataSource, useFactory: mockDataSource },
        {
          provide: LicenceService,
          useValue: { next: jest.fn().mockResolvedValue('PP-1000009') },
        },
      ],
    }).compile();

    service = module.get<PlayerService>(IPlayerService as any);
    playerRepo = module.get(IPlayerRepository);
    teamPlayerRepo = module.get(ITeamPlayerRepository);
    teamRepo = module.get(ITeamRepository);
    dataSource = module.get(DataSource);
    cloudinary = module.get('IFileStorage');
  });

  describe('fetchTournamentStats', () => {
    it('aggregates goals and assists per player across tournament teams', async () => {
      const player = makePlayer({
        id: 'player-1',
        firstName: 'Kofi',
        lastName: 'Mensah',
        licenceNo: 'PP-1000009',
      });
      dataSource.query.mockResolvedValue([
        {
          registration_id: 'roster-1',
          jersey_number: 10,
          roster_joined_at: new Date('2026-01-01'),
          buts: 2,
          passes: 1,
          player_id: player.id,
          player_name: player.name,
          player_licence_no: player.licenceNo,
          first_name: player.firstName,
          last_name: player.lastName,
          team_id: 'team-1',
          team_name: 'FC Lomé',
        },
        {
          registration_id: 'roster-2',
          jersey_number: 11,
          roster_joined_at: new Date('2026-01-02'),
          buts: 3,
          passes: 2,
          player_id: player.id,
          player_name: player.name,
          player_licence_no: player.licenceNo,
          first_name: player.firstName,
          last_name: player.lastName,
          team_id: 'team-2',
          team_name: 'Étoile FC',
        },
        {
          registration_id: 'roster-3',
          buts: 1,
          passes: 4,
          player_id: 'player-2',
          player_name: 'Ama Doe',
          team_id: 'team-1',
          team_name: 'FC Lomé',
        },
      ]);

      await expect(service.fetchTournamentStats('tournament-1')).resolves.toEqual([
        {
          player: {
            id: 'player-1',
            name: 'Kofi Mensah',
            firstName: 'Kofi',
            lastName: 'Mensah',
            licenceNo: 'PP-1000009',
            photoUrl: undefined,
          },
          totalButs: 5,
          totalPasses: 3,
          teams: [
            { id: 'team-1', name: 'FC Lomé' },
            { id: 'team-2', name: 'Étoile FC' },
          ],
        },
        {
          player: {
            id: 'player-2',
            name: 'Ama Doe',
            firstName: undefined,
            lastName: undefined,
            licenceNo: undefined,
            photoUrl: undefined,
          },
          totalButs: 1,
          totalPasses: 4,
          teams: [{ id: 'team-1', name: 'FC Lomé' }],
        },
      ]);
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('FROM tournament_rosters tr'),
        ['tournament-1'],
      );
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================================
  // fetchOne
  // =========================================================================
  describe('fetchOne', () => {
    it('devrait retourner le joueur s\'il existe', async () => {
      const player = makePlayer();
      playerRepo.players.findOne.mockResolvedValue(player);

      const result = await service.fetchOne(player.id);
      expect(result).toEqual(player);
      expect(playerRepo.players.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: player.id } }),
      );
    });

    it('devrait lever NotFoundException si le joueur n\'existe pas', async () => {
      playerRepo.players.findOne.mockResolvedValue(null);
      await expect(service.fetchOne('inexistant')).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // add — scénarios multi-tournoi
  // =========================================================================
  describe('add', () => {
    const fakeEquipe = {
      id: 'team-uuid-1',
      name: 'FC Lomé',
      tournoi: { id: 'tournoi-uuid-1' },
    };

    const inputData = {
      name: 'Kofi Mensah',
      phone: '+22891234567',
      team: 'team-uuid-1',
      age: 22,
    };

    beforeEach(() => {
      teamRepo.teams.findOne.mockResolvedValue(fakeEquipe);
    });

    describe('organization tournament roster CRUD', () => {
      it('creates a platform player with organization attribution and tournament roster', async () => {
        const equipe = { id: 'team-uuid-1', name: 'FC Lomé' };
        teamRepo.teams.findOne.mockResolvedValue(equipe);
        playerRepo.players.findOne.mockResolvedValue(null);

        const createdPlayer = makePlayer({ id: 'new-player-uuid' });
        const file = {
          originalname: 'player.png',
          buffer: Buffer.from('image'),
        } as Express.Multer.File;
        const manager = {
          query: jest
            .fn()
            .mockResolvedValueOnce([{ id: 'tournament-team-1' }])
            .mockResolvedValue([]),
          save: jest
            .fn()
            .mockResolvedValueOnce(createdPlayer)
            .mockResolvedValueOnce(makeTeamPlayer()),
          findOne: jest.fn().mockResolvedValue(createdPlayer),
        };
        dataSource.transaction.mockImplementation(async (callback: any) =>
          callback(manager),
        );

        await service.add(
          {
            name: 'Kofi Mensah',
            team: 'team-uuid-1',
            numeroMaillot: 10,
          } as any,
          file,
          {
            tournamentId: 'tournament-1',
            organizationId: 'organization-1',
          },
        );

        expect(manager.save).toHaveBeenCalledWith(
          PlayerEntity,
          expect.objectContaining({
            createdByOrganizationId: 'organization-1',
            avatar: 'https://res.cloudinary.com/test/players/player.png',
            photoUrl: 'https://res.cloudinary.com/test/players/player.png',
          }),
        );
        expect(cloudinary.upload).toHaveBeenCalledWith(file, 'players');
        expect(manager.query).toHaveBeenCalledWith(
          expect.stringContaining('INSERT INTO tournament_rosters'),
          ['tournament-team-1', 'tournament-1', 'new-player-uuid', 10],
        );
      });

      it('updates profile and roster data only for an active tournament registration', async () => {
        const player = makePlayer({ id: 'player-1' });
        const inscription = makeTeamPlayer({ id: 'team-player-1', player });
        const manager = {
          query: jest.fn().mockResolvedValueOnce([
            {
              roster_id: 'roster-1',
              tournament_team_id: 'tournament-team-1',
              team_player_id: 'team-player-1',
              created_by_organization_id: 'organization-1',
            },
          ]),
          findOne: jest
            .fn()
            .mockResolvedValueOnce(player)
            .mockResolvedValueOnce(inscription),
          save: jest.fn(async (_entity, value) => value),
        };
        dataSource.transaction.mockImplementation(async (callback: any) =>
          callback(manager),
        );
        const file = {
          originalname: 'new-player.png',
          buffer: Buffer.from('new-image'),
        } as Express.Multer.File;

        const result = await service.editForTournament(
          'tournament-1',
          'team-1',
          'player-1',
          { name: 'Nouveau nom', poste: 'Gardien' },
          file,
          'organization-1',
        );

        expect(player.name).toBe('Nouveau nom');
        expect(player.avatar).toBe(
          'https://res.cloudinary.com/test/players/player.png',
        );
        expect(player.photoUrl).toBe(player.avatar);
        expect(inscription.poste).toBe('Gardien');
        expect(result.player.name).toBe('Nouveau nom');
        expect(cloudinary.upload).toHaveBeenCalledWith(file, 'players');
        expect(manager.query).toHaveBeenCalledWith(
          expect.stringContaining('tr.player_id = $3'),
          ['tournament-1', 'team-1', 'player-1'],
        );
      });

      it('retires a player from the tournament without deleting the player identity', async () => {
        const manager = {
          query: jest
            .fn()
            .mockResolvedValueOnce([
              { roster_id: 'roster-1', team_player_id: 'team-player-1' },
            ])
            .mockResolvedValue([]),
        };
        dataSource.transaction.mockImplementation(async (callback: any) =>
          callback(manager),
        );

        await expect(
          service.removeFromTournament('tournament-1', 'team-1', 'player-1'),
        ).resolves.toBe(true);

        expect(manager.query).toHaveBeenNthCalledWith(
          2,
          expect.stringContaining('UPDATE tournament_rosters SET left_at'),
          ['roster-1'],
        );
        expect(manager.query).toHaveBeenNthCalledWith(
          3,
          expect.stringContaining('UPDATE team_players tp SET left_at'),
          ['team-player-1', 'team-1', 'player-1'],
        );
        expect(playerRepo.players.remove).not.toHaveBeenCalled();
      });
    });

    it('devrait créer un nouveau joueur ET une inscription si le joueur n\'existe pas', async () => {
      playerRepo.players.findOne.mockResolvedValue(null);

      const createdPlayer = makePlayer({ id: 'new-player-uuid' });
      const createdPlayerWithInscriptions = {
        ...createdPlayer,
        inscriptions: [makeTeamPlayer()],
      };

      dataSource.transaction.mockImplementation(async (cb: any) =>
        cb({
          save: jest
            .fn()
            .mockResolvedValueOnce(createdPlayer)    // PlayerEntity save
            .mockResolvedValueOnce(makeTeamPlayer()), // TeamPlayerEntity save
          query: jest.fn().mockResolvedValue([]),
          findOne: jest.fn().mockResolvedValue(createdPlayerWithInscriptions),
        }),
      );

      const result = await service.add(inputData as any);

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(result).toHaveProperty('id');
      expect(result.inscriptions).toBeDefined();
      expect(result.inscriptions.length).toBeGreaterThan(0);
    });

    it('devrait réutiliser un joueur existant (même nom + téléphone) et créer une inscription', async () => {
      const existingPlayer = makePlayer();
      playerRepo.players.findOne.mockResolvedValue(existingPlayer);
      teamPlayerRepo.inscriptions.findOne.mockResolvedValue(null); // pas encore inscrit

      const playerWithInscription = {
        ...existingPlayer,
        inscriptions: [makeTeamPlayer({ team: fakeEquipe as any })],
      };

      dataSource.transaction.mockImplementation(async (cb: any) =>
        cb({
          save: jest.fn().mockResolvedValue(makeTeamPlayer()),
          query: jest.fn().mockResolvedValue([]),
          findOne: jest.fn().mockResolvedValue(playerWithInscription),
        }),
      );

      const result = await service.add(inputData as any);
      expect(result.id).toEqual(existingPlayer.id);
    });

    it('devrait lever ConflictException si le joueur est DÉJÀ inscrit dans cette équipe', async () => {
      const existingPlayer = makePlayer();
      playerRepo.players.findOne.mockResolvedValue(existingPlayer);
      // déjà inscrit dans la même équipe
      teamPlayerRepo.inscriptions.findOne.mockResolvedValue(makeTeamPlayer());

      await expect(service.add(inputData as any)).rejects.toThrow(ConflictException);
    });

    it('devrait lever NotFoundException si l\'équipe n\'existe pas', async () => {
      teamRepo.teams.findOne.mockResolvedValue(null);
      await expect(service.add(inputData as any)).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // Scénario multi-tournoi clé : même joueur dans 2 tournois différents
  // =========================================================================
  describe('Scénario multi-tournoi', () => {
    it('un même joueur peut être inscrit dans 2 tournois différents (2 TeamPlayer distincts)', async () => {
      const player = makePlayer();

      const inscriptionTournoiA = makeTeamPlayer({
        id: 'tp-tournoi-A',
        team: { id: 'team-A', tournoi: { id: 'tournoi-A' } } as any,
        buts: 3,
      });

      const inscriptionTournoiB = makeTeamPlayer({
        id: 'tp-tournoi-B',
        team: { id: 'team-B', tournoi: { id: 'tournoi-B' } } as any,
        buts: 1,
      });

      playerRepo.players.findOne.mockResolvedValue({
        ...player,
        inscriptions: [inscriptionTournoiA, inscriptionTournoiB],
      });

      const result = await service.fetchOne(player.id);
      expect(result.inscriptions).toHaveLength(2);

      // Les buts sont indépendants par tournoi
      const butsA = result.inscriptions.find((i) => i.id === 'tp-tournoi-A')?.buts;
      const butsB = result.inscriptions.find((i) => i.id === 'tp-tournoi-B')?.buts;
      expect(butsA).toBe(3);
      expect(butsB).toBe(1);
    });

    it('les buts incrémentés dans le Tournoi A n\'affectent PAS TeamPlayer.buts du Tournoi B', () => {
      // Test unitaire pur : vérifier l'isolation des stats
      const inscriptionA = makeTeamPlayer({ id: 'tp-A', buts: 0 });
      const inscriptionB = makeTeamPlayer({ id: 'tp-B', buts: 0 });

      // Simule l'incrémentation que MatchService fait sur inscription (pas sur Player)
      inscriptionA.buts += 1;

      expect(inscriptionA.buts).toBe(1);
      expect(inscriptionB.buts).toBe(0); // Tournoi B non affecté
    });

    it('un joueur NE PEUT PAS être inscrit 2 fois dans la MÊME équipe', async () => {
      const player = makePlayer();
      const equipe = { id: 'team-uuid-1', name: 'FC Lomé', tournoi: { id: 'tournoi-A' } };

      teamRepo.teams.findOne.mockResolvedValue(equipe);
      playerRepo.players.findOne.mockResolvedValue(player);
      // Inscription existante dans la même équipe
      teamPlayerRepo.inscriptions.findOne.mockResolvedValue(makeTeamPlayer());

      await expect(
        service.add({ name: player.name, phone: player.phone, team: equipe.id } as any),
      ).rejects.toThrow(ConflictException);
    });
  });

  // =========================================================================
  // remove / removeInscription
  // =========================================================================
  describe('remove', () => {
    it('devrait lever ConflictException si le joueur a encore des inscriptions actives', async () => {
      const player = makePlayer({ inscriptions: [makeTeamPlayer()] });
      playerRepo.players.findOne.mockResolvedValue(player);

      await expect(service.remove(player.id)).rejects.toThrow(ConflictException);
    });

    it('devrait retourner false si le joueur n\'existe pas', async () => {
      playerRepo.players.findOne.mockResolvedValue(null);
      const result = await service.remove('inexistant');
      expect(result).toBe(false);
    });
  });

  describe('removeInscription', () => {
    it('devrait supprimer une inscription sans supprimer le joueur', async () => {
      const inscription = makeTeamPlayer();
      teamPlayerRepo.inscriptions.findOne.mockResolvedValue(inscription);
      teamPlayerRepo.inscriptions.remove.mockResolvedValue(inscription);

      const result = await service.removeInscription(inscription.id);
      expect(result).toBe(true);
      // Le joueur n'est PAS supprimé
      expect(playerRepo.players.remove).not.toHaveBeenCalled();
    });

    it('devrait retourner false si l\'inscription est introuvable', async () => {
      teamPlayerRepo.inscriptions.findOne.mockResolvedValue(null);
      const result = await service.removeInscription('inexistant');
      expect(result).toBe(false);
    });
  });

  // =========================================================================
  // fetchByTournoi
  // =========================================================================
  describe('fetchByTournoi', () => {
    it('devrait retourner les inscriptions d\'un tournoi donné', async () => {
      dataSource.query.mockResolvedValue([
        {
          registration_id: 'roster-1',
          jersey_number: 10,
          roster_joined_at: new Date('2026-01-01'),
          player_id: 'player-1',
          player_name: 'Kofi Mensah',
          team_id: 'team-1',
          team_name: 'FC Lomé',
        },
      ]);

      const result = await service.fetchByTournoi('tournoi-uuid-1');
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'roster-1',
        numeroMaillot: 10,
        joinedAt: new Date('2026-01-01'),
        player: { id: 'player-1', name: 'Kofi Mensah' },
        team: { id: 'team-1', name: 'FC Lomé' },
      });
      const [query] = dataSource.query.mock.calls[0];
      expect(query).toContain("tt.status = 'approved'");
      expect(query).not.toContain('tr.created_at');
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.any(String),
        ['tournoi-uuid-1'],
      );
    });
  });

  // =========================================================================
  // fetchPlayerHistory
  // =========================================================================
  describe('fetchPlayerHistory', () => {
    it('devrait retourner toutes les inscriptions d\'un joueur tous tournois confondus', async () => {
      const player = makePlayer();
      playerRepo.players.findOneBy.mockResolvedValue(player);

      const inscriptions = [
        makeTeamPlayer({ id: 'tp-hist-1', team: { id: 'team-A', tournoi: { id: 'tournoi-A' } } as any }),
        makeTeamPlayer({ id: 'tp-hist-2', team: { id: 'team-B', tournoi: { id: 'tournoi-B' } } as any }),
      ];
      teamPlayerRepo.inscriptions.find.mockResolvedValue(inscriptions);

      const result = await service.fetchPlayerHistory(player.id);
      expect(result).toHaveLength(2);
      // Les tournois doivent être différents
      const tournoiIds = result.map((i) => (i.team as any).tournoi.id);
      expect(new Set(tournoiIds).size).toBe(2);
    });

    it('devrait lever NotFoundException si le joueur n\'existe pas', async () => {
      playerRepo.players.findOneBy.mockResolvedValue(null);
      await expect(service.fetchPlayerHistory('inexistant')).rejects.toThrow(NotFoundException);
    });
  });
});
