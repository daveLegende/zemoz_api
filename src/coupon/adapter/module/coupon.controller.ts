import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  Delete,
  Req,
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
import { ICouponController, ICouponService } from '../../../coupon/app/module';
import { Coupon } from '../../../coupon/domain';
import { CouponFactory } from '../coupon.factory';
import { CouponAccountDto, UpdateCouponDTO } from '../dto';
import { DocCouponOutputDto } from '../dto/doc.output.dto';
import { UpdateMatchDTO } from '../../../match/adapter/dto';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { PaginatedResult, mapPaginated } from '../../../_shared/domain/pagination';
import { OrganizationGuard } from '../../../organization/adapter/guard/organization.guard';
import { RequireRole } from '../../../account/adapter/guard/require-role.decorator';
import { OrganizationRole } from '../../../organization/framework/database/schema/organization_member.entity';

@ApiTags('Coupon management')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('coupons')
export class CouponController implements ICouponController {
  constructor(private readonly couponService: ICouponService) {}

  @Get()
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Coupons list',
    description: 'Fetch all Coupons in the DB',
  })
  // @ApiResponse({ type: [CouponAccountDTO] })
  async all(@Query() query?: TournoiScopedQueryDTO, @Req() req?: any): Promise<PaginatedResult<Coupon>> {
    const coupons = await this.couponService.fetchAll(query, req.account.id);
    return mapPaginated(coupons, (coupon) => CouponFactory.getCoupon(coupon));
  }

  @Get('organization/:organizationId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
  })
  async byOrganization(
    @Param('organizationId') organizationId: string,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Coupon>> {
    const coupons = await this.couponService.fetchByOrganization(organizationId, query);
    return mapPaginated(coupons, (coupon) => ({
      ...CouponFactory.getCoupon(coupon),
      user: coupon.account,
    } as Coupon));
  }



  @Get("pending-coupons")
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('application/json')
  @ApiOperation({
    summary: 'Pending coupons list',
    description: 'Fetch all pending Coupons in the DB',
  })
  // @ApiResponse({ type: [CouponAccountDTO] })
  async getPendingCoupons(@Query('tournoiId') tournoiId?: string, @Req() req?: any): Promise<Coupon[]> {
    const coupons = await this.couponService.getPendingCoupons(req.account.id, tournoiId);
    return coupons?.map((coupon) => CouponFactory.getCoupon(coupon));
  }


  @Get('search')
  async search(@Query() param: Coupon, @Req() req?: any): Promise<Coupon> {
    if (param) {
      return CouponFactory.getCoupon(await this.couponService.search(param, req.account.id));
    }
  }

  @Get(':id')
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
  @ApiResponse({ type: DocCouponOutputDto })
  async show(@Param() { id }: IDParamDTO, @Req() req?: any): Promise<Coupon> {
    return CouponFactory.getCoupon(await this.couponService.fetchOne(id, req.account.id));
  }

  /**
   *
   * @method POST
   */
  @Post()
  @ApiOperation({
    summary: 'Create Coupon',
  })
  // @ApiBody({ type: RegisterAccoutDTO })
  // @ApiResponse({ type: DocUserOutputDTO })
  async create(
    @Body() data: CouponAccountDto,
    @Req() req?: any,
  ): Promise<Coupon> {
    if (req?.account?.id) {
      data.user = req.account.id;
    }
    const coupon = await this.couponService.add(data);
    if (coupon) return CouponFactory.getCoupon(coupon);
    return null;
  }

  /**
   * @method PATCH
   */

  @Patch()
  @ApiBody({ type: UpdateCouponDTO })
  @ApiResponse({ type: DocCouponOutputDto })
  async update(
    @Body() data: UpdateCouponDTO
  ): Promise<Coupon> {
    return CouponFactory.getCoupon(await this.couponService.edit(data));
  }

  @Patch('state/:id')
  // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
  @ApiParam({ type: String, name: 'id', description: 'ID of the coupon' })
  @ApiResponse({ type: Boolean })
  async setState(@Param() { id }: IDParamDTO): Promise<boolean> {
    return await this.couponService.setState(id);
  }

  /**
   * @method DELETE
   */
  @Delete(':id')
  // @HasPermission(AccessEnum.CAN_DELETE_USER)
  @ApiOperation({ summary: 'Remove coupon' })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the user to delete',
  })
  @ApiResponse({ type: Boolean })
  remove(@Param() { id }: IDParamDTO): Promise<boolean> {
    return this.couponService.remove(id);
  }
  
  @Post('status')
  @ApiOperation({
    summary: 'Create Coupon',
  })
  async checkCoupons(
    @Body() data: UpdateMatchDTO
  ): Promise<any> {
    return await this.couponService.checkCoupons(data);
  }
}
