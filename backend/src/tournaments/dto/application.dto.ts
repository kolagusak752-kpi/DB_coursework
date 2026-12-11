import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { tournament_participant_status } from '../../../generated/prisma/client';
export class CreateTournamentApplicationDto {
  @IsUUID()
  tournament_id!: string;

  @IsUUID()
  team_id!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  member_ids!: string[];
}

export class GetTournamentApplicationsQueryDto {
  @IsOptional()
  @IsEnum(tournament_participant_status)
  status?: tournament_participant_status;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}