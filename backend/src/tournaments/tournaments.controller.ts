import {
  Body,
  Query,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Delete,
  Get
} from '@nestjs/common';
import { TournamentsService } from './tournaments.service';
import { CreateTournamentApplicationDto, GetTournamentApplicationsQueryDto } from './dto/application.dto';
import { GetTournamentsQueryDto } from './dto/tournament.dto';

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

  @Get()
  getTournaments(@Query() query: GetTournamentsQueryDto) {
    return this.tournamentsService.getTournaments(query);
  }

  @Get('analytics')
  getAnalytics() {
    return this.tournamentsService.getAnalytics();
  }

  @Get(':tournamentId')
  getTournamentById(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
  ) {
    return this.tournamentsService.getTournamentById(tournamentId);
  }

  @Get(':tournamentId/applications')
  getTournamentApplications(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Query() query: GetTournamentApplicationsQueryDto,
  ) {
    return this.tournamentsService.getTournamentApplications(
      tournamentId,
      query,
    );
  }
}