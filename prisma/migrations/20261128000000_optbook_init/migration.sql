-- optbook Phase 2 (docs/optbook/PHASE-2-PLAN.md, work item 2.2): the eleven clone-owned tables.
-- Written by hand (D-071): the cloud session cannot run `prisma migrate dev`. tests/optbook/schema.test.ts compares
-- these tables with prisma/schema/optbook.prisma (columns, nullability, types, foreign-key delete actions).
-- Every foreign key cascades: the append-only triggers (next migration), not the foreign keys, decide what may be
-- deleted (D-061). Decision-relevant times are text in the engine's format, checked by pattern (D-059).

CREATE TABLE "Contact" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "displayName" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContactIdentifier" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "ContactIdentifier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConsentEvent" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "eventId" TEXT NOT NULL,
    "contactId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "channel" TEXT,
    "purpose" TEXT,
    "occurredAt" TEXT NOT NULL,
    "recordedAt" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "evidenceRef" TEXT,
    "actorKind" TEXT NOT NULL,
    "actorId" TEXT,
    "verifiedChannel" TEXT,
    "kind" TEXT,
    "choice" TEXT,
    "fact" TEXT,
    "value" JSONB,

    CONSTRAINT "ConsentEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConsentEvent_occurredAt_ts" CHECK ("occurredAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ConsentEvent_recordedAt_ts" CHECK ("recordedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ConsentEvent_occurred_le_recorded" CHECK ("occurredAt" <= "recordedAt")
);

CREATE TABLE "DecisionRecord" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "at" TEXT NOT NULL,
    "inputs" JSONB NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reasons" JSONB NOT NULL,
    "ruleSetId" TEXT,
    "ruleSetVersion" INTEGER,
    "basis" JSONB NOT NULL,

    CONSTRAINT "DecisionRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DecisionRecord_at_ts" CHECK ("at" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$')
);

CREATE TABLE "SendLog" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "sentAt" TEXT NOT NULL,
    "decisionId" UUID,
    "messageId" TEXT,
    "adapter" TEXT NOT NULL,

    CONSTRAINT "SendLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SendLog_sentAt_ts" CHECK ("sentAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$')
);

CREATE TABLE "EvidenceSnapshot" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "evidenceRef" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvidenceSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ErasureRequest" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "requestedAt" TEXT NOT NULL,
    "dueAt" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "ruleSetVersion" INTEGER NOT NULL,
    "completedAt" TEXT,

    CONSTRAINT "ErasureRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ErasureRequest_requestedAt_ts" CHECK ("requestedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ErasureRequest_dueAt_ts" CHECK ("dueAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ErasureRequest_completedAt_ts" CHECK ("completedAt" IS NULL OR "completedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$')
);

CREATE TABLE "ErasureTask" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "system" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "requeues" INTEGER NOT NULL,
    "lastAttemptAt" TEXT,
    "nextAttemptAt" TEXT,
    "ackedAt" TEXT,
    "payload" JSONB,

    CONSTRAINT "ErasureTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ErasureTask_state" CHECK ("state" IN ('PENDING', 'SENT', 'RETRY_WAIT', 'ACKED', 'DEAD')),
    CONSTRAINT "ErasureTask_lastAttemptAt_ts" CHECK ("lastAttemptAt" IS NULL OR "lastAttemptAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ErasureTask_nextAttemptAt_ts" CHECK ("nextAttemptAt" IS NULL OR "nextAttemptAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ErasureTask_ackedAt_ts" CHECK ("ackedAt" IS NULL OR "ackedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$')
);

CREATE TABLE "Tombstone" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "kid" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "liftedAt" TEXT,

    CONSTRAINT "Tombstone_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Tombstone_status" CHECK ("status" IN ('active', 'lifted')),
    CONSTRAINT "Tombstone_liftedAt" CHECK (("status" = 'active' AND "liftedAt" IS NULL) OR ("status" = 'lifted' AND "liftedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'))
);

CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "mapping" JSONB NOT NULL,
    "importTime" TEXT NOT NULL,
    "ledgerFingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "fileText" TEXT,
    "summary" JSONB NOT NULL,
    "supersededById" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ImportBatch_status" CHECK ("status" IN ('previewed', 'committed', 'discarded', 'stale', 'expired')),
    CONSTRAINT "ImportBatch_importTime_ts" CHECK ("importTime" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'),
    CONSTRAINT "ImportBatch_fileText_previewed_only" CHECK ("fileText" IS NULL OR "status" = 'previewed')
);

CREATE TABLE "ImportRow" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "notes" TEXT[],
    "drafts" JSONB NOT NULL,
    "heldDrafts" JSONB,
    "identifierHash" TEXT,
    "contactId" UUID,
    "resolution" TEXT,
    "resolvedById" UUID,
    "resolvedAt" TEXT,
    "resolutionEvidenceRef" TEXT,

    CONSTRAINT "ImportRow_pkey" PRIMARY KEY ("id")
);

-- Indexes (Prisma's default names)
CREATE INDEX "Contact_orgId_idx" ON "Contact"("orgId");
CREATE UNIQUE INDEX "ContactIdentifier_orgId_channel_value_key" ON "ContactIdentifier"("orgId", "channel", "value");
CREATE UNIQUE INDEX "ContactIdentifier_contactId_channel_key" ON "ContactIdentifier"("contactId", "channel");
CREATE UNIQUE INDEX "ConsentEvent_orgId_eventId_key" ON "ConsentEvent"("orgId", "eventId");
CREATE INDEX "ConsentEvent_orgId_contactId_idx" ON "ConsentEvent"("orgId", "contactId");
CREATE INDEX "DecisionRecord_orgId_contactId_idx" ON "DecisionRecord"("orgId", "contactId");
CREATE INDEX "SendLog_orgId_contactId_sentAt_idx" ON "SendLog"("orgId", "contactId", "sentAt");
CREATE UNIQUE INDEX "EvidenceSnapshot_orgId_evidenceRef_key" ON "EvidenceSnapshot"("orgId", "evidenceRef");
CREATE INDEX "ErasureRequest_orgId_contactId_idx" ON "ErasureRequest"("orgId", "contactId");
CREATE UNIQUE INDEX "ErasureTask_requestId_system_key" ON "ErasureTask"("requestId", "system");
CREATE INDEX "ErasureTask_orgId_requestId_idx" ON "ErasureTask"("orgId", "requestId");
CREATE INDEX "Tombstone_orgId_hash_status_idx" ON "Tombstone"("orgId", "hash", "status");
CREATE INDEX "ImportBatch_orgId_status_idx" ON "ImportBatch"("orgId", "status");
CREATE UNIQUE INDEX "ImportRow_batchId_rowNumber_key" ON "ImportRow"("batchId", "rowNumber");
CREATE INDEX "ImportRow_orgId_batchId_idx" ON "ImportRow"("orgId", "batchId");

-- Foreign keys: every delete action written out (Cascade throughout)
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactIdentifier" ADD CONSTRAINT "ContactIdentifier_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactIdentifier" ADD CONSTRAINT "ContactIdentifier_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DecisionRecord" ADD CONSTRAINT "DecisionRecord_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SendLog" ADD CONSTRAINT "SendLog_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SendLog" ADD CONSTRAINT "SendLog_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "DecisionRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvidenceSnapshot" ADD CONSTRAINT "EvidenceSnapshot_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ErasureRequest" ADD CONSTRAINT "ErasureRequest_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ErasureTask" ADD CONSTRAINT "ErasureTask_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ErasureTask" ADD CONSTRAINT "ErasureTask_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ErasureRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tombstone" ADD CONSTRAINT "Tombstone_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tombstone" ADD CONSTRAINT "Tombstone_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ErasureRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportRow" ADD CONSTRAINT "ImportRow_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportRow" ADD CONSTRAINT "ImportRow_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
