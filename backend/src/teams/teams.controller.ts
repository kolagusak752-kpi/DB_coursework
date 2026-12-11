import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  AddTeamMemberDto,
  CreateTeamDto,
  FindTeamsQueryDto,
  PaginationQueryDto,
  TeamActivityQueryDto,
  UpdateTeamDto,
} from './dto/team.dto';
import { TeamsService } from './teams.service';

@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post('create')
  createTeam(@Body() dto: CreateTeamDto) {
    return this.teamsService.createTeam(dto);
  }

  @Get()
  findTeams(@Query() query: FindTeamsQueryDto) {
    return this.teamsService.findTeams(query);
  }

  @Get('analytics/activity')
  getActivityAnalytics(@Query() query: TeamActivityQueryDto) {
    return this.teamsService.getActivityAnalytics(query.min_applications);
  }

  @Get(':teamId/members')
  findTeamMembers(
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.teamsService.findTeamMembers(teamId, query);
  }

  @Patch(':teamId')
  updateTeam(
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Body() dto: UpdateTeamDto,
  ) {
    return this.teamsService.updateTeam(teamId, dto);
  }

  @Post(':teamId/members')
  addMember(
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Body() dto: AddTeamMemberDto,
  ) {
    return this.teamsService.addMember(teamId, dto);
  }

  @Delete(':teamId/members/:userId')
  removeMember(
    @Param('teamId', ParseUUIDPipe) teamId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.teamsService.removeMember(teamId, userId);
  }

  @Delete(':teamId')
  disbandTeam(@Param('teamId', ParseUUIDPipe) teamId: string) {
    return this.teamsService.disbandTeam(teamId);
  }
}
