import { Module } from '@nestjs/common';
import { TournamentsService } from './tournaments.service';
import { TournamentsController } from './tournaments.controller';
import { TournamentsRepository } from './tournaments.repository';

@Module({
  providers: [TournamentsService, TournamentsRepository],
  controllers: [TournamentsController]
})
export class TournamentsModule {}
