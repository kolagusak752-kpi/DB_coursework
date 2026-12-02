import { Module } from '@nestjs/common';
import { EncountersService } from './encounters.service';
import { EncountersController } from './encounters.controller';
import { EncountersRepository } from './encounters.repository';

@Module({
  providers: [EncountersService, EncountersRepository],
  controllers: [EncountersController]
})
export class EncountersModule {}
