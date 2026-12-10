import {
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
