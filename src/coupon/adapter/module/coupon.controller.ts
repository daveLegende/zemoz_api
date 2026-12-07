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
  ApiQuery,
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
import { PlatformRole } from '../../../account/domain/account.enum';

@ApiTags('Coupon management')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('coupons')
export class CouponController implements ICouponController {
  constructor(private readonly couponService: ICouponService) {}

  /**
   * Détermine l'organisation à utiliser pour filtrer la liste :
   * - organizationId explicite (query) -> prioritaire (déjà validé par OrganizationGuard)
   * - SUPER_ADMIN sans organizationId   -> undefined (il voit tout)
   * - membre d'une organisation avec un rôle autorisé -> son organisation active
   * - sinon -> undefined (liste personnelle du compte)
   */
  private resolveOrganizationId(req: any, organizationId?: string): string | undefined {
    if (organizationId) return organizationId;
    if (req?.account?.platformRole === PlatformRole.SUPER_ADMIN) return undefined;
    const ids: string[] = req?.organizationIds ?? [];
    return ids.length === 1 ? ids[0] : undefined;
  }

  @Get()
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [
      OrganizationRole.OWNER,
      OrganizationRole.ADMIN,
      OrganizationRole.MANAGER,
    ],
    organizationScopeOptional: true,
  })
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Coupons list',
    description: 'Super admins can fetch all coupons. Organization members can fetch coupons from their active organization.',
  })
  @ApiQuery({ name: 'organizationId', required: false, type: String })
  // @ApiResponse({ type: [CouponAccountDTO] })
  async all(
    @Query() query?: TournoiScopedQueryDTO,
    @Query('organizationId') organizationIdParam?: string,
    @Req() req?: any,
  ): Promise<PaginatedResult<Coupon>> {
    const organizationId = this.resolveOrganizationId(req, organizationIdParam);
    if (organizationId) {
      const organizationCoupons = await this.couponService.fetchByOrganization(
        organizationId,
        query,
      );
      return mapPaginated(organizationCoupons, (coupon) =>
        CouponFactory.getCoupon(coupon),
      );
    }
    const accountId = req.account.platformRole === PlatformRole.SUPER_ADMIN
      ? undefined
      : req.account.id;
    const coupons = await this.couponService.fetchAll(query, accountId);
    return mapPaginated(coupons, (coupon) => CouponFactory.getCoupon(coupon));
  }

  @Get('organization/:organizationId')
  @UseGuards(OrganizationGuard)
  @RequireRole({
    organizationRole: [
      OrganizationRole.OWNER,
      OrganizationRole.ADMIN,
      OrganizationRole.MANAGER,
    ],
  })
  async byOrganization(
    @Param('organizationId') organizationId: string,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Coupon>> {
    const coupons = await this.couponService.fetchByOrganization(organizationId, query);
    return mapPaginated(coupons, (coupon) => CouponFactory.getCoupon(coupon));
  }


  @Get('mine')
  @ApiOperation({ summary: 'Coupons de l’utilisateur connecté' })
  async mine(
    @Req() req: any,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Coupon>> {
    const coupons = await this.couponService.fetchAll(query, req.account.id);
    return mapPaginated(coupons, (coupon) => CouponFactory.getCoupon(coupon));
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
    const accountId = req.account.platformRole === PlatformRole.SUPER_ADMIN
      ? undefined
      : req.account.id;
    const coupons = await this.couponService.getPendingCoupons(accountId, tournoiId);
    return coupons?.map((coupon) => CouponFactory.getCoupon(coupon));
  }


  @Get('search')
  async search(@Query() param: Coupon, @Req() req?: any): Promise<Coupon> {
    if (param) {
      const accountId = req.account.platformRole === PlatformRole.SUPER_ADMIN
        ? undefined
        : req.account.id;
      return CouponFactory.getCoupon(await this.couponService.search(param, accountId));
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
    const accountId = req.account.platformRole === PlatformRole.SUPER_ADMIN
      ? undefined
      : req.account.id;
    return CouponFactory.getCoupon(await this.couponService.fetchOne(id, accountId));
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