-- CreateTable
CREATE TABLE "Agency" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "dealSeq" INTEGER NOT NULL DEFAULT 0,
    "mandateSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyMember" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'AGENT',
    "rate" INTEGER NOT NULL DEFAULT 0,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyClient" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyDeal" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ESTIMATE',
    "sellerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "buyerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "data" JSONB NOT NULL DEFAULT '{}',
    "adCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyDeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyProspect" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "source" TEXT NOT NULL DEFAULT 'Agence',
    "dealId" TEXT,
    "clientId" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyProspect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyAppointment" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "dealId" TEXT,
    "clientId" TEXT,
    "doneAt" TIMESTAMP(3),
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyOffer" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "AgencyOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyFile" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "dealId" TEXT,
    "clientId" TEXT,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyEvent" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "dealId" TEXT,
    "clientId" TEXT,
    "prospectId" TEXT,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyMessage" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "dealId" TEXT,
    "clientId" TEXT,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'EMAIL',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgencyMember_userId_idx" ON "AgencyMember"("userId");

-- CreateIndex
CREATE INDEX "AgencyMember_email_idx" ON "AgencyMember"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AgencyMember_agencyId_email_key" ON "AgencyMember"("agencyId", "email");

-- CreateIndex
CREATE INDEX "AgencyClient_agencyId_updatedAt_idx" ON "AgencyClient"("agencyId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgencyDeal_adCode_key" ON "AgencyDeal"("adCode");

-- CreateIndex
CREATE INDEX "AgencyDeal_agencyId_updatedAt_idx" ON "AgencyDeal"("agencyId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgencyDeal_agencyId_ref_key" ON "AgencyDeal"("agencyId", "ref");

-- CreateIndex
CREATE INDEX "AgencyProspect_agencyId_status_idx" ON "AgencyProspect"("agencyId", "status");

-- CreateIndex
CREATE INDEX "AgencyAppointment_agencyId_startsAt_idx" ON "AgencyAppointment"("agencyId", "startsAt");

-- CreateIndex
CREATE INDEX "AgencyAppointment_dealId_idx" ON "AgencyAppointment"("dealId");

-- CreateIndex
CREATE INDEX "AgencyOffer_dealId_idx" ON "AgencyOffer"("dealId");

-- CreateIndex
CREATE INDEX "AgencyOffer_agencyId_status_idx" ON "AgencyOffer"("agencyId", "status");

-- CreateIndex
CREATE INDEX "AgencyFile_dealId_idx" ON "AgencyFile"("dealId");

-- CreateIndex
CREATE INDEX "AgencyFile_clientId_idx" ON "AgencyFile"("clientId");

-- CreateIndex
CREATE INDEX "AgencyFile_agencyId_idx" ON "AgencyFile"("agencyId");

-- CreateIndex
CREATE INDEX "AgencyEvent_dealId_idx" ON "AgencyEvent"("dealId");

-- CreateIndex
CREATE INDEX "AgencyEvent_clientId_idx" ON "AgencyEvent"("clientId");

-- CreateIndex
CREATE INDEX "AgencyEvent_prospectId_idx" ON "AgencyEvent"("prospectId");

-- CreateIndex
CREATE INDEX "AgencyEvent_agencyId_createdAt_idx" ON "AgencyEvent"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "AgencyMessage_dealId_idx" ON "AgencyMessage"("dealId");

-- CreateIndex
CREATE INDEX "AgencyMessage_agencyId_sentAt_idx" ON "AgencyMessage"("agencyId", "sentAt");

-- AddForeignKey
ALTER TABLE "AgencyMember" ADD CONSTRAINT "AgencyMember_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyMember" ADD CONSTRAINT "AgencyMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyClient" ADD CONSTRAINT "AgencyClient_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyDeal" ADD CONSTRAINT "AgencyDeal_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyProspect" ADD CONSTRAINT "AgencyProspect_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyAppointment" ADD CONSTRAINT "AgencyAppointment_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyOffer" ADD CONSTRAINT "AgencyOffer_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyFile" ADD CONSTRAINT "AgencyFile_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyEvent" ADD CONSTRAINT "AgencyEvent_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyMessage" ADD CONSTRAINT "AgencyMessage_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
