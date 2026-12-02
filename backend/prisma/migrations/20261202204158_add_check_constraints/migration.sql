ALTER TABLE "tournament"
  ADD CONSTRAINT "chk_tournament_teams_bounds" CHECK ("min_teams" >= 2 AND "max_teams" >= "min_teams"),
  ADD CONSTRAINT "chk_tournament_players_bounds" CHECK ("min_team_players" >= 1 AND "max_team_players" >= "min_team_players"),
  ADD CONSTRAINT "chk_tournament_prize_pool" CHECK ("prize_pool" >= 0);

ALTER TABLE "tournament_review"
  ADD CONSTRAINT "chk_tournament_review_rating" CHECK ("rating" BETWEEN 0 AND 5);


ALTER TABLE "player_statistic"
  ADD CONSTRAINT "chk_player_statistic_non_negative" CHECK ("kills" >= 0 AND "deaths" >= 0 AND "assists" >= 0);


ALTER TABLE "match"
  ADD CONSTRAINT "chk_match_map_order" CHECK ("map_order" >= 1);


ALTER TABLE "encounter"
  ADD CONSTRAINT "chk_encounter_max_matches" CHECK ("max_matches" >= 1),
  ADD CONSTRAINT "chk_encounter_no_self_loop" CHECK ("next_encounter_id" != "id");


ALTER TABLE "team"
  ADD CONSTRAINT "chk_team_max_players" CHECK ("max_team_players" >= 1);
