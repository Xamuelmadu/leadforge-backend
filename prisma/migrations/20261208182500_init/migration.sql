-- CreateEnum
CREATE TYPE "ScrapeJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscoverySourceType" AS ENUM ('SEARCH_ENGINE', 'BUSINESS_DIRECTORY', 'MANUAL');

-- CreateEnum
CREATE TYPE "ScrapeTaskStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "EmailType" AS ENUM ('GENERAL', 'SALES', 'SUPPORT', 'INFO', 'CONTACT', 'MARKETING', 'OTHER');

-- CreateEnum
CREATE TYPE "EmailVerificationStatus" AS ENUM ('UNVERIFIED', 'SYNTAX_VALID', 'MX_VALID', 'DELIVERABLE', 'UNDELIVERABLE', 'UNKNOWN');

-- CreateTable
CREATE TABLE "ScrapeJob" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "industry" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'United States',
    "state" TEXT,
    "city" TEXT,
    "targetLeads" INTEGER NOT NULL DEFAULT 500,
    "status" "ScrapeJobStatus" NOT NULL DEFAULT 'PENDING',
    "filters" JSONB,
    "totalDiscovered" INTEGER NOT NULL DEFAULT 0,
    "totalProcessed" INTEGER NOT NULL DEFAULT 0,
    "totalEmailsFound" INTEGER NOT NULL DEFAULT 0,
    "totalFailed" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScrapeJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "industry" TEXT,
    "website" TEXT,
    "websiteDomain" TEXT,
    "description" TEXT,
    "phone" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "address" TEXT,
    "postalCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessEmail" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "type" "EmailType" NOT NULL DEFAULT 'OTHER',
    "verification" "EmailVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "sourceUrl" TEXT,
    "isPublicContact" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "lastVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadSource" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sourceType" "DiscoverySourceType" NOT NULL,
    "sourceName" TEXT,
    "sourceUrl" TEXT,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScrapeTask" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "businessId" TEXT,
    "targetUrl" TEXT NOT NULL,
    "status" "ScrapeTaskStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "emailsFound" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScrapeTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScrapeActivity" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScrapeActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScrapeJob_status_idx" ON "ScrapeJob"("status");

-- CreateIndex
CREATE INDEX "ScrapeJob_createdAt_idx" ON "ScrapeJob"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Business_websiteDomain_key" ON "Business"("websiteDomain");

-- CreateIndex
CREATE INDEX "Business_name_idx" ON "Business"("name");

-- CreateIndex
CREATE INDEX "Business_industry_idx" ON "Business"("industry");

-- CreateIndex
CREATE INDEX "Business_country_state_city_idx" ON "Business"("country", "state", "city");

-- CreateIndex
CREATE INDEX "BusinessEmail_email_idx" ON "BusinessEmail"("email");

-- CreateIndex
CREATE INDEX "BusinessEmail_verification_idx" ON "BusinessEmail"("verification");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessEmail_businessId_email_key" ON "BusinessEmail"("businessId", "email");

-- CreateIndex
CREATE INDEX "LeadSource_jobId_idx" ON "LeadSource"("jobId");

-- CreateIndex
CREATE INDEX "LeadSource_businessId_idx" ON "LeadSource"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "LeadSource_jobId_businessId_sourceType_sourceUrl_key" ON "LeadSource"("jobId", "businessId", "sourceType", "sourceUrl");

-- CreateIndex
CREATE INDEX "ScrapeTask_jobId_status_idx" ON "ScrapeTask"("jobId", "status");

-- CreateIndex
CREATE INDEX "ScrapeTask_status_idx" ON "ScrapeTask"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ScrapeTask_jobId_targetUrl_key" ON "ScrapeTask"("jobId", "targetUrl");

-- CreateIndex
CREATE INDEX "ScrapeActivity_jobId_createdAt_idx" ON "ScrapeActivity"("jobId", "createdAt");

-- AddForeignKey
ALTER TABLE "BusinessEmail" ADD CONSTRAINT "BusinessEmail_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ScrapeJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScrapeTask" ADD CONSTRAINT "ScrapeTask_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ScrapeJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScrapeTask" ADD CONSTRAINT "ScrapeTask_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScrapeActivity" ADD CONSTRAINT "ScrapeActivity_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ScrapeJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
