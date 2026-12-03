import { Body, Controller, Post } from '@nestjs/common';
import { TournamentsService } from './tournaments.service';
import { CreateTournamentApplicationDto } from './dto/application.dto';

@Controller('tournaments')
export class TournamentsController {
  constructor(private readonly tournamentsService: TournamentsService) {}

  @Post('applications')
  createApplication(@Body() dto: CreateTournamentApplicationDto) {
    return this.tournamentsService.createApplication(dto);
  }
}