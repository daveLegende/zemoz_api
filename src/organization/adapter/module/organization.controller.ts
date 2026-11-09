import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
  Req,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { AdminGuard } from '../../../account/adapter/guard/admin.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { OrganizationGuard } from '../guard/organization.guard';
import { OrganizationEntity } from '../../framework/database/schema/organization.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../framework/database/schema/organization_member.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { TournoiMemberEntity, TournoiRole } from '../../../tournoi/framework/database/schema/tournoi_member.entity';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { PlatformRole } from '../../../account/domain/account.enum';
import { HashFactory } from '../../../account/adapter/guard/hash.factory';
import { CreateOrganizationDto } from '../dto/create-organization.dto';

const DEFAULT_ORGANIZER_PASSWORD = 'Password123!';

@ApiTags('Organizations')
@Controller('organizations')
@UseGuards(AccountGuard)
@ApiBearerAuth()
export class OrganizationController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Lister toutes les organisations' })
  async findAll() {
    const repo = this.dataSource.getRepository(OrganizationEntity);
    return await repo.find();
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

  @Post()
  @UseGuards(AdminGuard)
  @ApiOperation({
    summary: 'Créer une organisation',
    description: 'Crée aussi son compte propriétaire et retourne ses identifiants initiaux.',
  })
  async create(@Body() body: CreateOrganizationDto) {
    const hashedPassword = await HashFactory.hashPwd(
      DEFAULT_ORGANIZER_PASSWORD,
    );

    return this.dataSource.transaction(async (manager) => {
      const accountRepo = manager.getRepository(AccountEntity);
      const existingAccount = await accountRepo.findOneBy({
        email: body.email,
      });
      if (existingAccount) {
        throw new ConflictException('Un compte existe déjà avec cet email');
      }

      const organizationRepo = manager.getRepository(OrganizationEntity);
      const organization = await organizationRepo.save(
        organizationRepo.create({
          name: body.name,
          slug: body.slug,
          description: body.description,
          logo: body.logo,
        }),
      );
      const account = await accountRepo.save(
        accountRepo.create({
          firstname: body.name,
          lastname: 'Organisateur',
          email: body.email,
          phone: null,
          solde: 0,
          isActivated: true,
          password: hashedPassword,
          platformRole: PlatformRole.USER,
        }),
      );
      const memberRepo = manager.getRepository(OrganizationMemberEntity);
      await memberRepo.save(
        memberRepo.create({
          organization,
          account,
          role: OrganizationRole.OWNER,
          isActive: true,
        }),
      );

      return {
        ...organization,
        credentials: {
          email: account.email,
          password: DEFAULT_ORGANIZER_PASSWORD,
        },
      };
    });
  }

  @Get(':organizationId/members')
  @UseGuards(OrganizationGuard)
  @ApiOperation({ summary: 'Lister les membres actifs d’une organisation' })
  async findMembers(@Param('organizationId') organizationId: string) {
    const repo = this.dataSource.getRepository(OrganizationMemberEntity);
    const members = await repo.find({
      where: { organization: { id: organizationId }, isActive: true },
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
      throw new ConflictException(
        'Ce compte possède déjà une adhésion à cette organisation',
      );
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
  @ApiOperation({ summary: 'Créer un tournoi pour une organisation' })
  async createTournoi(
    @Param('organizationId') organizationId: string,
    @Body()
    body: {
      name: string;
      editionName?: string;
      edition?: number;
      ticketsEnabled?: boolean;
      bettingEnabled?: boolean;
      slug?: string;
    },
    @Req() req: { account: { id: string } },
  ): Promise<TournoiEntity> {
    return this.dataSource.transaction(async (manager) => {
      const tournoiRepo = manager.getRepository(TournoiEntity);
      const tournoi = await tournoiRepo.save(
        tournoiRepo.create({
          ...body,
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
}
