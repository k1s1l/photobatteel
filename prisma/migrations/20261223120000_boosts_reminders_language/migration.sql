-- AlterTable
ALTER TABLE "BotSettings" ADD COLUMN     "boostVotes" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "earlyReminderMinutes" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "Duel" ADD COLUMN     "earlyRemindedStage" INTEGER,
ADD COLUMN     "overtimes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BoostReward" (
    "boostId" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "votes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoostReward_pkey" PRIMARY KEY ("boostId")
);

-- CreateIndex
CREATE INDEX "BoostReward_userId_idx" ON "BoostReward"("userId");

-- AddForeignKey
ALTER TABLE "BoostReward" ADD CONSTRAINT "BoostReward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The bot speaks the channel's language (DEFAULT_LANGUAGE) unless a user picked one with /language
UPDATE "User" SET "languageCode" = '' WHERE "id" NOT IN (SELECT "userId" FROM "ActivityLog" WHERE "action" = 'LANGUAGE_CHANGED' AND "userId" IS NOT NULL);
