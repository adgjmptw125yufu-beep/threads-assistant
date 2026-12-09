-- AlterTable
ALTER TABLE "CompetitorAccount" ADD COLUMN     "lookupError" TEXT,
ADD COLUMN     "recentPosts" JSONB,
ADD COLUMN     "recentPostsFetchedAt" TIMESTAMP(3),
ADD COLUMN     "searchHits" JSONB;

-- AlterTable
ALTER TABLE "CompetitorResearch" ADD COLUMN     "candidatesFetchedAt" TIMESTAMP(3),
ADD COLUMN     "searchSummary" JSONB;
