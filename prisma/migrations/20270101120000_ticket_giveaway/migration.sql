-- AlterTable
ALTER TABLE "Giveaway" ADD COLUMN     "chatId" BIGINT,
ADD COLUMN     "chatLink" TEXT,
ADD COLUMN     "tickets" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ticketsTotal" INTEGER,
ADD COLUMN     "winnerTickets" INTEGER,
ADD COLUMN     "winningTicket" INTEGER;
