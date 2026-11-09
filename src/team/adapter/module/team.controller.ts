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
    UseInterceptors,
    UploadedFile,
    Req,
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
  import { FileInterceptor } from '@nestjs/platform-express';
  import { memoryStorage } from 'multer';
  import { Express } from 'express';
  import { IDParamDTO, TournoiScopedQueryDTO } from '../../../_shared/adapter/dto';
  import { BaseConfig } from '../../../_shared/config/base.config';
import { UpdateTeamDTO } from '../dto';
import { Team } from '../../domain';
import { RegisterAccoutDTO, DocUserOutputDTO } from '../../../account/adapter/dto';
import { TeamFactory } from '../team.factory';
import { ITeamController, ITeamService } from '../../app/module';
import { TeamAccoutDTO } from '../dto';
import { DocTeamOutputDTO } from '../dto/doc.team.dto';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { Roles } from '../../../account/adapter/guard/require-role.decorator';
import { PlatformRole } from '../../../account/domain/account.enum';
import { PaginatedResult, mapPaginated } from '../../../_shared/domain/pagination';
import { CompetitionService } from '../../../competition/competition.service';
  
@ApiTags('teams management')
@Controller('teams')
export class TeamController implements ITeamController {
  constructor(
    private readonly teamService: ITeamService,
    private readonly competitionService: CompetitionService,
  ) {}

  @Get()
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Teams list',
    description: 'Fetch all Teams in the DB',
  })
  // @ApiResponse({ type: [TeamAccountDTO] })
  async all(@Query() query?: TournoiScopedQueryDTO): Promise<PaginatedResult<Team>> {
    const teams = await this.teamService.fetchAll(query, query?.tournoiId);
    return mapPaginated(teams, (team) => TeamFactory.getTeam(team));
  }

  @Get('tournoi/:tournoiId')
  @ApiOperation({ summary: 'List teams for a tournament' })
  @ApiParam({ type: String, name: 'tournoiId', description: 'Tournament ID' })
  async allByTournoi(
    @Param('tournoiId') tournoiId: string,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Team>> {
    const teams = await this.teamService.fetchAll(query, tournoiId);
    return mapPaginated(teams, (team) => TeamFactory.getTeam(team));
  }


  @Get('search')
  async search(@Query() param: TeamAccoutDTO): Promise<Team> {
    if (param) {
      return TeamFactory.getTeam(await this.teamService.search(param));
    }
  }

  @Get(':id')
  // @HasPermission(AccessEnum.CAN_SHOW_USER)
  @ApiOperation({
    summary: 'One Team',
    description: 'Fetch user account by ID',
  })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the needed account',
  })
  @ApiResponse({ type: DocTeamOutputDTO })
  async show(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<Team> {
    return TeamFactory.getTeam(await this.teamService.fetchOne(id, tournoiId));
  }

  /**
   *
   * @method POST
   */
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @Post()
  // @HasPermission(AccessEnum.CAN_CREATE_USER)
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(), // <= stocke en mémoire pour Cloudinary
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Create Team',
  })
  @ApiBody({ type: RegisterAccoutDTO })
  @ApiResponse({ type: DocUserOutputDTO })
  async create(
    @Body() data: TeamAccoutDTO,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<Team> {
    const team = await this.teamService.add(data, file, data.tournoiId);
    if (team) return TeamFactory.getTeam(team);
  }

  /**
   * @method PATCH
   */
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @Patch()
  // @HasPermission(AccessEnum.CAN_UPDATE_USER)
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(), // <= stocke en mémoire pour Cloudinary
      fileFilter: BaseConfig.imageFileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Update user account' })
  @ApiBody({ type: UpdateTeamDTO })
  @ApiResponse({ type: DocTeamOutputDTO })
  async update(
    @Body() data: UpdateTeamDTO,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<Team> {
    return TeamFactory.getTeam(await this.teamService.edit(data, file, data.tournoiId));
  }

  @Patch('state/:id')
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
  @ApiOperation({ summary: 'Set user account state' })
  @ApiParam({ type: String, name: 'id', description: 'ID of the user' })
  @ApiResponse({ type: Boolean })
  async setState(
    @Param() { id }: IDParamDTO,
    @Req() request: any,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<boolean> {
    void tournoiId;
    return await this.competitionService.toggleTeamSuspension(
      id,
      request.account,
    );
  }

  /**
   * @method DELETE
   */
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @Delete(':id')
  // @HasPermission(AccessEnum.CAN_DELETE_USER)
  @ApiOperation({ summary: 'Remove Account' })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the user to delete',
  })
  @ApiResponse({ type: Boolean })
  remove(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<boolean> {
    return this.teamService.remove(id, tournoiId);
  }
}
