import { PaginatedResult, PaginationQuery } from '../../../_shared/domain/pagination';
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/explicit-module-boundary-types */

import { IIDParamDTO } from 'app/dto';
import { Team } from '../../domain';
import { ICreateTeamDTO, IUpdateTeamDTO } from '../dto';

export abstract class ITeamController {
  abstract all(query?: PaginationQuery): Promise<PaginatedResult<Team>>;

  abstract show(param: IIDParamDTO): Promise<Team>;

  abstract create(data: ICreateTeamDTO, file?: any): Promise<Team>;

  abstract search(data: Partial<Team>, file?: any): Promise<Team>;

  abstract update(data: IUpdateTeamDTO, file?: any): Promise<Team>;

  abstract setState(
    param: IIDParamDTO,
    request: { account: { id: string; platformRole: string } },
    tournoiId?: string,
  ): Promise<boolean>;

  abstract remove(param: IIDParamDTO): Promise<boolean>;
}
