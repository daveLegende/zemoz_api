import {
    Controller,
    BadRequestException,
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
  } from '@nestjs/common';
  import {
    ApiTags,
    ApiOperation,
    ApiBody,
    ApiResponse,
    ApiParam,
    ApiQuery,
    ApiConsumes,
    ApiBearerAuth,
  } from '@nestjs/swagger';
  import { FileInterceptor } from '@nestjs/platform-express';
  import { memoryStorage } from 'multer';
  import { Express } from 'express';
  import { IDParamDTO } from '../../../_shared/adapter/dto';
  import { BaseConfig } from '../../../_shared/config/base.config';
import { IInfoController, IInfoService } from '../../../infos/app/module';
import { InfoFactory } from '../info.factory';
import { Info } from '../../../infos/domain';
import { DocInfoOutputDto, InfoAccountDto, UpdateInfoDTO } from '../dto';
import { AccountGuard } from '../../../account/adapter/guard/account.guard';
import { InfoOrganizationGuard } from '../guard/info-organization.guard';
import { PaginationQueryDTO } from '../../../_shared/adapter/dto';
import { PaginatedResult, mapPaginated } from '../../../_shared/domain/pagination';
  
  @ApiTags('infos management')
  @Controller('infos')
  export class InfoController implements IInfoController {
    constructor(private readonly infoService: IInfoService) {}
  
    @Get()
    // @HasPermission(AccessEnum.CAN_SHOW_USER_LIST)
    @ApiConsumes('multipart/form-data', 'application/json')
    @ApiOperation({
      summary: 'Infos list',
      description: 'Fetch all Infos in the DB',
    })
    // @ApiResponse({ type: [InfoAccountDTO] })
    async all(@Query() query?: PaginationQueryDTO): Promise<PaginatedResult<Info>> {
      const infos = await this.infoService.fetchAll(query);
      return mapPaginated(infos, (info) => InfoFactory.getInfo(info));
    }


    
    @Get('search')
    async search(@Query() param: Info): Promise<Info> {
      if (param) {
        return InfoFactory.getInfo(await this.infoService.search(param));
      }
    }
    
    @Get(':id')
    // @HasPermission(AccessEnum.CAN_SHOW_USER)
    @ApiOperation({
      summary: 'One Info',
      description: 'Fetch user account by ID',
    })
    @ApiParam({
      type: String,
      name: 'id',
      description: 'ID of the needed account',
    })
    @ApiResponse({ type: DocInfoOutputDto })
    async show(@Param() { id }: IDParamDTO): Promise<Info> {
      return InfoFactory.getInfo(await this.infoService.fetchOne(id));
    }
  
    /**
     *
     * @method POST
     */
    
    @ApiBearerAuth()
    @UseGuards(AccountGuard, InfoOrganizationGuard)
    @Post()
    // @ApiBearerAuth()
    // @UseGuards(UserGuard)
    @UseInterceptors(
      FileInterceptor('image', {
        storage: memoryStorage(),
        fileFilter: BaseConfig.imageFileFilter,
      }),
    )
    @ApiConsumes('multipart/form-data', 'application/json')
    @ApiOperation({
      summary: 'Create Info',
    })
    @ApiBody({ type: InfoAccountDto })
    @ApiQuery({
      name: 'tournoiId',
      required: false,
      description: 'À fournir pour les requêtes multipart/form-data; également requis dans le corps.',
    })
    async create(
      @Body() data: InfoAccountDto,
      @UploadedFile() file: Express.Multer.File,
      @Query('tournoiId') tournoiId?: string,
    ): Promise<Info> {
      if (tournoiId && tournoiId !== data.tournoiId) {
        throw new BadRequestException('Le tournoi de la query doit correspondre à celui du corps');
      }
      const info = await this.infoService.add(data, file);
      if (info) return InfoFactory.getInfo(info);
    }
  
    /**
     * @method PATCH
     */
    @ApiBearerAuth()
    @UseGuards(AccountGuard, InfoOrganizationGuard)
    @Patch()
    // @HasPermission(AccessEnum.CAN_UPDATE_USER)
    @UseInterceptors(
      FileInterceptor('image', {
        storage: memoryStorage(),
        fileFilter: BaseConfig.imageFileFilter,
      }),
    )
    @ApiConsumes('multipart/form-data', 'application/json')
    @ApiOperation({ summary: 'Update user account' })
    @ApiBody({ type: UpdateInfoDTO })
    @ApiQuery({
      name: 'id',
      required: false,
      description: 'À fournir pour les requêtes multipart/form-data; également requis dans le corps.',
    })
    @ApiResponse({ type: DocInfoOutputDto })
    async update(
      @Body() data: UpdateInfoDTO,
      @UploadedFile() file: Express.Multer.File,
      @Query('id') infoId?: string,
    ): Promise<Info> {
      if (infoId && infoId !== data.id) {
        throw new BadRequestException('L’identifiant de la query doit correspondre à celui du corps');
      }
      return InfoFactory.getInfo(await this.infoService.edit(data, file));
    }
  
    @Patch('state/:id')
    // @HasPermission(AccessEnum.CAN_SET_USER_STATE)
    @ApiOperation({ summary: 'Set user account state' })
    @ApiParam({ type: String, name: 'id', description: 'ID of the user' })
    @ApiResponse({ type: Boolean })
    async setState(@Param() { id }: IDParamDTO): Promise<boolean> {
      return await this.infoService.setState(id);
    }
  
    /**
     * @method DELETE
     */
    @ApiBearerAuth()
    @UseGuards(AccountGuard, InfoOrganizationGuard)
    @Delete(':id')
    // @HasPermission(AccessEnum.CAN_DELETE_USER)
    @ApiOperation({ summary: 'Remove Account' })
    @ApiParam({
      type: String,
      name: 'id',
      description: 'ID of the user to delete',
    })
    @ApiResponse({ type: Boolean })
    remove(@Param() { id }: IDParamDTO): Promise<boolean> {
      return this.infoService.remove(id);
    }
  }
  