import { Module } from '@nestjs/common';
import { CommandModule } from 'nestjs-command';
import { SeedService } from './seed.service';
import { SeedCommand } from './seed.command';
import { SeedController } from './seed.controller';

@Module({
  imports: [CommandModule],
  controllers: [SeedController],
  providers: [SeedService, SeedCommand],
  exports: [SeedService, SeedCommand],
})
export class SeedsModule {}
