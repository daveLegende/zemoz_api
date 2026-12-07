import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { Express } from 'express';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { PlatformRole } from '../../../account/domain/account.enum';
import { AssignOwnerDto } from '../dto/assign-owner.dto';
import { CreateOrganizationDto } from '../dto/create-organization.dto';
import { CreateOrganizationTournoiDto } from '../dto/create-organization-tournoi.dto';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import {
  TournoiMemberEntity,
  TournoiRole,
} from '../../../tournoi/framework/database/schema/tournoi_member.entity';
import { OrganizationEntity } from '../../framework/database/schema/organization.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../framework/database/schema/organization_member.entity';
import { OrganizationController } from './organization.controller';
import { ITeamService } from '../../../team/app/module';
import { IArbitreService } from '../../../arbitre/app/module';
import { IPlayerService } from '../../../player/app/module';
import { CreateTournamentPlayerDTO } from '../../../player/adapter/dto';
import { IPouleService } from '../../../poule/app/module';
import { IMatchService } from '../../../match/app/module';
import { IBetService } from '../../../bet/app/module';
import { CategoryName } from '../../../bet/domain';

interface HarnessOptions {
  organization?: OrganizationEntity | null;
  duplicateOrganization?: OrganizationEntity | null;
  currentOwner?: OrganizationMemberEntity | null;
  membership?: OrganizationMemberEntity | null;
  account?: AccountEntity | null;
  duplicateAccounts?: Array<{ id: string }>;
  ownerOrganizationIds?: Array<{ organizationId: string }>;
  tournoi?: TournoiEntity | null;
  tournamentTeam?: boolean;
  members?: OrganizationMemberEntity[];
}

