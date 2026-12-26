-- AlterTable
ALTER TABLE "PaidVote" ADD COLUMN     "bonus" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "refunded" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "remindedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "bonusBalance" INTEGER NOT NULL DEFAULT 0;

