import { PrismaService } from '../../src/prisma/prisma.service';

export async function resetDb(prisma: PrismaService) {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "User", "Team", "Tournament", "Encounter", "Subscription", "TournamentReview" RESTART IDENTITY CASCADE;`,
  );
}