function createHarness(options: HarnessOptions = {}) {
  const savedOrganizations: Partial<OrganizationEntity>[] = [];
  const savedAccounts: Partial<AccountEntity>[] = [];
  const savedMembers: Partial<OrganizationMemberEntity>[] = [];
  const savedTournois: Partial<TournoiEntity>[] = [];
  const savedTournoiMembers: Partial<TournoiMemberEntity>[] = [];
  const organization =
    options.organization ??
    ({
      id: 'organization-1',
      name: 'Club de test',
      slug: 'club-de-test',
    } as OrganizationEntity);

  const organizationRepo = {
    find: jest.fn().mockResolvedValue([organization]),
    findOne: jest.fn(async (query: { withDeleted?: boolean }) =>
      query.withDeleted
        ? (options.duplicateOrganization ?? null)
        : options.organization === null
          ? null
          : organization,
    ),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => {
      const saved = { ...value, id: 'organization-1' };
      savedOrganizations.push(saved);
      return saved;
    }),
  };
  const accountRepo = {
    findOne: jest.fn().mockResolvedValue(options.account ?? null),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => {
      const saved = { ...value, id: 'account-new' };
      savedAccounts.push(saved);
      return saved;
    }),
  };
  const ownerQuery = {
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue(options.ownerOrganizationIds ?? []),
  };
  const memberRepo = {
    createQueryBuilder: jest.fn(() => ownerQuery),
    findOne: jest.fn(async (query: { where: { role?: OrganizationRole } }) =>
      query.where.role === OrganizationRole.OWNER
        ? (options.currentOwner ?? null)
        : (options.membership ?? null),
    ),
    find: jest.fn().mockResolvedValue(
      options.members ?? (options.membership ? [options.membership] : []),
    ),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => {
      const saved = { ...value, id: value.id ?? 'member-1' };
      savedMembers.push(saved);
      return saved;
    }),
  };
  const tournoiRepo = {
    findOne: jest.fn().mockResolvedValue(
      options.tournoi === undefined
        ? ({ id: 'tournoi-1' } as TournoiEntity)
        : options.tournoi,
    ),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => {
      const saved = { ...value, id: 'tournoi-1' };
      savedTournois.push(saved);
      return saved;
    }),
  };
  const tournoiMemberRepo = {
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => {
      savedTournoiMembers.push(value);
      return value;
    }),
  };
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === OrganizationEntity) return organizationRepo;
      if (entity === AccountEntity) return accountRepo;
      if (entity === TournoiEntity) return tournoiRepo;
      if (entity === TournoiMemberEntity) return tournoiMemberRepo;
      return memberRepo;
    },
    query: jest.fn().mockResolvedValue(options.duplicateAccounts ?? []),
  };
  const dataSource = {
    transaction: jest.fn((callback) => callback(manager)),
    query: jest.fn().mockResolvedValue(
      options.tournamentTeam === false ? [] : [{ id: 'tournament-team-1' }],
    ),
    getRepository: jest.fn((entity: unknown) => {
      if (entity === OrganizationEntity) return organizationRepo;
      if (entity === AccountEntity) return accountRepo;
      if (entity === TournoiEntity) return tournoiRepo;
      return memberRepo;
    }),
  } as unknown as DataSource;
  const cloudinaryService = {
    upload: jest
      .fn()
      .mockResolvedValue('https://res.cloudinary.com/test/logo.png'),
  };
  const teamService = {
    add: jest.fn(async (data, _file, tournoiId) => ({
      ...data,
      id: 'team-1',
      tournoi: { id: tournoiId },
    })),
    fetchAll: jest.fn().mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    }),
    fetchOne: jest.fn().mockResolvedValue({
      id: 'team-1',
      name: 'Équipe test',
    }),
    edit: jest.fn().mockResolvedValue({
      id: 'team-1',
      name: 'Équipe modifiée',
    }),
    remove: jest.fn().mockResolvedValue(true),
  } as unknown as ITeamService;
  const arbitreService = {
    add: jest.fn(async (data, _file, tournoiId) => ({
      ...data,
      id: 'arbitre-1',
      tournoi: { id: tournoiId },
    })),
    fetchAll: jest.fn().mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    }),
    fetchOne: jest.fn().mockResolvedValue({
      id: 'arbitre-1',
      name: 'Arbitre test',
    }),
    edit: jest.fn().mockResolvedValue({
      id: 'arbitre-1',
      name: 'Arbitre modifié',
    }),
    remove: jest.fn().mockResolvedValue(true),
  } as unknown as IArbitreService;
  const playerService = {
    add: jest.fn(async (data) => ({
      ...data,
      id: 'player-1',
    })),
    fetchByTournoi: jest.fn().mockResolvedValue([
      {
        id: 'roster-1',
        player: { id: 'player-1', name: 'Joueur test' },
        team: { id: 'team-1', name: 'Équipe test' },
      },
    ]),
    editForTournament: jest.fn(async (_tournoiId, _teamId, playerId, data) => ({
      id: 'roster-1',
      player: { id: playerId, ...data },
      team: { id: 'team-1', name: 'Équipe test' },
    })),
    removeFromTournament: jest.fn().mockResolvedValue(true),
  } as unknown as IPlayerService;
  const pouleService = {
    fetchAll: jest.fn().mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    }),
    fetchOne: jest.fn().mockResolvedValue({ id: 'poule-1', name: 'Poule A' }),
    add: jest.fn().mockResolvedValue({ id: 'poule-1', name: 'Poule A' }),
    edit: jest.fn().mockResolvedValue({ id: 'poule-1', name: 'Poule B' }),
    remove: jest.fn().mockResolvedValue(true),
  } as unknown as IPouleService;
  const matchService = {
    fetchAll: jest.fn().mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    }),
    fetchOne: jest.fn().mockResolvedValue({ id: 'match-1' }),
    add: jest.fn().mockResolvedValue({ id: 'match-1' }),
    edit: jest.fn().mockResolvedValue({ id: 'match-1' }),
    remove: jest.fn().mockResolvedValue(true),
  } as unknown as IMatchService;
  const betService = {
    add: jest.fn().mockResolvedValue({
      id: 'bet-1',
      category: CategoryName.MATCH_RESULT,
      odds: { V1: 2, X: 3, V2: 4 },
      match: { id: 'match-1' },
    }),
  } as unknown as IBetService;

  return {
    controller: new OrganizationController(
      dataSource,
      cloudinaryService,
      teamService,
      arbitreService,
      playerService,
      pouleService,
      matchService,
      betService,
    ),
    dataSource,
    cloudinaryService,
    teamService,
    arbitreService,
    playerService,
    pouleService,
    matchService,
    betService,
    tournoiRepo,
    organizationRepo,
    accountRepo,
    memberRepo,
    ownerQuery,
    savedOrganizations,
    savedAccounts,
    savedMembers,
    savedTournois,
    savedTournoiMembers,
    manager,
  };
}

