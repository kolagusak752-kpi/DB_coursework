-- CreateIndex
CREATE INDEX "encounter_tournament_id_status_idx" ON "encounter"("tournament_id", "status");

-- CreateIndex
CREATE INDEX "game_account_game_id_idx" ON "game_account"("game_id");

-- CreateIndex
CREATE INDEX "team_member_team_id_status_idx" ON "team_member"("team_id", "status");

-- CreateIndex
CREATE INDEX "tournament_organizer_id_idx" ON "tournament"("organizer_id");

-- CreateIndex
CREATE INDEX "tournament_review_tournament_id_idx" ON "tournament_review"("tournament_id");

-- CreateIndex
CREATE INDEX "user_status_idx" ON "user"("status");
