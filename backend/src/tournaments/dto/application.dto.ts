import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
} from 'class-validator';

export class CreateTournamentApplicationDto {
  @IsUUID()
  tournament_id!: string;

  @IsUUID()
  team_id!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID()
  member_ids!: string[];
}