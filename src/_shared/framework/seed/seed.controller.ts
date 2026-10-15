import { Controller, Post, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SeedService } from './seed.service';

@ApiTags('Database Seed')
@Controller('seed')
export class SeedController {
  constructor(private readonly seedService: SeedService) {}

  @Post()
  @ApiOperation({ summary: 'Réinitialise et alimente la base de données' })
  async seedPost() {
    return this.seedService.seedDatabase();
  }

  @Get()
  @ApiOperation({ summary: 'Réinitialise et alimente la base de données (GET)' })
  async seedGet() {
    return this.seedService.seedDatabase();
  }
}
