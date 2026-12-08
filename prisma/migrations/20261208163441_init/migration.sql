-- CreateEnum
CREATE TYPE "FetchMode" AS ENUM ('api', 'manual');

-- CreateEnum
CREATE TYPE "PostPattern" AS ENUM ('hook', 'empathy', 'question', 'howto', 'story');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('draft', 'approved', 'scheduled', 'published', 'failed');

-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('scheduled', 'publishing', 'published', 'failed', 'canceled');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('api', 'manual');

-- CreateEnum
CREATE TYPE "AuthorKind" AS ENUM ('ai', 'user');

-- CreateEnum
CREATE TYPE "AssistMode" AS ENUM ('learning', 'quick');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Tokyo',
    "assistMode" "AssistMode" NOT NULL DEFAULT 'quick',
    "aiDailyLimit" INTEGER NOT NULL DEFAULT 100,
    "notifyEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThreadsAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "threadsUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT,
    "profilePictureUrl" TEXT,
    "biography" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "tokenCiphertext" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "tokenIssuedAt" TIMESTAMP(3) NOT NULL,
    "permissionExpiresAt" TIMESTAMP(3),
    "scopes" TEXT[],
    "fetchMode" "FetchMode" NOT NULL DEFAULT 'manual',
    "needsReauth" BOOLEAN NOT NULL DEFAULT false,
    "lastRefreshError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThreadsAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConceptProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "what" TEXT NOT NULL,
    "strengths" TEXT NOT NULL,
    "offer" TEXT,
    "tone" TEXT NOT NULL,
    "ngWords" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConceptProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiQuotaLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiQuotaLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiCache" (
    "key" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiCache_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CompetitorResearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "researchedOn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "targetDesc" TEXT NOT NULL,
    "keywords" TEXT[],
    "mode" "FetchMode" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompetitorResearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitorAccount" (
    "id" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "profileUrl" TEXT NOT NULL,
    "followerCount" INTEGER,
    "followerCountCheckedOn" TIMESTAMP(3),
    "biography" TEXT,
    "pinnedPostUrl" TEXT,
    "weeklyStats" JSONB,
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "source" "DataSource" NOT NULL,

    CONSTRAINT "CompetitorAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitorPost" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "postUrl" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3),
    "likes" INTEGER,
    "replies" INTEGER,
    "countsCheckedOn" TIMESTAMP(3),
    "source" "DataSource" NOT NULL,
    "isReference" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompetitorPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostAnalysis" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "structure" JSONB NOT NULL,
    "funnelPlacement" TEXT NOT NULL,
    "funnelCta" TEXT NOT NULL,
    "funnelLinkTarget" TEXT NOT NULL,
    "funnelOffer" TEXT NOT NULL,
    "funnelVerified" BOOLEAN NOT NULL DEFAULT false,
    "insightFact" TEXT NOT NULL,
    "insightReason" TEXT NOT NULL,
    "insightIfMe" TEXT NOT NULL,
    "whyReadToEnd" TEXT,
    "pattern" "PostPattern",
    "author" "AuthorKind" NOT NULL,
    "aiSnapshot" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrossComparison" (
    "id" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "common" JSONB NOT NULL,
    "differences" JSONB NOT NULL,
    "borrow" JSONB NOT NULL,
    "gaps" JSONB NOT NULL,
    "author" "AuthorKind" NOT NULL,
    "aiSnapshot" JSONB,
    "finalizedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrossComparison_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "batchId" TEXT,
    "pattern" "PostPattern" NOT NULL,
    "theme" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "continuation" TEXT[],
    "ctaType" TEXT NOT NULL,
    "ctaStrength" TEXT NOT NULL,
    "ctaText" TEXT NOT NULL,
    "emphasisNote" TEXT,
    "checks" JSONB,
    "isMadeWithAi" BOOLEAN NOT NULL DEFAULT false,
    "status" "DraftStatus" NOT NULL DEFAULT 'draft',
    "sourceReportId" TEXT,
    "sourceResearchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduledPost" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL,
    "status" "ScheduleStatus" NOT NULL DEFAULT 'scheduled',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "errorKind" TEXT,
    "containerIds" JSONB,
    "mediaIds" JSONB,
    "queueMessageId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnPost" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "text" TEXT,
    "permalink" TEXT,
    "mediaType" TEXT,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "pattern" "PostPattern",
    "patternSource" TEXT,
    "fromSchedule" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnPostMetric" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkpoint" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "replies" INTEGER NOT NULL DEFAULT 0,
    "reposts" INTEGER NOT NULL DEFAULT 0,
    "quotes" INTEGER NOT NULL DEFAULT 0,
    "shares" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OwnPostMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountDailyMetric" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "followersCount" INTEGER,
    "views" INTEGER,
    "likes" INTEGER,
    "replies" INTEGER,
    "reposts" INTEGER,
    "quotes" INTEGER,
    "clicks" INTEGER,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountDailyMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImprovementReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "metricsInput" JSONB NOT NULL,
    "trigger" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImprovementReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeletionRequest" (
    "id" TEXT NOT NULL,
    "threadsUserId" TEXT NOT NULL,
    "confirmationCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "DeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ThreadsAccount_userId_key" ON "ThreadsAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ThreadsAccount_threadsUserId_key" ON "ThreadsAccount"("threadsUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ConceptProfile_userId_key" ON "ConceptProfile"("userId");

