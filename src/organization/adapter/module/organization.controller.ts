import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Inject,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiResponse,
} from '@nestjs/swagger';
import { DataSource, QueryFailedError } from 'typeorm';
import { randomBytes } from 'crypto';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Express } from 'express';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { AdminGuard } from '../../../account/adapter/guard/admin.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { OrganizationGuard } from '../guard/organization.guard';
import {
  OrganizationEntity,
  OrganizationOffer,
} from '../../framework/database/schema/organization.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../framework/database/schema/organization_member.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { TournoiMemberEntity, TournoiRole } from '../../../tournoi/framework/database/schema/tournoi_member.entity';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { PlatformRole } from '../../../account/domain/account.enum';
import { HashFactory } from '../../../account/adapter/guard/hash.factory';
import { BaseConfig } from '../../../_shared/config/base.config';
import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { CreateOrganizationDto } from '../dto/create-organization.dto';
import { AssignOwnerDto } from '../dto/assign-owner.dto';
import { CreateOrganizationTournoiDto } from '../dto/create-organization-tournoi.dto';
import { UpdateOrganizationDto } from '../dto/update-organization.dto';
import { UpdateOrganizationOfferDto } from '../dto/update-organization-offer.dto';
import { ITeamService } from '../../../team/app/module';
import { TeamAccoutDTO } from '../../../team/adapter/dto';
import { TeamFactory } from '../../../team/adapter/team.factory';
import { Team } from '../../../team/domain';
import { IArbitreService } from '../../../arbitre/app/module';
import {
  ArbitreAccountDto,
  UpdateArbitreDTO,
} from '../../../arbitre/adapter/dto';
import { ArbitreFactory } from '../../../arbitre/adapter/arbitre.factory';
import { Arbitre } from '../../../arbitre/domain';
import { IPlayerService } from '../../../player/app/module';
import {
  CreateTournamentPlayerDTO,
  UpdateTournamentPlayerDTO,
} from '../../../player/adapter/dto';
import { PlayerFactory } from '../../../player/adapter/player.factory';
import { TeamPlayerFactory } from '../../../player/adapter/team-player.factory';
import { Player, TeamPlayer } from '../../../player/domain';
import { IPouleService } from '../../../poule/app/module';
import { PouleAccountDto, UpdatePouleDTO } from '../../../poule/adapter/dto';
import { PouleFactory } from '../../../poule/adapter/poule.factory';
import { Poule } from '../../../poule/domain';
import { IMatchService } from '../../../match/app/module';
import {
  MatchAccoutDTO,
  UpdateMatchDTO,
} from '../../../match/adapter/dto';
import { MatchFactory } from '../../../match/adapter/match.factory';
import { Match } from '../../../match/domain';
import { PaginationQueryDTO } from '../../../_shared/adapter/dto/pagination.dto';
import {
  PaginatedResult,
  mapPaginated,
} from '../../../_shared/domain/pagination';
import { UpdateTeamDTO } from '../../../team/adapter/dto';
import { IBetService } from '../../../bet/app/module';
import { BetAccountDto } from '../../../bet/adapter/dto';
import { BetFactory } from '../../../bet/adapter/bet.factory';
import { Bet } from '../../../bet/domain';
import { MARKET_CONFIG } from '../../../bet/domain/bet.mapping';

@ApiTags('Organizations')
@Controller('organizations')
@UseGuards(AccountGuard)
@ApiBearerAuth()
export class OrganizationController {
  constructor(
    private readonly dataSource: DataSource,
    @Inject('IFileStorage')
    private readonly cloudinaryService: IFileStorage,
    private readonly teamService: ITeamService,
    private readonly arbitreService: IArbitreService,
    private readonly playerService: IPlayerService,
    private readonly pouleService: IPouleService,
    private readonly matchService: IMatchService,
    private readonly betService: IBetService,
  ) {}

  @Get()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Lister toutes les organisations' })
  async findAll() {
    const repo = this.dataSource.getRepository(OrganizationEntity);
    const organizations = await repo.find();
    const ownerMemberships = await this.dataSource
      .getRepository(OrganizationMemberEntity)
      .createQueryBuilder('member')
      .innerJoin('member.organization', 'organization')
      .select('organization.id', 'organizationId')
      .where('member.role = :ownerRole', { ownerRole: OrganizationRole.OWNER })
      .andWhere('member.isActive = :isActive', { isActive: true })
      .getRawMany<{ organizationId: string }>();
    const organizationsWithOwners = new Set(
      ownerMemberships.map(({ organizationId }) => organizationId),
    );

    return organizations.map((organization) => ({
      ...organization,
      hasActiveOwner: organizationsWithOwners.has(organization.id),
    }));
  }

  @Get('mine')
  @ApiOperation({ summary: 'Lister les organisations du compte connecté' })
  async findMine(@Req() req: any) {
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const memberships = await memberRepo.find({
      where: { account: { id: req.account.id }, isActive: true },
      relations: { organization: true },
    });
    return memberships.map(({ organization, role }) => ({ ...organization, membershipRole: role }));
  }

