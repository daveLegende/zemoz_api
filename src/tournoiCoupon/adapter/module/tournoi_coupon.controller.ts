import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  Req,
  Delete,
  UseInterceptors,
  UploadedFile,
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
} from '@nestjs/swagger';
import { IDParamDTO, TournoiScopedQueryDTO } from '../../../_shared/adapter/dto';
import { TournoiCouponFactory } from '../tournoi_coupon.factory';
import { TournoiCouponAccountDto, UpdateTournoiCouponDTO } from '../dto';
import { DocTournoiCouponOutputDto } from '../dto/doc.output.dto';
import { UserGuard, AdminGuard } from '../../../account/adapter/guard/auth.guard';
import { ITournoiCouponController, ITournoiCouponService } from '../../../tournoiCoupon/app/module';
import { TournoiCoupon } from '../../../tournoiCoupon/domain';
import { PaginatedResult, mapPaginated } from '../../../_shared/domain/pagination';
import { OrganizationGuard } from '../../../organization/adapter/guard/organization.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { OrganizationRole } from '../../../organization/framework/database/schema/organization_member.entity';

@ApiTags('Tournoi Coupon management')
@ApiBearerAuth()
@UseGuards(UserGuard)
@Controller('tournoi-coupons')
export class TournoiCouponController implements ITournoiCouponController {
  constructor(private readonly tournoiCouponService: ITournoiCouponService) { }

  @Get()
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Tournoi Coupons list',
    description: 'Fetch all Tournoi Coupons in the DB',
  })
  // @ApiResponse({ type: [CouponAccountDTO] })
  async all(@Query() query?: TournoiScopedQueryDTO, @Req() req?: any): Promise<PaginatedResult<TournoiCoupon>> {
    const coupons = await this.tournoiCouponService.fetchAll(query, req.account.id);
    return mapPaginated(coupons, (coupon) => TournoiCouponFactory.getCoupon(coupon));
  }

  @Get('organization/:organizationId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  async byOrganization(
    @Param('organizationId') organizationId: string,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<TournoiCoupon>> {
    const coupons = await this.tournoiCouponService.fetchByOrganization(organizationId, query);
    return mapPaginated(coupons, (coupon) => TournoiCouponFactory.getCoupon(coupon));
  }


  @Get('search')
  async search(@Query() param: TournoiCoupon, @Req() req?: any): Promise<TournoiCoupon> {
    if (param) {
      return TournoiCouponFactory.getCoupon(await this.tournoiCouponService.search(param, req.account.id));
    }
  }

  @Get(':id')
  // @HasPermission(AccessEnum.CAN_SHOW_USER)
  @ApiOperation({
    summary: 'One Tournoi Coupon',
    description: 'Fetch user account by ID',
  })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the needed account',
  })
  @ApiResponse({ type: DocTournoiCouponOutputDto })
  async show(@Param() { id }: IDParamDTO, @Req() req?: any): Promise<TournoiCoupon> {
    return TournoiCouponFactory.getCoupon(await this.tournoiCouponService.fetchOne(id, req.account.id));
  }

  /**
   *
   * @method POST
   */
  @Post()
  @UseGuards(AdminGuard)
  @ApiOperation({
    summary: 'Create Tournoi Coupon',
  })
  // @ApiBody({ type: RegisterAccoutDTO })
  // @ApiResponse({ type: DocUserOutputDTO })
  async create(
    @Body() data: TournoiCouponAccountDto
  ): Promise<TournoiCoupon> {
    const coupon = await this.tournoiCouponService.add(data);
    if (coupon) return TournoiCouponFactory.getCoupon(coupon);
  }

  /**
   * @method PATCH
   */

  @Patch()
  @UseGuards(AdminGuard)
  @ApiBody({ type: UpdateTournoiCouponDTO })
  @ApiResponse({ type: DocTournoiCouponOutputDto })
  async update(
    @Body() data: UpdateTournoiCouponDTO
  ): Promise<TournoiCoupon> {
    return TournoiCouponFactory.getCoupon(await this.tournoiCouponService.edit(data));
  }

  @Patch('state/:id')
  @UseGuards(AdminGuard)
  // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
  @ApiParam({ type: String, name: 'id', description: 'ID of the coupon' })
  @ApiResponse({ type: Boolean })
  async setState(@Param() { id }: IDParamDTO): Promise<boolean> {
    return await this.tournoiCouponService.setState(id);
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
    return this.tournoiCouponService.remove(id);
  }
  

  @Post('check-tournoi-coupons')
  @UseGuards(AdminGuard)
  @ApiOperation({
    summary: 'Check Tournoi Coupons',
  })
  async checkCoupons(): Promise<any> {
    return await this.tournoiCouponService.checkCoupons();
  }
}
