/*
  Warnings:

  - A unique constraint covering the columns `[team_member_id,role]` on the table `team_member_role` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "team" ADD COLUMN     "deleted_at" TIMESTAMP(6),
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "team_member_role_team_member_id_role_key" ON "team_member_role"("team_member_id", "role");
