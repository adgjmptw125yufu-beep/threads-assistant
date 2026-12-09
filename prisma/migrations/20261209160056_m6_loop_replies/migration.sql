-- AlterTable
ALTER TABLE "OwnPost" ADD COLUMN     "draftId" TEXT,
ADD COLUMN     "replies" JSONB,
ADD COLUMN     "repliesFetchedAt" TIMESTAMP(3),
ADD COLUMN     "replySummary" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "OwnPost_draftId_key" ON "OwnPost"("draftId");

-- AddForeignKey
ALTER TABLE "OwnPost" ADD CONSTRAINT "OwnPost_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "PostDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

