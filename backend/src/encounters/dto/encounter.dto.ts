import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    ArrayUnique,
    IsArray,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Length,
    Max,
    Min,
    ValidateNested,
} from 'class-validator';
import { encounter_status } from '../../../generated/prisma/client';

export class CreateEncounterDto {
    @IsUUID()
    tournament_id!: string;

    @IsString()
    @Length(1, 15)
    stage!: string;

    @IsInt()
    @Min(1)
    @Max(15)
    max_matches!: number;

    @IsOptional()
    @IsUUID()
    next_encounter_id?: string;

    @IsArray()
    @ArrayMinSize(2)
    @ArrayMaxSize(2)
    @ArrayUnique()
    @IsUUID(undefined, { each: true })
    participant_application_ids!: string[];
}

export class PlayerStatInputDto {
    @IsUUID()
    user_id!: string;

    @IsInt()
    @Min(0)
    kills!: number;

    @IsInt()
    @Min(0)
    deaths!: number;

    @IsInt()
    @Min(0)
    assists!: number;
}

export class RecordMatchResultDto {
    @IsString()
    @Length(1, 100)
    match_game_id!: string;

    @IsInt()
    @Min(1)
    @Max(15)
    map_order!: number;

    @IsUUID()
    winner_tournament_application_id!: string;

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => PlayerStatInputDto)
    player_stats?: PlayerStatInputDto[];
}

export class FindEncountersQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page: number = 1;

    @IsOptional()
    @IsUUID()
    tournament_id?: string;

    @IsOptional()
    @IsEnum(encounter_status)
    status?: encounter_status;

    @IsOptional()
    @IsString()
    @Length(1, 15)
    stage?: string;
}

export class PlayerAnalyticsQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    min_matches: number = 1;
}

export interface GetEncountersQuery {
  tournament_id?: string;
  status?: encounter_status;
  stage?: string;
  sortBy?: 'stage' | 'max_matches' | 'status' | 'id';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}