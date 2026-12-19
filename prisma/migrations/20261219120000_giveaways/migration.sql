-- CreateEnum
CREATE TYPE "GiveawayStatus" AS ENUM ('ACTIVE', 'DRAWN', 'CANCELLED');

-- CreateTable
CREATE TABLE "Giveaway" (
    "id" SERIAL NOT NULL,
    "prize" TEXT NOT NULL,
    "friendsNeeded" INTEGER NOT NULL DEFAULT 5,
    "subscriberGoal" INTEGER,
    "status" "GiveawayStatus" NOT NULL DEFAULT 'ACTIVE',
    "postMessageId" INTEGER,
    "goalReachedAt" TIMESTAMP(3),
    "winnerId" INTEGER,
    "skippedIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drawnAt" TIMESTAMP(3),

    CONSTRAINT "Giveaway_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Giveaway_status_idx" ON "Giveaway"("status");
