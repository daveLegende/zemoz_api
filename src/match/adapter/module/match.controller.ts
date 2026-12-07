import {
  BadRequestException,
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
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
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
import { diskStorage } from 'multer';
import {
  IDParamDTO,
  TournoiScopedQueryDTO,
} from '../../../_shared/adapter/dto';
import { BaseConfig } from '../../../_shared/config/base.config';
import { IMatchController, IMatchService } from '../../../match/app/module';
import { Match, MatchState } from '../../../match/domain';
import { MatchFactory } from '../match.factory';
import {
  MatchAccoutDTO,
  MatchDocOutputDTO,
  UpdateMatchDTO,
  UpdateMatchPenaltyScoreDto,
  UpdateMatchPenaltyStateDto,
} from '../dto';
import { DocArbitreOutputDto } from '../../../arbitre/adapter/dto';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { Roles } from '../../../account/adapter/guard/require-role.decorator';
import { PlatformRole } from '../../../account/domain/account.enum';
import { MatchEventFactory } from '../../../matchEvents/adapter/match.events.factory';
import { MatchEvent } from '../../../matchEvents/domain';
import {
  PaginatedResult,
  mapPaginated,
} from '../../../_shared/domain/pagination';

@ApiTags('matchs management')
@Controller('matchs')
export class MatchController implements IMatchController {
  constructor(private readonly matchService: IMatchService) {}

  @Get()
  // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'matchs list',
    description: 'Fetch all matchs in the DB',
  })
  // @ApiResponse({ type: [MatchAccountDTO] })
  async all(
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    const matchs = await this.matchService.fetchAll(query, query?.tournoiId);
    return mapPaginated(matchs, (match) => MatchFactory.getMatch(match));
  }

  @Get('en-cours')
  @ApiOperation({ summary: 'List ongoing matches' })
  async ongoing(
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    const matchs = await this.matchService.fetchByState(
      MatchState.EN_COURS,
      query,
      query?.tournoiId,
    );
    return mapPaginated(matchs, (match) => MatchFactory.getMatch(match));
  }

  @Get('a-venir')
  @ApiOperation({ summary: 'List upcoming matches' })
  async upcoming(
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    const matchs = await this.matchService.fetchByState(
      MatchState.A_VENIR,
      query,
      query?.tournoiId,
    );
    return mapPaginated(matchs, (match) => MatchFactory.getMatch(match));
  }

  @Get('termines')
  @ApiOperation({ summary: 'List completed matches' })
  async completed(
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    const matchs = await this.matchService.fetchByState(
      MatchState.TERMINER,
      query,
      query?.tournoiId,
    );
    return mapPaginated(matchs, (match) => MatchFactory.getMatch(match));
  }

  @Get('tournoi/:tournoiId')
  @ApiOperation({ summary: 'List matches for a tournament' })
  @ApiParam({ type: String, name: 'tournoiId', description: 'Tournament ID' })
  async allByTournoi(
    @Param('tournoiId') tournoiId: string,
    @Query() query?: TournoiScopedQueryDTO,
  ): Promise<PaginatedResult<Match>> {
    const matchs = await this.matchService.fetchAll(query, tournoiId);
    return mapPaginated(matchs, (match) => MatchFactory.getMatch(match));
  }

  @Get('events/:id')
  @ApiOperation({
    summary: 'Fetch Events of one match',
    description: 'Fetch match events by ID',
  })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the needed account',
  })
  // @ApiResponse({ type: MatchDocOutputDTO })
  async fetchMatchEvents(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<MatchEvent[]> {
    const events = await this.matchService.fetchMatchEvents(id, tournoiId);

    return events?.map((event) => MatchEventFactory.getMatch(event));
  }

  @Get('search')
  async search(@Query() param: Match): Promise<Match> {
    if (param) {
      const match = new Match();
      return MatchFactory.getMatch(await this.matchService.search(match));
    }
  }

  @Get(':id')
  // @HasPermission(AccessEnum.CAN_SHOW_USER)
  @ApiOperation({
    summary: 'One match',
    description: 'Fetch match account by ID',
  })
  @ApiParam({
    type: String,
    name: 'id',
    description: 'ID of the needed account',
  })
  @ApiResponse({ type: MatchDocOutputDTO })
  async show(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<Match> {
    return MatchFactory.getMatch(
      await this.matchService.fetchOne(id, tournoiId),
    );
  }

  /**
   *
   * @method POST
   */

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @Post()
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Create match',
  })
  @ApiBody({ type: MatchAccoutDTO })
  @ApiResponse({ type: DocArbitreOutputDto })
  async create(@Body() data: MatchAccoutDTO): Promise<Match> {
    // data.logo = file?.filename;
    console.log('creation de match');

    const match = await this.matchService.add(data, data.tournoiId);
    if (match) return MatchFactory.getMatch(match);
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
    FileInterceptor('avatar', {
      storage: diskStorage({
        destination: BaseConfig.setFilePath,
        filename: BaseConfig.editFileName,
      }),
      fileFilter: BaseConfig.fileFilter,
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Update match account' })
  @ApiBody({ type: UpdateMatchDTO })
  @ApiResponse({ type: MatchDocOutputDTO })
  async update(@Body() data: UpdateMatchDTO): Promise<Match> {
    return MatchFactory.getMatch(
      await this.matchService.edit(data, data.tournoiId),
    );
  }

  @Patch('state/:id')
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
  @ApiOperation({ summary: 'Set match account state' })
  @ApiParam({ type: String, name: 'id', description: 'ID of the match' })
  @ApiResponse({ type: Boolean })
  async setState(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<boolean> {
    return await this.matchService.setState(id, tournoiId);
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
    description: 'ID of the match to delete',
  })
  @ApiResponse({ type: Boolean })
  remove(
    @Param() { id }: IDParamDTO,
    @Query('tournoiId') tournoiId?: string,
  ): Promise<boolean> {
    return this.matchService.remove(id, tournoiId);
  }

  @Patch(':id/penalty-scores')
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true }))
  async updatePenaltyScoresWithParam(
    @Param('id') id: string,
    @Body() data: UpdateMatchPenaltyScoreDto,
  ) {
    if (id !== data.id) {
      throw new BadRequestException(
        "L'identifiant du match dans l'URL doit correspondre à celui du corps.",
      );
    }
    return await this.matchService.updatePenaltyScores(data);
  }

  @Patch(':id/tir-aux-buts')
  @UseGuards(AccountGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true }))
  async activateTirAuxButs(
    @Param('id') id: string,
    @Body() data: UpdateMatchPenaltyStateDto,
  ) {
    if (id !== data.id) {
      throw new BadRequestException(
        "L'identifiant du match dans l'URL doit correspondre à celui du corps.",
      );
    }
    return await this.matchService.updateTirAuxButsStatus(data);
  }

  // @Post('upload-logo/:id')
  // @UseInterceptors(
  //   FileInterceptor('file', {
  //     storage: multer.memoryStorage(),
  //   }),
  // )
  // async uploadLogo(
  //   @Param('id') id: string,
  //   @UploadedFile() file: Express.Multer.File,
  // ) {
  //   return this.matchService.uploadLogo(id, file);
  // }
}