  @Get(':organizationId')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Obtenir une organisation' })
  async findOne(@Param('organizationId') id: string) {
    const repo = this.dataSource.getRepository(OrganizationEntity);
    return await repo.findOne({ where: { id }, relations: ['tournois'] });
  }

  @Patch(':organizationId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: true,
  })
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UpdateOrganizationDto })
  @ApiOperation({ summary: 'Modifier une organisation' })
  async updateOrganization(
    @Param('organizationId') id: string,
    @Body() body: UpdateOrganizationDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const repo = this.dataSource.getRepository(OrganizationEntity);
    const organization = await repo.findOne({ where: { id } });
    if (!organization) throw new NotFoundException('Organisation introuvable');

    if (body.name !== undefined || body.slug !== undefined) {
      const duplicates = await repo.findOne({
        where: [
          ...(body.name !== undefined ? [{ name: body.name }] : []),
          ...(body.slug !== undefined ? [{ slug: body.slug }] : []),
        ],
        withDeleted: true,
      });
      if (duplicates && duplicates.id !== id) {
        throw new ConflictException('Une organisation avec ce nom ou ce slug existe déjà');
      }
    }

    if (body.name !== undefined) organization.name = body.name;
    if (body.slug !== undefined) organization.slug = body.slug;
    if (body.description !== undefined) organization.description = body.description;
    if (file) organization.logo = await this.cloudinaryService.upload(file, 'organizations');
    try {
      return await repo.save(organization);
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError?.code === '23505') {
        throw new ConflictException('Une organisation avec ce nom ou ce slug existe déjà');
      }
      throw error;
    }
  }

  @Get(':organizationId/offer')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Consulter l’offre de l’organisation' })
  async getOrganizationOffer(@Param('organizationId') id: string) {
    const organization = await this.dataSource
      .getRepository(OrganizationEntity)
      .findOne({ where: { id }, select: { id: true, offer: true } });
    if (!organization) throw new NotFoundException('Organisation introuvable');
    return { organizationId: organization.id, offer: organization.offer };
  }

  @Patch(':organizationId/offer')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: false,
  })
  @ApiOperation({ summary: 'Changer l’offre de l’organisation' })
  async updateOrganizationOffer(
    @Param('organizationId') id: string,
    @Body() body: UpdateOrganizationOfferDto,
  ) {
    if (!Object.values(OrganizationOffer).includes(body.offer)) {
      throw new BadRequestException('L’offre doit être FREE, STANDARD ou VIP');
    }
    const repo = this.dataSource.getRepository(OrganizationEntity);
    const organization = await repo.findOne({ where: { id } });
    if (!organization) throw new NotFoundException('Organisation introuvable');
    organization.offer = body.offer;
    const updated = await repo.save(organization);
    return { organizationId: updated.id, offer: updated.offer };
  }

  @Post()
  @UseGuards(AdminGuard)
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Créer une organisation' })
  @ApiBody({ type: CreateOrganizationDto })
  @ApiResponse({ status: 201, description: 'Organisation créée.' })
  async create(
    @Body() body: CreateOrganizationDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const name = body.name.trim();
    const slug = body.slug.trim().toLowerCase();
    const uploadedLogo = file
      ? await this.cloudinaryService.upload(file, 'organizations')
      : undefined;
    try {
      return await this.dataSource.transaction(async (manager) => {
        const organizationRepo = manager.getRepository(OrganizationEntity);
        const existingOrganization = await organizationRepo.findOne({
          where: [{ name }, { slug }],
          withDeleted: true,
        });
        if (existingOrganization) {
          throw new ConflictException(
            'Une organisation avec ce nom ou ce slug existe déjà',
          );
        }

        const organization = await organizationRepo.save(
          organizationRepo.create({
            name,
            slug,
            description: body.description,
            logo: uploadedLogo ?? body.logo,
          }),
        );
        return organization;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        error.driverError?.code === '23505'
      ) {
        throw new ConflictException(
          'Une organisation avec ce nom ou ce slug existe déjà',
        );
      }
      throw error;
    }
  }

  @Post(':organizationId/owner')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Associer le propriétaire d’une organisation' })
  @ApiBody({ type: AssignOwnerDto })
  @ApiResponse({ status: 201, description: 'Propriétaire associé.' })
  async assignOwner(
    @Param('organizationId') organizationId: string,
    @Body() body: AssignOwnerDto,
  ) {
    const optionCount = [
      body.accountId,
      body.email,
      body.newAccount,
    ].filter((value) => value !== undefined && value !== null).length;
    if (optionCount !== 1) {
      throw new BadRequestException(
        'Fournissez exactement une option : accountId, email ou newAccount',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const organizationRepo = manager.getRepository(OrganizationEntity);
      const organization = await organizationRepo.findOne({
        where: { id: organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!organization) {
        throw new NotFoundException('Organisation introuvable');
      }

      const memberRepo = manager.getRepository(OrganizationMemberEntity);
      const currentOwner = await memberRepo.findOne({
        where: {
          organization: { id: organizationId },
          role: OrganizationRole.OWNER,
          isActive: true,
        },
      });
      if (currentOwner) {
        throw new ConflictException(
          'Cette organisation a déjà un propriétaire',
        );
      }

      const accountRepo = manager.getRepository(AccountEntity);
      let account: AccountEntity;
      let generatedPassword: string | undefined;

      if (body.newAccount) {
        const email = body.newAccount.email?.trim().toLowerCase();
        const phone = body.newAccount.phone?.trim();
        if (!email && !phone) {
          throw new BadRequestException(
            'Un e-mail ou un téléphone est requis pour créer le compte',
          );
        }

        const duplicateAccounts = await manager.query(
          `SELECT id FROM accounts
           WHERE ($1::text IS NOT NULL AND LOWER(email) = $1)
              OR ($2::text IS NOT NULL AND phone = $2)
           LIMIT 1`,
          [email ?? null, phone ?? null],
        );
        if (duplicateAccounts.length) {
          throw new ConflictException(
            'Un compte existe déjà avec cet e-mail ou ce téléphone',
          );
        }

        const password =
          body.newAccount.password ??
          (generatedPassword = randomBytes(9).toString('base64url'));
        const hashedPassword = await HashFactory.hashPwd(password);
        account = await accountRepo.save(
          accountRepo.create({
            firstname: body.newAccount.firstname.trim(),
            lastname: body.newAccount.lastname.trim(),
            email: email ?? null,
            phone: phone ?? null,
            password: hashedPassword,
            platformRole: PlatformRole.USER,
            isActivated: true,
            solde: 0,
          }),
        );
      } else {
        const email = body.email?.trim().toLowerCase();
        account = await accountRepo.findOne({
          where: {
            ...(body.accountId ? { id: body.accountId } : { email }),
            platformRole: PlatformRole.USER,
            isActivated: true,
          },
        });
        if (!account) {
          throw new NotFoundException('Compte actif non trouvé');
        }
      }

      const existingMembership = await memberRepo.findOne({
        where: {
          organization: { id: organizationId },
          account: { id: account.id },
        },
      });
      const member = existingMembership
        ? Object.assign(existingMembership, {
            role: OrganizationRole.OWNER,
            isActive: true,
          })
        : memberRepo.create({
            organization,
            account,
            role: OrganizationRole.OWNER,
            isActive: true,
          });
      const savedMember = await memberRepo.save(member);

      return {
        organizationId,
        member: {
          id: savedMember.id,
          role: savedMember.role,
          isActive: savedMember.isActive,
        },
        account: {
          id: account.id,
          firstname: account.firstname,
          lastname: account.lastname,
          email: account.email,
          phone: account.phone,
        },
        ...(generatedPassword
          ? { credentials: { password: generatedPassword } }
          : {}),
      };
    });
  }

  @Get(':organizationId/members')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Lister les membres actifs d’une organisation' })
  async findMembers(@Param('organizationId') organizationId: string) {
    const repo = this.dataSource.getRepository(OrganizationMemberEntity);
    const members = await repo.find({
      where: { organization: { id: organizationId } },
      relations: { account: true },
    });
    // Exclude super admin accounts, which are not part of any organization
    const filteredMembers = members.filter(m => m.account.platformRole !== PlatformRole.SUPER_ADMIN);
    return filteredMembers.map(({ id, account, role, isActive, createdAt }) => ({
      id,
      account: {
        id: account.id,
        firstname: account.firstname,
        lastname: account.lastname,
        email: account.email,
        phone: account.phone,
        avatar: account.avatar,
      },
      role,
      isActive,
      createdAt,
    }
    ));
  }

  @Post(':organizationId/members')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: false,
  })
  @ApiOperation({
    summary: "Créer un membre d'une organisation (owner/admin uniquement)",
  })
  async addMember(
    @Param('organizationId') organizationId: string,
    @Body() body: { accountId?: string; email?: string; role: OrganizationRole },
  ): Promise<OrganizationMemberEntity> {
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const accountRepo = this.dataSource.getRepository(AccountEntity);
    if (
      (!body.accountId && !body.email) ||
      !Object.values(OrganizationRole).includes(body.role)
    ) {
      throw new BadRequestException('E-mail du compte et rôle valide requis');
    }
    if (body.role === OrganizationRole.OWNER) {
      throw new BadRequestException(
        'Le rôle propriétaire ne peut pas être attribué ici',
      );
    }

    const account = await accountRepo.findOne({
      where: {
        ...(body.email ? { email: body.email.trim().toLowerCase() } : { id: body.accountId }),
        platformRole: PlatformRole.USER,
        isActivated: true,
      },
    });
    if (!account) throw new NotFoundException('Compte actif non trouvé');

    const existingMembership = await memberRepo.findOne({
      where: {
        organization: { id: organizationId },
        account: { id: account.id },
      },
    });
    if (existingMembership) {
      if (existingMembership.isActive) {
        throw new ConflictException(
          'Ce compte est déjà membre de cette organisation',
        );
      }

      existingMembership.role = body.role;
      existingMembership.isActive = true;
      return memberRepo.save(existingMembership);
    }

    const member = memberRepo.create({
      organization: { id: organizationId } as OrganizationEntity,
      account,
      role: body.role,
      isActive: true,
    });
    return memberRepo.save(member);
  }

  @Patch(':organizationId/members/:memberId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: false,
  })
  @ApiOperation({ summary: 'Modifier le rôle d’un membre de l’organisation' })
  async updateMember(
    @Param('organizationId') organizationId: string,
    @Param('memberId') memberId: string,
    @Body() body: { role: OrganizationRole },
  ) {
    if (
      !body.role ||
      !Object.values(OrganizationRole).includes(body.role) ||
      body.role === OrganizationRole.OWNER
    ) {
      throw new BadRequestException('Un rôle valide autre que propriétaire est requis');
    }

    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const member = await memberRepo.findOne({
      where: { id: memberId, organization: { id: organizationId } },
      relations: { account: true },
    });
    if (!member) throw new NotFoundException('Membre introuvable');
    if (member.role === OrganizationRole.OWNER) {
      throw new ConflictException('Le rôle propriétaire ne peut pas être modifié');
    }

    member.role = body.role;
    const updated = await memberRepo.save(member);
    return {
      id: updated.id,
      role: updated.role,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      account: {
        id: updated.account.id,
        firstname: updated.account.firstname,
        lastname: updated.account.lastname,
        email: updated.account.email,
        phone: updated.account.phone,
        avatar: updated.account.avatar,
      },
    };
  }

  @Delete(':organizationId/members/:memberId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: false,
  })
  @ApiOperation({ summary: 'Désactiver un membre de l’organisation' })
  async deactivateMember(
    @Param('organizationId') organizationId: string,
    @Param('memberId') memberId: string,
  ) {
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const member = await memberRepo.findOne({
      where: { id: memberId, organization: { id: organizationId } },
    });
    if (!member) throw new NotFoundException('Membre introuvable');
    if (member.role === OrganizationRole.OWNER) {
      throw new ConflictException('Le propriétaire ne peut pas être désactivé');
    }
    if (!member.isActive) {
      throw new ConflictException('Ce membre est déjà désactivé');
    }

    member.isActive = false;
    await memberRepo.save(member);
    return { id: member.id, isActive: member.isActive };
  }

  @Patch(':organizationId/members/:memberId/reactivate')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    allowPlatformSuperAdmin: false,
  })
  @ApiOperation({ summary: 'Réactiver un membre de l’organisation' })
  async reactivateMember(
    @Param('organizationId') organizationId: string,
    @Param('memberId') memberId: string,
  ) {
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const member = await memberRepo.findOne({
      where: { id: memberId, organization: { id: organizationId } },
      relations: { account: true },
    });
    if (!member) throw new NotFoundException('Membre introuvable');
    if (member.isActive) {
      throw new ConflictException('Ce membre est déjà actif');
    }

    member.isActive = true;
    const updated = await memberRepo.save(member);
    return {
      id: updated.id,
      role: updated.role,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      account: {
        id: updated.account.id,
        firstname: updated.account.firstname,
        lastname: updated.account.lastname,
        email: updated.account.email,
        phone: updated.account.phone,
        avatar: updated.account.avatar,
      },
    };
  }

  @Get(':organizationId/balance')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: "Obtenir le solde total d'une organisation" })
  async getBalance(@Param('organizationId') organizationId: string) {
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    const members = await memberRepo.find({
      where: { organization: { id: organizationId }, isActive: true },
      relations: { account: true },
    });
    const total = members.reduce((sum, m) => sum + (m.account?.solde ?? 0), 0);
    return { organizationId, totalBalance: total };
  }

  @Get(':organizationId/tournois')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Lister les tournois d\'une organisation' })
  async findTournois(@Param('organizationId') organizationId: string) {
    const repo = this.dataSource.getRepository(TournoiEntity);
    return await repo.find({ where: { organization: { id: organizationId } } });
  }

  @Post(':organizationId/tournois')
  @UseGuards(OrganizationGuard)
  @RequireRole({ organizationRole: [OrganizationRole.OWNER] })
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: CreateOrganizationTournoiDto })
  @ApiOperation({ summary: 'Créer un tournoi pour une organisation' })
  async createTournoi(
    @Param('organizationId') organizationId: string,
    @Body() body: CreateOrganizationTournoiDto,
    @Req() req: { account: { id: string } },
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<TournoiEntity> {
    const logo = file
      ? await this.cloudinaryService.upload(file, 'tournois')
      : undefined;
    return this.dataSource.transaction(async (manager) => {
      const tournoiRepo = manager.getRepository(TournoiEntity);
      const tournoi = await tournoiRepo.save(
        tournoiRepo.create({
          ...body,
          logo,
          organization: { id: organizationId } as OrganizationEntity,
        }),
      );
      const memberRepo = manager.getRepository(TournoiMemberEntity);
      await memberRepo.save(
        memberRepo.create({
          tournoi,
          account: { id: req.account.id } as AccountEntity,
          role: TournoiRole.ADMIN,
          isActive: true,
        }),
      );
      return tournoi;
    });
  }

  @Post(':organizationId/tournois/:tournoiId/equipes')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: TeamAccoutDTO })
  @ApiOperation({ summary: 'Créer une équipe pour un tournoi' })
  @ApiResponse({ status: 201, description: 'Équipe créée pour le tournoi.' })
  async createTournamentTeam(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body() body: TeamAccoutDTO,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<Team> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const team = await this.teamService.add(body, file, tournoiId, organizationId);
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      team.id,
    );
    return TeamFactory.getTeam(team);
  }

  @Post(':organizationId/tournois/:tournoiId/arbitres')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('avatar', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: ArbitreAccountDto })
  @ApiOperation({ summary: 'Créer un arbitre pour un tournoi' })
  @ApiResponse({ status: 201, description: 'Arbitre créé pour le tournoi.' })
  async createTournamentArbitre(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body() body: ArbitreAccountDto,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<Arbitre> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const arbitre = await this.arbitreService.add(body, file, tournoiId);
    return ArbitreFactory.getArbitre(arbitre);
  }

  @Get(':organizationId/tournois/:tournoiId/arbitres')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Lister les arbitres du tournoi' })
  async findTournamentArbitres(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Query() query: PaginationQueryDTO,
  ): Promise<PaginatedResult<Arbitre>> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const arbitres = await this.arbitreService.fetchAll({
      ...query,
      tournoiId,
    });
    return mapPaginated(arbitres, (arbitre) =>
      ArbitreFactory.getArbitre(arbitre),
    );
  }

  @Get(':organizationId/tournois/:tournoiId/arbitres/:arbitreId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Afficher un arbitre du tournoi' })
  async findTournamentArbitre(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('arbitreId') arbitreId: string,
  ): Promise<Arbitre> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return ArbitreFactory.getArbitre(
      await this.arbitreService.fetchOne(arbitreId, tournoiId),
    );
  }

  @Patch(':organizationId/tournois/:tournoiId/arbitres/:arbitreId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('avatar', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: UpdateArbitreDTO })
  @ApiOperation({ summary: 'Modifier un arbitre du tournoi' })
  async updateTournamentArbitre(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('arbitreId') arbitreId: string,
    @Body() body: UpdateArbitreDTO,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<Arbitre> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return ArbitreFactory.getArbitre(
      await this.arbitreService.edit(
        { ...body, id: arbitreId },
        file,
        tournoiId,
      ),
    );
  }

  @Delete(':organizationId/tournois/:tournoiId/arbitres/:arbitreId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Supprimer un arbitre du tournoi' })
  async removeTournamentArbitre(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('arbitreId') arbitreId: string,
  ): Promise<boolean> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return this.arbitreService.remove(arbitreId, tournoiId);
  }

  @Get(':organizationId/tournois/:tournoiId/equipes')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Lister les équipes de l’organisation dans un tournoi' })
  async findTournamentTeams(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Query() query: PaginationQueryDTO,
  ): Promise<PaginatedResult<Team>> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const teams = await this.teamService.fetchAll(
      query,
      tournoiId,
      organizationId,
    );
    return mapPaginated(teams, (team) => TeamFactory.getTeam(team));
  }

  @Get(':organizationId/tournois/:tournoiId/equipes/:teamId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Afficher une équipe de l’organisation' })
  async findTournamentTeam(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
  ): Promise<Team> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    return TeamFactory.getTeam(
      await this.teamService.fetchOne(teamId, tournoiId, organizationId),
    );
  }

  @Patch(':organizationId/tournois/:tournoiId/equipes/:teamId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: UpdateTeamDTO })
  @ApiOperation({ summary: 'Modifier une équipe appartenant à l’organisation' })
  async updateOwnedTournamentTeam(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
    @Body() body: UpdateTeamDTO,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<Team> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    return TeamFactory.getTeam(
      await this.teamService.edit(
        { ...body, id: teamId },
        file,
        tournoiId,
        organizationId,
      ),
    );
  }

  @Delete(':organizationId/tournois/:tournoiId/equipes/:teamId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({
    summary: 'Retirer une équipe du tournoi sans supprimer son entité plateforme',
  })
  async removeOwnedTournamentTeam(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
  ): Promise<boolean> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    return this.teamService.remove(teamId, tournoiId, organizationId);
  }

  @Get(':organizationId/tournois/:tournoiId/poules')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Lister les poules du tournoi' })
  async findTournamentPoules(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Query() query: PaginationQueryDTO,
  ): Promise<PaginatedResult<Poule>> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const poules = await this.pouleService.fetchAll(query, tournoiId);
    return mapPaginated(poules, (poule) => PouleFactory.getPoule(poule));
  }

  @Get(':organizationId/tournois/:tournoiId/poules/:pouleId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Afficher une poule du tournoi' })
  async findTournamentPoule(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('pouleId') pouleId: string,
  ): Promise<Poule> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return PouleFactory.getPoule(
      await this.pouleService.fetchOne(pouleId, tournoiId),
    );
  }

  @Post(':organizationId/tournois/:tournoiId/poules')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiBody({ type: PouleAccountDto })
  @ApiOperation({ summary: 'Créer une poule avec les équipes de l’organisation' })
  async createTournamentPoule(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body() body: PouleAccountDto,
  ): Promise<Poule> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    await this.assertOrganizationTournamentTeams(
      organizationId,
      tournoiId,
      body.equipes,
    );
    const poule = await this.pouleService.add(
      body,
      tournoiId,
      organizationId,
    );
    return PouleFactory.getPoule(poule);
  }

  @Patch(':organizationId/tournois/:tournoiId/poules/:pouleId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiBody({ type: UpdatePouleDTO })
  @ApiOperation({ summary: 'Modifier une poule du tournoi' })
  async updateTournamentPoule(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('pouleId') pouleId: string,
    @Body() body: UpdatePouleDTO,
  ): Promise<Poule> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    if (body.equipes) {
      await this.assertOrganizationTournamentTeams(
        organizationId,
        tournoiId,
        body.equipes,
      );
    }
    return PouleFactory.getPoule(
      await this.pouleService.edit(
        { ...body, id: pouleId },
        tournoiId,
        organizationId,
      ),
    );
  }

  @Delete(':organizationId/tournois/:tournoiId/poules/:pouleId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Supprimer une poule du tournoi' })
  async removeTournamentPoule(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('pouleId') pouleId: string,
  ): Promise<boolean> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return this.pouleService.remove(pouleId, tournoiId, organizationId);
  }

  @Get(':organizationId/tournois/:tournoiId/matchs')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Lister les matchs du tournoi' })
  async findTournamentMatches(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Query() query: PaginationQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    const matches = await this.matchService.fetchAll(query, tournoiId);
    return mapPaginated(matches, (match) => MatchFactory.getMatch(match));
  }

  @Get(':organizationId/tournois/:tournoiId/matchs/:matchId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Afficher un match du tournoi' })
  async findTournamentMatch(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('matchId') matchId: string,
  ): Promise<Match> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return MatchFactory.getMatch(
      await this.matchService.fetchOne(matchId, tournoiId),
    );
  }

  @Post(':organizationId/tournois/:tournoiId/matchs')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiBody({ type: MatchAccoutDTO })
  @ApiOperation({ summary: 'Créer un match avec les ressources du tournoi' })
  async createTournamentMatch(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body() body: MatchAccoutDTO,
  ): Promise<Match> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    await this.assertOrganizationTournamentTeams(organizationId, tournoiId, [
      body.home,
      body.away,
    ]);
    if (body.poule) {
      await this.assertOrganizationTournamentPoule(
        organizationId,
        tournoiId,
        body.poule,
      );
    }
    await this.assertOrganizationTournamentArbitres(
      organizationId,
      tournoiId,
      body.arbitres ?? [],
    );
    return MatchFactory.getMatch(
      await this.matchService.add(body, tournoiId),
    );
  }

  @Patch(':organizationId/tournois/:tournoiId/matchs/:matchId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiBody({ type: UpdateMatchDTO })
  @ApiOperation({ summary: 'Modifier un match du tournoi' })
  async updateTournamentMatch(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('matchId') matchId: string,
    @Body() body: UpdateMatchDTO,
  ): Promise<Match> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    if (body.home || body.away) {
      await this.assertOrganizationTournamentTeams(
        organizationId,
        tournoiId,
        [body.home, body.away].filter(Boolean),
      );
    }
    if (body.poule) {
      await this.assertOrganizationTournamentPoule(
        organizationId,
        tournoiId,
        body.poule,
      );
    }
    if (body.arbitres) {
      await this.assertOrganizationTournamentArbitres(
        organizationId,
        tournoiId,
        body.arbitres,
      );
    }
    return MatchFactory.getMatch(
      await this.matchService.edit(
        { ...body, id: matchId },
        tournoiId,
      ),
    );
  }

  @Delete(':organizationId/tournois/:tournoiId/matchs/:matchId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Supprimer un match du tournoi' })
  async removeTournamentMatch(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('matchId') matchId: string,
  ): Promise<boolean> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    return this.matchService.remove(matchId, tournoiId);
  }

  @Post(
    ':organizationId/tournois/:tournoiId/matchs/:matchId/bets',
  )
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiBody({ type: BetAccountDto })
  @ApiOperation({ summary: 'Créer un marché de pari sur un match du tournoi' })
  async createTournamentMatchBet(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('matchId') matchId: string,
    @Body() body: BetAccountDto,
  ): Promise<Bet> {
    await this.assertOrganizationTournament(organizationId, tournoiId);
    if (body.matchId && body.matchId !== matchId) {
      throw new BadRequestException(
        'Le matchId du corps doit correspondre au match de la route',
      );
    }
    if (body.competitionId) {
      throw new BadRequestException(
        'Un marché de match ne doit pas fournir competitionId',
      );
    }
    if (!MARKET_CONFIG[body.category]?.requiresMatch) {
      throw new BadRequestException(
        'Cette catégorie de pari doit être associée à une compétition, pas à un match',
      );
    }

    await this.matchService.fetchOne(matchId, tournoiId);
    const bet = await this.betService.add({ ...body, matchId });
    return BetFactory.getBet(bet);
  }

  @Get(':organizationId/tournois/:tournoiId/equipes/:teamId/joueurs')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Lister les joueurs d’une équipe du tournoi' })
  async findTournamentTeamPlayers(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
  ): Promise<TeamPlayer[]> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    const roster = await this.playerService.fetchByTournoi(tournoiId);
    return roster
      .filter((inscription) => inscription.team?.id === teamId)
      .map((inscription) => TeamPlayerFactory.getTeamPlayer(inscription));
  }

  @Get(
    ':organizationId/tournois/:tournoiId/equipes/:teamId/joueurs/:playerId',
  )
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({ summary: 'Afficher un joueur de l’effectif du tournoi' })
  async findTournamentTeamPlayer(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
    @Param('playerId') playerId: string,
  ): Promise<TeamPlayer> {
    const roster = await this.findTournamentTeamPlayers(
      organizationId,
      tournoiId,
      teamId,
    );
    const inscription = roster.find(
      (item) => item.player?.id === playerId,
    );
    if (!inscription) {
      throw new NotFoundException(
        'Joueur introuvable dans l’effectif de ce tournoi',
      );
    }
    return inscription;
  }

  @Post(
    ':organizationId/tournois/:tournoiId/equipes/:teamId/joueurs',
  )
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: CreateTournamentPlayerDTO })
  @ApiOperation({ summary: 'Créer ou inscrire un joueur dans une équipe' })
  async createTournamentTeamPlayer(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
    @Body() body: CreateTournamentPlayerDTO,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<Player> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    const player = await this.playerService.add(
      { ...body, team: teamId },
      file,
      { tournamentId: tournoiId, organizationId },
    );
    return PlayerFactory.getPlayer(player);
  }

  @Patch(
    ':organizationId/tournois/:tournoiId/equipes/:teamId/joueurs/:playerId',
  )
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ type: UpdateTournamentPlayerDTO })
  @ApiOperation({
    summary: 'Modifier un joueur ou son inscription dans l’effectif du tournoi',
  })
  async updateTournamentTeamPlayer(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
    @Param('playerId') playerId: string,
    @Body() body: UpdateTournamentPlayerDTO,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<TeamPlayer> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    return TeamPlayerFactory.getTeamPlayer(
      await this.playerService.editForTournament(
        tournoiId,
        teamId,
        playerId,
        body,
        file,
        organizationId,
      ),
    );
  }

  @Delete(
    ':organizationId/tournois/:tournoiId/equipes/:teamId/joueurs/:playerId',
  )
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  @ApiOperation({
    summary: 'Retirer un joueur de l’effectif du tournoi sans supprimer son identité',
  })
  async removeTournamentTeamPlayer(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Param('teamId') teamId: string,
    @Param('playerId') playerId: string,
  ): Promise<boolean> {
    await this.assertOrganizationTournamentTeam(
      organizationId,
      tournoiId,
      teamId,
    );
    return this.playerService.removeFromTournament(
      tournoiId,
      teamId,
      playerId,
    );
  }

  @Patch(':organizationId/tournois/:tournoiId')
  @UseGuards(OrganizationGuard)
  @RequireRole({ organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN] })
  @ApiOperation({ summary: "Mettre à jour un tournoi d'une organisation" })
  async updateTournoi(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body()
    body: Pick<
      Partial<TournoiEntity>,
      'name' | 'editionName' | 'edition' | 'annee' | 'slug' | 'ticketsEnabled' | 'bettingEnabled'
    >,
  ): Promise<TournoiEntity> {
    const repo = this.dataSource.getRepository(TournoiEntity);
    const tournoi = await repo.findOne({
      where: { id: tournoiId, organization: { id: organizationId } },
    });
    if (!tournoi) throw new NotFoundException('Tournoi non trouvé dans cette organisation');
    Object.assign(tournoi, body);
    return repo.save(tournoi);
  }

  @Patch(':organizationId/tournois/:tournoiId/status')
  @UseGuards(OrganizationGuard)
  @RequireRole({ organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN] })
  @ApiOperation({ summary: "Suspendre ou réactiver un tournoi de l'organisation" })
  async updateTournoiStatus(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
    @Body() body: { status: 'ACTIVE' | 'SUSPENDED' },
  ): Promise<TournoiEntity> {
    if (body.status !== 'ACTIVE' && body.status !== 'SUSPENDED') {
      throw new BadRequestException('Le statut doit être ACTIVE ou SUSPENDED');
    }
    const repo = this.dataSource.getRepository(TournoiEntity);
    const tournoi = await repo.findOne({
      where: { id: tournoiId, organization: { id: organizationId } },
    });
    if (!tournoi) throw new NotFoundException('Tournoi non trouvé dans cette organisation');
    tournoi.status = body.status;
    return repo.save(tournoi);
  }

  @Delete(':organizationId/tournois/:tournoiId')
  @UseGuards(OrganizationGuard)
  @RequireRole({ organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN] })
  @ApiOperation({ summary: "Supprimer un tournoi de l'organisation" })
  async deleteTournoi(
    @Param('organizationId') organizationId: string,
    @Param('tournoiId') tournoiId: string,
  ): Promise<void> {
    const repo = this.dataSource.getRepository(TournoiEntity);
    const tournoi = await repo.findOne({
      where: { id: tournoiId, organization: { id: organizationId } },
    });
    if (!tournoi) throw new NotFoundException('Tournoi non trouvé dans cette organisation');
    await repo.remove(tournoi);
  }

  private async assertOrganizationTournament(
    organizationId: string,
    tournoiId: string,
  ): Promise<void> {
    const tournoi = await this.dataSource.getRepository(TournoiEntity).findOne({
      where: { id: tournoiId, organization: { id: organizationId } },
    });
    if (!tournoi) {
      throw new NotFoundException(
        'Tournoi non trouvé dans cette organisation',
      );
    }
  }

  private async assertOrganizationTournamentTeam(
    organizationId: string,
    tournoiId: string,
    teamId: string,
  ): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT tt.id
       FROM tournament_teams tt
       JOIN tournois t ON t.id = tt.tournament_id
       JOIN teams team ON team.id = tt.team_id
       WHERE t.organization_id = $1 AND tt.tournament_id = $2
         AND tt.team_id = $3 AND tt.status = 'approved'
         AND team.created_by_organization_id = $1`,
      [organizationId, tournoiId, teamId],
    );
    if (!rows.length) {
      throw new NotFoundException(
        'Équipe non créée par cette organisation ou absente de son tournoi',
      );
    }
  }

  private async assertOrganizationTournamentTeams(
    organizationId: string,
    tournoiId: string,
    teamIds: string[],
  ): Promise<void> {
    const uniqueTeamIds = [...new Set(teamIds)];
    if (uniqueTeamIds.length !== teamIds.length) {
      throw new BadRequestException('Une équipe ne peut être indiquée qu’une fois');
    }
    if (!uniqueTeamIds.length) return;

    const rows = await this.dataSource.query(
      `SELECT t.id
       FROM teams t
       JOIN tournament_teams tt ON tt.team_id = t.id
       JOIN tournois tournament ON tournament.id = tt.tournament_id
       WHERE tournament.organization_id = $1 AND tt.tournament_id = $2
         AND t.id = ANY($3::uuid[]) AND tt.status = 'approved'
         AND t.created_by_organization_id = $1`,
      [organizationId, tournoiId, uniqueTeamIds],
    );
    if (rows.length !== uniqueTeamIds.length) {
      throw new BadRequestException(
        'Toutes les équipes doivent appartenir à cette organisation et à ce tournoi',
      );
    }
  }

  private async assertOrganizationTournamentPoule(
    organizationId: string,
    tournoiId: string,
    pouleId: string,
  ): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT p.id
       FROM poules p
       JOIN tournois tournament ON tournament.id = p.tournoi_id
       WHERE p.id = $1 AND p.tournoi_id = $2
         AND tournament.organization_id = $3`,
      [pouleId, tournoiId, organizationId],
    );
    if (!rows.length) {
      throw new NotFoundException('Poule non trouvée dans ce tournoi');
    }
  }

  private async assertOrganizationTournamentArbitres(
    organizationId: string,
    tournoiId: string,
    arbitreIds: string[],
  ): Promise<void> {
    const uniqueArbitreIds = [...new Set(arbitreIds)];
    if (uniqueArbitreIds.length !== arbitreIds.length) {
      throw new BadRequestException('Un arbitre ne peut être indiqué qu’une fois');
    }
    if (!uniqueArbitreIds.length) return;

    const rows = await this.dataSource.query(
      `SELECT a.id
       FROM arbitres a
       JOIN tournois tournament ON tournament.id = a.tournoi_id
       WHERE a.id = ANY($1::uuid[]) AND a.tournoi_id = $2
         AND tournament.organization_id = $3`,
      [uniqueArbitreIds, tournoiId, organizationId],
    );
    if (rows.length !== uniqueArbitreIds.length) {
      throw new BadRequestException(
        'Tous les arbitres doivent appartenir à ce tournoi',
      );
    }
  }
}
