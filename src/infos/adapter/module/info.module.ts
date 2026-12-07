import { Module } from '@nestjs/common';
import { IInfoService } from '../../../infos/app/module';
import { InfoService } from './info.service';
import { InfoController } from './info.controller';
import { InfoRepositoryModule } from '../../../infos/framework/database/info.repository.module';
import { UserRepositoryModule } from '../../../account/framework/database/user.repository.module';
import { AuthApiModule } from '../../../account/framework/API';
import { AdminAuthApiModule } from '../../../account/framework/API';
import { AdminRepositoryModule } from '../../../account/framework/database/admin.repository.module';
import { CloudinaryModule } from '../../../shared/infrastructure/cloudinary/cloudinary.module';
import { InfoOrganizationGuard } from '../guard/info-organization.guard';


@Module({
  imports: [
    InfoRepositoryModule, 
    UserRepositoryModule, 
    AuthApiModule,
    AdminRepositoryModule, 
    AdminAuthApiModule,
    CloudinaryModule,
  ],
  controllers: [InfoController],
  providers: [
    { provide: IInfoService, useClass: InfoService },
    InfoOrganizationGuard,
  ],
  exports: [IInfoService, InfoRepositoryModule],
})
export class InfoModule {}
