import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Delete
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

  @Delete('applications/:applicationId')
  withdrawApplication(
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.tournamentsService.withdrawApplication(applicationId);
  }

  @Patch('/applications/:applicationId/approve')
  approveApplication(
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
  ) {
    return this.tournamentsService.approveApplication(
      applicationId,
    );
  }
  @Delete(':tournamentId')
  deleteTournament(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
  ) {
    return this.tournamentsService.deleteTournament(tournamentId);
  }
}