import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { TournamentsService } from './tournaments.service';
import { CreateTournamentApplicationDto } from './dto/application.dto';

@Controller('tournaments')
export class TournamentsController {
  constructor(private readonly tournamentsService: TournamentsService) {}

  @Post('applications')
  createApplication(@Body() dto: CreateTournamentApplicationDto) {
    return this.tournamentsService.createApplication(dto);
  }

  @Patch(':tournamentId/applications/:applicationId/approve')
  approveApplication(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.tournamentsService.approveApplication(
      tournamentId,
      applicationId,
    );
  }
}