CREATE TYPE "ObservationKind" AS ENUM (
    'market',
    'pools',
    'trades',
    'ohlcv',
    'holders',
    'token_controls',
    'creator'
);

CREATE TYPE "AiReportStatus" AS ENUM ('generating', 'ready', 'failed');

CREATE TYPE "FindingVerificationStatus" AS ENUM (
    'verified',
    'provider_reported',
    'derived',
    'unavailable'
);

ALTER TABLE "ScanFinding"
ADD COLUMN "measuredValue" JSONB,
ADD COLUMN "unit" TEXT,
ADD COLUMN "verificationStatus" "FindingVerificationStatus" NOT NULL DEFAULT 'provider_reported';

ALTER TABLE "InvestigationEvidence"
ADD COLUMN "value" JSONB,
ADD COLUMN "unit" TEXT;

CREATE TABLE "ScanObservation" (
    "id" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "kind" "ObservationKind" NOT NULL,
    "provider" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScanObservation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiInvestigationReport" (
    "id" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "AiReportStatus" NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "content" JSONB,
    "errorCode" TEXT,
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiInvestigationReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScanObservation_scanId_kind_provider_key"
ON "ScanObservation"("scanId", "kind", "provider");

CREATE INDEX "ScanObservation_scanId_kind_observedAt_idx"
ON "ScanObservation"("scanId", "kind", "observedAt");

CREATE UNIQUE INDEX "AiInvestigationReport_scanId_version_key"
ON "AiInvestigationReport"("scanId", "version");

CREATE INDEX "AiInvestigationReport_scanId_version_idx"
ON "AiInvestigationReport"("scanId", "version");

CREATE INDEX "AiInvestigationReport_scanId_evidenceHash_idx"
ON "AiInvestigationReport"("scanId", "evidenceHash");

CREATE INDEX "AiInvestigationReport_status_createdAt_idx"
ON "AiInvestigationReport"("status", "createdAt");

ALTER TABLE "ScanObservation"
ADD CONSTRAINT "ScanObservation_scanId_fkey"
FOREIGN KEY ("scanId") REFERENCES "Scan"("scanId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiInvestigationReport"
ADD CONSTRAINT "AiInvestigationReport_scanId_fkey"
FOREIGN KEY ("scanId") REFERENCES "Scan"("scanId") ON DELETE CASCADE ON UPDATE CASCADE;
