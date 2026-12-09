-- AlterTable
ALTER TABLE "OwnPost" ADD COLUMN     "isQuotePost" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "patternReason" TEXT;

-- AlterTable
ALTER TABLE "ThreadsAccount" ADD COLUMN     "insightsSyncedAt" TIMESTAMP(3),
ADD COLUMN     "lastSyncError" TEXT,
ADD COLUMN     "postsImportedAt" TIMESTAMP(3);
