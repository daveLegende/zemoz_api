import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Repository } from 'typeorm';
import { AccountGuard } from '../guard/account.guard';
import { AdminGuard } from '../guard/admin.guard';
import { OrganizationStatsGuard } from '../guard/organization-stats.guard';
import { Roles } from '../guard/require-role.decorator';
import { AccountEntity } from '../../framework/database/schema/account.entity';
import { PlatformRole } from '../../domain/account.enum';
import { AccountStatsService } from './account-stats.service';
import {
  OrganisationStatsQueryDto,
  SuperAdminStatsQueryDto,
} from '../dto/stats-query.dto';
import { SuperAdminStatsDto } from '../dto/superadmin-stats.dto';
import { OrganisationStatsDto } from '../dto/organisation-stats.dto';

@ApiTags('Accounts')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller()
export class AccountController {
  constructor(
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    private readonly accountStatsService: AccountStatsService,
  ) {}

  @Get(['account/superadmin/stats', 'accounts/superadmin/stats'])
  @Roles(PlatformRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Statistiques globales de la plateforme (SUPER_ADMIN)' })
  @ApiOkResponse({ type: SuperAdminStatsDto })
  getSuperAdminStats(@Query() query: SuperAdminStatsQueryDto) {
    return this.accountStatsService.getSuperAdminStats(query.range);
  }

  @Get(['account/organisation/stats', 'accounts/organisation/stats'])
  @UseGuards(OrganizationStatsGuard)
  @ApiOperation({
    summary:
      'Statistiques d’une organisation. USER : organisation liée par adhésion active. SUPER_ADMIN : organisationId obligatoire.',
  })
  @ApiOkResponse({ type: OrganisationStatsDto })
  getOrganisationStats(@Req() req: any, @Query() query: OrganisationStatsQueryDto) {
    return this.accountStatsService.getOrganisationStats(req.statsOrganizationId, query);
  }

  @Get(['account/me', 'accounts/me'])
  @ApiOperation({ summary: 'Récupérer le compte connecté' })
  getMe(@Req() req: any) {
    return this.toPublicAccount(req.account);
  }

  @Get(['account', 'accounts', 'admins'])
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Lister les comptes (super-admin), y compris via l’ancienne route /admins' })
  async findAll() {
    const accounts = await this.accountRepository.find({
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        solde: true,
        country: true,
        isActivated: true,
        avatar: true,
        platformRole: true,
        createdAt: true,
        updatedAt: true,
      },
      order: { createdAt: 'DESC' },
    });
    return accounts.map((account) => ({
      ...this.toPublicAccount(account),
      name: [account.firstname, account.lastname].filter(Boolean).join(' '),
    }));
  }

  @Get(['account/:id', 'accounts/:id'])
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Récupérer un compte par ID (super-admin)' })
  async findOne(@Param('id') id: string) {
    const account = await this.accountRepository.findOne({
      where: { id },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        email: true,
        phone: true,
        solde: true,
        country: true,
        isActivated: true,
        avatar: true,
        platformRole: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!account) throw new NotFoundException('Compte non trouvé');
    return this.toPublicAccount(account);
  }

  private toPublicAccount(account: AccountEntity) {
    return {
      id: account.id,
      firstname: account.firstname,
      lastname: account.lastname,
      email: account.email,
      phone: account.phone,
      solde: account.solde,
      country: account.country,
      isActivated: account.isActivated,
      avatar: account.avatar,
      platformRole: account.platformRole,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }
}
