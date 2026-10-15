import { Injectable } from '@nestjs/common';
import { Command } from 'nestjs-command';
import { SeedService } from './seed.service';

@Injectable()
export class SeedCommand {
  constructor(private readonly seedService: SeedService) {}

  @Command({
    command: 'seed:database',
    describe: 'Resets database and seeds 3 organizations, 4 tournaments with 32 teams each, users, tickets, bets, and match events.',
  })
  async seed() {
    console.log('Running CLI Seed Command...');
    await this.seedService.seedDatabase();
    console.log('CLI Seed Command completed successfully.');
  }
}
