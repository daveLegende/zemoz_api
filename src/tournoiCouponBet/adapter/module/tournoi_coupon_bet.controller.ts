import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  Delete,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBody,
  ApiResponse,
  ApiParam,
  ApiConsumes,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { IDParamDTO, PaginationQueryDTO } from '../../../_shared/adapter/dto';
import { TournoiCouponBetFactory } from '../tournoi_coupon_bet.factory';
import { TournoiCouponBetAccountDto, UpdateTournoiCouponBetDTO } from '../dto';
import { DocTournoiCouponBetOutputDto } from '../dto/doc.output_bet.dto';
import { TournoiCouponBet } from '../../../tournoiCouponBet/domain';
import { ITournoiCouponBetController, ITournoiCouponBetService } from '../../../tournoiCouponBet/app/module';
import { UserGuard, AdminGuard } from '../../../account/adapter/guard/auth.guard';
import { PaginatedResult, mapPaginated } from '../../../_shared/domain/pagination';
import { OrganizationGuard } from '../../../organization/adapter/guard/organization.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { OrganizationRole } from '../../../organization/framework/database/schema/organization_member.entity';

@ApiTags('Coupon management')
@ApiBearerAuth()
@UseGuards(UserGuard)
@Controller('tournoi-coupon-bets')
export class TournoiCouponBetController implements ITournoiCouponBetController {
  constructor(private readonly couponBetService: ITournoiCouponBetService) { }

  @Get()
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [
      OrganizationRole.OWNER,
      OrganizationRole.ADMIN,
      OrganizationRole.MANAGER,
    ],
  })
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Coupons list',
    description: 'Super admins can fetch all tournament coupon bets; organization members must provide their organizationId.',
  })
  @ApiQuery({ name: 'organizationId', required: false, type: String })
  // @ApiResponse({ type: [CouponAccountDTO] })
  async all(
    @Query() query?: PaginationQueryDTO,
    @Query('organizationId') organizationId?: string,
  ): Promise<PaginatedResult<TournoiCouponBet>> {
    const coupons = organizationId
      ? await this.couponBetService.fetchByOrganization(organizationId, query)
      : await this.couponBetService.fetchAll(query);
    return mapPaginated(coupons, (coupon) => TournoiCouponBetFactory.getCouponBet(coupon));
  }


  @Get('search')
  @UseGuards(AdminGuard)
  async search(@Query() param: TournoiCouponBet): Promise<TournoiCouponBet> {
    if (param) {
      return TournoiCouponBetFactory.getCouponBet(await this.couponBetService.search(param));
    }
  }

  @Get(':id')
  @UseGuards(AdminGuard)
  // @HasPermission(AccessEnum.CAN_SHOW_USER)
  @ApiOperation({
    summary: 'One Coupon',
    description: 'Fetch user account by ID',
  })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the needed account',
  })
  @ApiResponse({ type: DocTournoiCouponBetOutputDto })
  async show(@Param() { id }: IDParamDTO): Promise<TournoiCouponBet> {
    return TournoiCouponBetFactory.getCouponBet(await this.couponBetService.fetchOne(id));
  }

  /**
   *
   * @method POST
   */
  @Post()
  @UseGuards(AdminGuard)
  @ApiOperation({
    summary: 'Create Coupon',
  })
  // @ApiBody({ type: RegisterAccoutDTO })
  // @ApiResponse({ type: DocUserOutputDTO })
  async create(
    @Body() data: TournoiCouponBetAccountDto
  ): Promise<TournoiCouponBet> {
    const coupon = await this.couponBetService.add(data);
    if (coupon) return TournoiCouponBetFactory.getCouponBet(coupon);
  }

  /**
   * @method PATCH
   */

  @Patch()
  @UseGuards(AdminGuard)
  @ApiBody({ type: UpdateTournoiCouponBetDTO })
  @ApiResponse({ type: DocTournoiCouponBetOutputDto })
  async update(
    @Body() data: UpdateTournoiCouponBetDTO
  ): Promise<TournoiCouponBet> {
    return TournoiCouponBetFactory.getCouponBet(await this.couponBetService.edit(data));
  }

  @Patch('state/:id')
  @UseGuards(AdminGuard)
  // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
  @ApiParam({ type: String, name: 'id', description: 'ID of the coupon' })
  @ApiResponse({ type: Boolean })
  async setState(@Param() { id }: IDParamDTO): Promise<boolean> {
    return await this.couponBetService.setState(id);
  }

  /**
   * @method DELETE
   */
  @Delete(':id')
  @UseGuards(AdminGuard)
  // @HasPermission(AccessEnum.CAN_DELETE_USER)
  @ApiOperation({ summary: 'Remove coupon' })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the user to delete',
  })
  @ApiResponse({ type: Boolean })
  remove(@Param() { id }: IDParamDTO): Promise<boolean> {
    return this.couponBetService.remove(id);
  }
}