function activeUser(overrides: Partial<AccountEntity> = {}): AccountEntity {
  return {
    id: 'account-1',
    firstname: 'Jean',
    lastname: 'Dupont',
    email: 'jean@example.com',
    phone: null,
    platformRole: PlatformRole.USER,
    isActivated: true,
    ...overrides,
  } as AccountEntity;
}

describe('OrganizationController', () => {
  describe('organization membership lifecycle', () => {
    it('lists inactive memberships with their status', async () => {
      const active = {
        id: 'active-member',
        isActive: true,
        role: OrganizationRole.STAFF,
        account: activeUser(),
      } as OrganizationMemberEntity;
      const inactive = {
        id: 'inactive-member',
        isActive: false,
        role: OrganizationRole.MANAGER,
        account: activeUser({ id: 'account-2' }),
      } as OrganizationMemberEntity;
      const harness = createHarness({ members: [active, inactive] });

      const result = await harness.controller.findMembers('organization-1');

      expect(harness.memberRepo.find).toHaveBeenCalledWith({
        where: { organization: { id: 'organization-1' } },
        relations: { account: true },
      });
      expect(result.map((member) => member.isActive)).toEqual([true, false]);
    });

    it('reactivates an existing inactive membership when adding the account again', async () => {
      const membership = {
        id: 'member-existing',
        role: OrganizationRole.STAFF,
        isActive: false,
      } as OrganizationMemberEntity;
      const harness = createHarness({ account: activeUser(), membership });

      const result = await harness.controller.addMember('organization-1', {
        email: 'jean@example.com',
        role: OrganizationRole.MANAGER,
      });

      expect(harness.memberRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'member-existing',
          role: OrganizationRole.MANAGER,
          isActive: true,
        }),
      );
      expect(result).toMatchObject({ id: 'member-existing', isActive: true });
    });

    it('reactivates an inactive member through the dedicated endpoint', async () => {
      const membership = {
        id: 'member-existing',
        role: OrganizationRole.STAFF,
        isActive: false,
        account: activeUser(),
      } as OrganizationMemberEntity;
      const harness = createHarness({ membership });

      const result = await harness.controller.reactivateMember(
        'organization-1',
        'member-existing',
      );

      expect(result).toMatchObject({ id: 'member-existing', isActive: true });
      expect(harness.memberRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: true }),
      );
    });
  });

  describe('createTournamentMatchBet', () => {
    it('crée un marché associé au match du tournoi de l’organisation', async () => {
      const harness = createHarness();
      const body = {
        category: CategoryName.MATCH_RESULT,
        odds: { odds: { V1: 2, X: 3, V2: 4 } },
      };

      const result = await harness.controller.createTournamentMatchBet(
        'organization-1',
        'tournoi-1',
        'match-1',
        body,
      );

      expect(harness.matchService.fetchOne).toHaveBeenCalledWith(
        'match-1',
        'tournoi-1',
      );
      expect(harness.betService.add).toHaveBeenCalledWith({
        ...body,
        matchId: 'match-1',
      });
      expect(result).toMatchObject({
        id: 'bet-1',
        match: { id: 'match-1' },
      });
    });

    it('refuse une catégorie réservée aux marchés de compétition', async () => {
      const harness = createHarness();

      await expect(
        harness.controller.createTournamentMatchBet(
          'organization-1',
          'tournoi-1',
          'match-1',
          {
            category: CategoryName.COMPETITION_WINNER,
            odds: { odds: { 'team-1': 2 } },
          },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(harness.betService.add).not.toHaveBeenCalled();
    });
  });

  describe('DTO validation', () => {
    it.each([
      {},
      {
        accountId: '4bf5122f-3445-4c8b-9a9a-123456789012',
        email: 'owner@example.com',
      },
    ])('requires exactly one owner option', async (body) => {
      const errors = await validate(plainToInstance(AssignOwnerDto, body));

      expect(
        errors.some((error) =>
          error.constraints?.exactlyOneOwnerOption?.includes(
            'exactement une option',
          ),
        ),
      ).toBe(true);
    });

    it('requires an email or phone in newAccount and normalizes its email', async () => {
      const dto = plainToInstance(AssignOwnerDto, {
        newAccount: {
          firstname: 'Nina',
          lastname: 'Test',
        },
      });

      const errors = await validate(dto);

      expect(
        errors.some((error) =>
          error.children?.some((child) =>
            child.constraints?.ownerEmailOrPhoneRequired?.includes(
              'e-mail ou un téléphone',
            ),
          ),
        ),
      ).toBe(true);

      const withEmail = plainToInstance(AssignOwnerDto, {
        newAccount: {
          firstname: 'Nina',
          lastname: 'Test',
          email: ' NINA@EXAMPLE.COM ',
        },
      });
      expect(withEmail.newAccount.email).toBe('nina@example.com');
      expect(await validate(withEmail)).toHaveLength(0);
    });

    it('trims organization names and lowercases slugs', async () => {
      const dto = plainToInstance(CreateOrganizationDto, {
        name: ' Club de test ',
        slug: ' CLUB-DE-TEST ',
      });

      expect(dto.name).toBe('Club de test');
      expect(dto.slug).toBe('club-de-test');
      expect(await validate(dto)).toHaveLength(0);
    });

    it('converts multipart edition and boolean options before validation', async () => {
      const dto = plainToInstance(CreateOrganizationTournoiDto, {
        name: 'Coupe de test',
        edition: '3',
        ticketsEnabled: 'false',
        bettingEnabled: 'true',
      });

      expect(dto.edition).toBe(3);
      expect(dto.ticketsEnabled).toBe(false);
      expect(dto.bettingEnabled).toBe(true);
      expect(await validate(dto)).toHaveLength(0);
    });

    it('rejects non-boolean strings in multipart boolean fields', async () => {
      const dto = plainToInstance(CreateOrganizationTournoiDto, {
        name: 'Coupe de test',
        ticketsEnabled: 'enabled',
      });

      const errors = await validate(dto);

      expect(errors.some((error) => error.property === 'ticketsEnabled')).toBe(true);
    });
  });

  describe('findAll', () => {
    it('indique les organisations avec un propriétaire actif', async () => {
      const harness = createHarness({
        ownerOrganizationIds: [{ organizationId: 'organization-1' }],
      });

      const [organization] = await harness.controller.findAll();

      expect(organization).toMatchObject({
        id: 'organization-1',
        hasActiveOwner: true,
      });
      expect(harness.ownerQuery.where).toHaveBeenCalledWith(
        'member.role = :ownerRole',
        { ownerRole: OrganizationRole.OWNER },
      );
      expect(harness.ownerQuery.andWhere).toHaveBeenCalledWith(
        'member.isActive = :isActive',
        { isActive: true },
      );
    });

    it('indique false si aucun propriétaire actif n’existe', async () => {
      const harness = createHarness();

      const [organization] = await harness.controller.findAll();

      expect(organization).toMatchObject({
        id: 'organization-1',
        hasActiveOwner: false,
      });
    });
  });

  describe('create', () => {
    it('crée uniquement l’organisation et normalise le nom et le slug', async () => {
      const harness = createHarness();

      const result = await harness.controller.create({
        name: '  Club de test  ',
        slug: '  CLUB-DE-TEST  ',
      });

      expect(harness.savedOrganizations).toHaveLength(1);
      expect(harness.savedOrganizations[0]).toMatchObject({
        name: 'Club de test',
        slug: 'club-de-test',
      });
      expect(harness.savedAccounts).toHaveLength(0);
      expect(harness.savedMembers).toHaveLength(0);
      expect(result).not.toHaveProperty('credentials');
      expect(harness.cloudinaryService.upload).not.toHaveBeenCalled();
      expect(harness.organizationRepo.findOne).toHaveBeenCalledWith({
        where: [{ name: 'Club de test' }, { slug: 'club-de-test' }],
        withDeleted: true,
      });
    });

    it('upload le logo image sur Cloudinary et enregistre son URL', async () => {
      const harness = createHarness();
      const file = {
        originalname: 'logo.png',
        mimetype: 'image/png',
        buffer: Buffer.from('image'),
      } as Express.Multer.File;

      await harness.controller.create(
        {
          name: 'Club de test',
          slug: 'club-de-test',
        },
        file,
      );

      expect(harness.cloudinaryService.upload).toHaveBeenCalledWith(
        file,
        'organizations',
      );
      expect(harness.savedOrganizations[0].logo).toBe(
        'https://res.cloudinary.com/test/logo.png',
      );
    });

    it.each(['name', 'slug'])(
      'renvoie 409 en cas de doublon sur %s, y compris supprimé',
      async () => {
        const harness = createHarness({
          duplicateOrganization: { id: 'duplicate' } as OrganizationEntity,
        });

        await expect(
          harness.controller.create({
            name: 'Club de test',
            slug: 'club-de-test',
          }),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(harness.savedOrganizations).toHaveLength(0);
      },
    );
  });

  describe('createTournoi', () => {
    it('upload le logo facultatif sur Cloudinary et conserve son URL', async () => {
      const harness = createHarness();
      const file = {
        originalname: 'tournoi.png',
        mimetype: 'image/png',
        buffer: Buffer.from('image'),
      } as Express.Multer.File;

      const tournoi = await harness.controller.createTournoi(
        'organization-1',
        { name: 'Coupe de test' },
        { account: { id: 'owner-1' } },
        file,
      );

      expect(harness.cloudinaryService.upload).toHaveBeenCalledWith(
        file,
        'tournois',
      );
      expect(harness.savedTournois[0]).toMatchObject({
        name: 'Coupe de test',
        logo: 'https://res.cloudinary.com/test/logo.png',
      });
      expect(harness.savedTournoiMembers[0]).toMatchObject({
        role: TournoiRole.ADMIN,
        isActive: true,
      });
      expect(tournoi.logo).toBe('https://res.cloudinary.com/test/logo.png');
    });

    it('permet de créer un tournoi sans logo', async () => {
      const harness = createHarness();

      const tournoi = await harness.controller.createTournoi(
        'organization-1',
        { name: 'Coupe de test' },
        { account: { id: 'owner-1' } },
      );

      expect(harness.cloudinaryService.upload).not.toHaveBeenCalled();
      expect(tournoi.logo).toBeUndefined();
    });
  });

  describe('createTournamentTeam', () => {
    it('crée une équipe dans le tournoi', async () => {
      const harness = createHarness();
      const body = {
        name: 'Équipe de test',
        coach: undefined,
        commune: undefined,
        joueurs: [],
      };

      const team = await harness.controller.createTournamentTeam(
        'organization-1',
        'tournoi-1',
        body,
      );

      expect(harness.tournoiRepo.findOne).toHaveBeenCalledWith({
        where: {
          id: 'tournoi-1',
          organization: { id: 'organization-1' },
        },
      });
      expect(harness.teamService.add).toHaveBeenCalledWith(
        body,
        undefined,
        'tournoi-1',
        'organization-1',
      );
      expect(harness.dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'team.created_by_organization_id = $1',
        ),
        ['organization-1', 'tournoi-1', 'team-1'],
      );
      expect(team).toMatchObject({
        id: 'team-1',
        name: body.name,
      });
    });

    it('refuse la création si le tournoi ne fait pas partie de l’organisation', async () => {
      const harness = createHarness({ tournoi: null });

      await expect(
        harness.controller.createTournamentTeam(
          'organization-1',
          'tournoi-externe',
          {
            name: 'Équipe de test',
            coach: undefined,
            commune: undefined,
            joueurs: [],
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(harness.teamService.add).not.toHaveBeenCalled();
    });
  });

  describe('createTournamentArbitre', () => {
    it('crée un arbitre rattaché au tournoi de l’organisation', async () => {
      const harness = createHarness();
      const body = {
        name: 'Arbitre de test',
        phone: '+33123456789',
        avatar: '',
      };

      const arbitre = await harness.controller.createTournamentArbitre(
        'organization-1',
        'tournoi-1',
        body,
      );

      expect(harness.arbitreService.add).toHaveBeenCalledWith(
        body,
        undefined,
        'tournoi-1',
      );
      expect(arbitre).toMatchObject({
        id: 'arbitre-1',
        name: body.name,
      });
    });

    describe('tournament team players', () => {
      const route = {
        organizationId: 'organization-1',
        tournoiId: 'tournoi-1',
        teamId: 'team-1',
      };

      it('lists only the requested team roster', async () => {
        const harness = createHarness();

        const result = await harness.controller.findTournamentTeamPlayers(
          route.organizationId,
          route.tournoiId,
          route.teamId,
        );

        expect(harness.dataSource.query).toHaveBeenCalledWith(
          expect.stringContaining('t.organization_id = $1'),
          ['organization-1', 'tournoi-1', 'team-1'],
        );
        expect(harness.playerService.fetchByTournoi).toHaveBeenCalledWith(
          'tournoi-1',
        );
        expect(result).toHaveLength(1);
        expect(result[0].player.id).toBe('player-1');
      });

      it('creates a player in the route team and organization tournament', async () => {
        const harness = createHarness();
        const body = { name: 'Joueur test' } as CreateTournamentPlayerDTO;

        const result = await harness.controller.createTournamentTeamPlayer(
          route.organizationId,
          route.tournoiId,
          route.teamId,
          body,
        );

        expect(harness.playerService.add).toHaveBeenCalledWith(
          { name: 'Joueur test', team: 'team-1' },
          undefined,
          {
            tournamentId: 'tournoi-1',
            organizationId: 'organization-1',
          },
        );
        expect(result.id).toBe('player-1');
      });

      it('updates a scoped player and does not allow changing teams', async () => {
        const harness = createHarness();

        await harness.controller.updateTournamentTeamPlayer(
          route.organizationId,
          route.tournoiId,
          route.teamId,
          'player-1',
          { name: 'Nom corrigé' },
        );

        expect(harness.playerService.editForTournament).toHaveBeenCalledWith(
          'tournoi-1',
          'team-1',
          'player-1',
          { name: 'Nom corrigé' },
          undefined,
          'organization-1',
        );
      });

      it('removes a player from the tournament roster', async () => {
        const harness = createHarness();

        await expect(
          harness.controller.removeTournamentTeamPlayer(
            route.organizationId,
            route.tournoiId,
            route.teamId,
            'player-1',
          ),
        ).resolves.toBe(true);
        expect(harness.playerService.removeFromTournament).toHaveBeenCalledWith(
          'tournoi-1',
          'team-1',
          'player-1',
        );
      });

      it('rejects players outside the organization tournament', async () => {
        const harness = createHarness({ tournamentTeam: false });

        await expect(
          harness.controller.removeTournamentTeamPlayer(
            route.organizationId,
            route.tournoiId,
            route.teamId,
            'player-1',
          ),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(harness.playerService.removeFromTournament).not.toHaveBeenCalled();
      });
    });

    it('refuse la création si le tournoi ne fait pas partie de l’organisation', async () => {
      const harness = createHarness({ tournoi: null });

      await expect(
        harness.controller.createTournamentArbitre(
          'organization-1',
          'tournoi-externe',
          {
            name: 'Arbitre de test',
            phone: '+33123456789',
            avatar: '',
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(harness.arbitreService.add).not.toHaveBeenCalled();
    });
  });

  describe('assignOwner', () => {
    it.each([{}, { accountId: 'account-1', email: 'jean@example.com' }])(
      'refuse un nombre d’options différent de un',
      async (body) => {
        const harness = createHarness();

        await expect(
          harness.controller.assignOwner('organization-1', body),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(harness.dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('renvoie 404 si l’organisation n’existe pas', async () => {
      const harness = createHarness({ organization: null });

      await expect(
        harness.controller.assignOwner('missing', { accountId: 'account-1' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('renvoie 409 si un OWNER actif existe déjà', async () => {
      const harness = createHarness({
        currentOwner: {
          id: 'owner-1',
          role: OrganizationRole.OWNER,
          isActive: true,
        } as OrganizationMemberEntity,
      });

      await expect(
        harness.controller.assignOwner('organization-1', {
          accountId: 'account-1',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it.each([
      ['accountId', { accountId: 'account-1' }],
      ['email', { email: ' JEAN@EXAMPLE.COM ' }],
    ])(
      'associe un compte existant via %s',
      async (_label, body: { accountId?: string; email?: string }) => {
        const account = activeUser();
        const harness = createHarness({ account });

        const result = await harness.controller.assignOwner(
          'organization-1',
          body,
        );

        expect(harness.accountRepo.findOne).toHaveBeenCalledWith({
          where: {
            ...(body.accountId
              ? { id: body.accountId }
              : { email: 'jean@example.com' }),
            platformRole: PlatformRole.USER,
            isActivated: true,
          },
        });
        expect(result).toMatchObject({
          organizationId: 'organization-1',
          member: {
            id: 'member-1',
            role: OrganizationRole.OWNER,
            isActive: true,
          },
          account: { id: account.id, email: account.email },
        });
        expect(result).not.toHaveProperty('credentials');
      },
    );

    it('renvoie 404 si le compte recherché n’est pas actif et USER', async () => {
      const harness = createHarness();

      await expect(
        harness.controller.assignOwner('organization-1', {
          accountId: 'account-1',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('promouvoit une adhésion existante sans en créer une autre', async () => {
      const membership = {
        id: 'member-existing',
        role: OrganizationRole.STAFF,
        isActive: false,
      } as OrganizationMemberEntity;
      const harness = createHarness({
        account: activeUser(),
        membership,
      });

      const result = await harness.controller.assignOwner('organization-1', {
        accountId: 'account-1',
      });

      expect(harness.memberRepo.save).toHaveBeenCalledTimes(1);
      expect(harness.savedMembers[0]).toMatchObject({
        id: 'member-existing',
        role: OrganizationRole.OWNER,
        isActive: true,
      });
      expect(result.member.id).toBe('member-existing');
    });

    it('crée un nouveau compte et retourne le mot de passe généré une seule fois', async () => {
      const harness = createHarness();

      const result = await harness.controller.assignOwner('organization-1', {
        newAccount: {
          firstname: 'Nina',
          lastname: 'Test',
          email: 'NINA@EXAMPLE.COM',
        },
      });

      expect(harness.manager.query).toHaveBeenCalledWith(
        expect.stringContaining('LOWER(email) = $1'),
        ['nina@example.com', null],
      );
      expect(harness.savedAccounts[0]).toMatchObject({
        firstname: 'Nina',
        lastname: 'Test',
        email: 'nina@example.com',
        phone: null,
        platformRole: PlatformRole.USER,
        isActivated: true,
        solde: 0,
      });
      expect(harness.savedAccounts[0].password).not.toBe(
        result.credentials.password,
      );
      expect(result.credentials.password).toHaveLength(12);
      expect(result.account.id).toBe('account-new');
    });

    it('ne retourne pas de credentials si le mot de passe a été fourni', async () => {
      const harness = createHarness();

      const result = await harness.controller.assignOwner('organization-1', {
        newAccount: {
          firstname: 'Nina',
          lastname: 'Test',
          phone: '+33123456789',
          password: 'motdepasse-securise',
        },
      });

      expect(harness.savedAccounts[0].password).not.toBe('motdepasse-securise');
      expect(result).not.toHaveProperty('credentials');
    });

    it.each([
      ['e-mail', [{ id: 'duplicate-email' }]],
      ['téléphone', [{ id: 'duplicate-phone' }]],
    ])('renvoie 409 si le %s est déjà utilisé', async (_label, duplicates) => {
      const harness = createHarness({ duplicateAccounts: duplicates });

      await expect(
        harness.controller.assignOwner('organization-1', {
          newAccount: {
            firstname: 'Nina',
            lastname: 'Test',
            email: 'nina@example.com',
            phone: '+33123456789',
          },
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(harness.savedAccounts).toHaveLength(0);
    });
  });
});
