import { Module } from '@nestjs/common';
import { ForgotPassService } from './fgp.service';
import { ForgotPassController } from './fgp.controller';
import { UserRepositoryModule } from '../../../account/framework/database/user.repository.module';
import { AuthApiModule } from '../../../account/framework/API';
import { AdminAuthApiModule } from '../../../account/framework/API';
import { AdminRepositoryModule } from '../../../account/framework/database/admin.repository.module';
import { IForgotPassService } from '../../../forgotpass/app/module';
import { ForgotPassRepositoryModule } from '../../../forgotpass/framework/database/fgp.repository.module';


@Module({
  imports: [
    ForgotPassRepositoryModule, 
    UserRepositoryModule, 
    AuthApiModule,
    AdminRepositoryModule, 
    AdminAuthApiModule,
  ],
  controllers: [ForgotPassController],
  providers: [{ provide: IForgotPassService, useClass: ForgotPassService }],
  exports: [IForgotPassService, ForgotPassRepositoryModule],
})
export class ForgotPassModule {}
