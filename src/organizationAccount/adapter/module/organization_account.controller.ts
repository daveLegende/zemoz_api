import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { PlatformRole } from '../../../account/domain/account.enum';
import { OrganizationGuard } from '../../../organization/adapter/guard/organization.guard';
import { IOrganizationAccountController, IOrganizationAccountService } from '../../app/module';

@ApiTags('Organization accounts')
@ApiBearerAuth()
@UseGuards(AccountGuard, OrganizationGuard)
@Controller('organization-accounts')
export class OrganizationAccountController implements IOrganizationAccountController {
  constructor(private readonly organizationAccountService: IOrganizationAccountService) {}

  @Get(':organizationId')
  @RequireRole({ platformRole: [PlatformRole.USER, PlatformRole.SUPER_ADMIN, PlatformRole.ORGANIZER] })
  @ApiOperation({
    summary: 'Trésorerie organisation',
    description: 'Lit tresorerie, expositionOuverte et disponible (tresorerie - expositionOuverte)',
  })
  async dashboard(@Param('organizationId') organizationId: string) {
    return this.organizationAccountService.fetchDashboard(organizationId);
  }
}
