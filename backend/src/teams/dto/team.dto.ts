import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

export class CreateTeamDto {
  @IsUUID()
  captain_id!: string;

  @IsString()
  @Length(3, 20)
  name!: string;

  @IsOptional()
  @IsUrl()
  avatar_url?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_team_players?: number;
}

export class UpdateTeamDto {
  @IsDateString()
  updated_at!: string;

  @IsOptional()
  @IsString()
  @Length(3, 20)
  name?: string;

  @IsOptional()
  @IsUrl()
  avatar_url?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_team_players?: number;
}

export class AddTeamMemberDto {
  @IsUUID()
  user_id!: string;
}

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}

export class FindTeamsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;
}

export class TeamActivityQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  min_applications: number = 1;
}
