import {IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, min} from "class-validator"
export class CreateTournamentDto {
    @IsUUID()
    game_id!: string

    @IsUUID()
    organizer_id!: string

    @IsOptional()
    @IsDateString()
    start_at?: string

    @IsString()
    @Length(3, 30)
    name!: string

    @IsOptional()
    @IsNumber()
    @Min(0)
    prize_pool?: number

    @IsOptional()
    @IsString()
    @MaxLength(15)
    currency?: string

    @IsInt()
    @Min(2)
    @Max(128)
    min_teams!: number

    @IsInt()
    @Min(2)
    @Max(128)
    max_teams!: number

    @IsInt()
    @Min(1)
    @Max(20)
    min_team_players!: number

    @IsInt()
    @Min(1)
    @Max(20)
    max_team_players!: number


}