-- CreateIndex
CREATE INDEX "ApiQuotaLog_userId_kind_createdAt_idx" ON "ApiQuotaLog"("userId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "ApiCache_userId_idx" ON "ApiCache"("userId");

-- CreateIndex
CREATE INDEX "ApiCache_expiresAt_idx" ON "ApiCache"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitorAccount_researchId_username_key" ON "CompetitorAccount"("researchId", "username");

-- CreateIndex
CREATE UNIQUE INDEX "PostAnalysis_postId_key" ON "PostAnalysis"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "CrossComparison_researchId_key" ON "CrossComparison"("researchId");

-- CreateIndex
CREATE INDEX "PostDraft_userId_status_idx" ON "PostDraft"("userId", "status");

-- CreateIndex
CREATE INDEX "PostDraft_batchId_idx" ON "PostDraft"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledPost_draftId_key" ON "ScheduledPost"("draftId");

-- CreateIndex
CREATE INDEX "ScheduledPost_status_runAt_idx" ON "ScheduledPost"("status", "runAt");

-- CreateIndex
CREATE INDEX "ScheduledPost_userId_runAt_idx" ON "ScheduledPost"("userId", "runAt");

-- CreateIndex
CREATE UNIQUE INDEX "OwnPost_mediaId_key" ON "OwnPost"("mediaId");

-- CreateIndex
CREATE INDEX "OwnPost_accountId_postedAt_idx" ON "OwnPost"("accountId", "postedAt");

-- CreateIndex
CREATE INDEX "OwnPostMetric_postId_capturedAt_idx" ON "OwnPostMetric"("postId", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountDailyMetric_accountId_date_key" ON "AccountDailyMetric"("accountId", "date");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiUsage_userId_date_key" ON "AiUsage"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "DeletionRequest_confirmationCode_key" ON "DeletionRequest"("confirmationCode");

-- AddForeignKey
ALTER TABLE "ThreadsAccount" ADD CONSTRAINT "ThreadsAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConceptProfile" ADD CONSTRAINT "ConceptProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiQuotaLog" ADD CONSTRAINT "ApiQuotaLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitorResearch" ADD CONSTRAINT "CompetitorResearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitorAccount" ADD CONSTRAINT "CompetitorAccount_researchId_fkey" FOREIGN KEY ("researchId") REFERENCES "CompetitorResearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitorPost" ADD CONSTRAINT "CompetitorPost_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CompetitorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostAnalysis" ADD CONSTRAINT "PostAnalysis_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CompetitorPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrossComparison" ADD CONSTRAINT "CrossComparison_researchId_fkey" FOREIGN KEY ("researchId") REFERENCES "CompetitorResearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostDraft" ADD CONSTRAINT "PostDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledPost" ADD CONSTRAINT "ScheduledPost_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "PostDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnPost" ADD CONSTRAINT "OwnPost_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ThreadsAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnPostMetric" ADD CONSTRAINT "OwnPostMetric_postId_fkey" FOREIGN KEY ("postId") REFERENCES "OwnPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountDailyMetric" ADD CONSTRAINT "AccountDailyMetric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ThreadsAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImprovementReport" ADD CONSTRAINT "ImprovementReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
