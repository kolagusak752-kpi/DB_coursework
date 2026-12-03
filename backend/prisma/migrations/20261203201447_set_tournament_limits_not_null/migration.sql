/*
  Warnings:

  - Made the column `max_teams` on table `tournament` required. This step will fail if there are existing NULL values in that column.
  - Made the column `min_teams` on table `tournament` required. This step will fail if there are existing NULL values in that column.
  - Made the column `max_team_players` on table `tournament` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "tournament" ALTER COLUMN "max_teams" SET NOT NULL,
ALTER COLUMN "min_teams" SET NOT NULL,
ALTER COLUMN "max_team_players" SET NOT NULL;
