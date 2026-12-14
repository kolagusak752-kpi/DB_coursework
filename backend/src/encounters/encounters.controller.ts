import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CreateEncounterDto, RecordMatchResultDto } from './dto/encounter.dto';
import type { GetEncountersQuery } from './dto/encounter.dto';
import { EncountersService } from './encounters.service';

@Controller('encounters')
export class EncountersController {
  constructor(private readonly encountersService: EncountersService) {}

  @Get()
  getEncounters(@Query() query: GetEncountersQuery) {
    return this.encountersService.getEncounters(query);
  }

  @Get('leaderboard/:tournamentId')
  getTournamentLeaderboard(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Query('minMatches') minMatches?: string,
  ) {
    return this.encountersService.getTournamentLeaderboard(
      tournamentId,
      minMatches ? Number(minMatches) : undefined,
    );
  }

  @Get(':id')
  getEncounterById(@Param('id', ParseUUIDPipe) id: string) {
    return this.encountersService.getEncounterById(id);
  }

  @Post()
  createEncounter(@Body() dto: CreateEncounterDto) {
    return this.encountersService.createEncounter(dto);
  }

  @Post(':id/matches')
  recordMatchResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordMatchResultDto,
  ) {
    return this.encountersService.recordMatchResult(id, dto);
  }

  @Delete(':id')
  deleteEncounter(@Param('id', ParseUUIDPipe) id: string) {
    return this.encountersService.deleteEncounter(id);
  }
}
