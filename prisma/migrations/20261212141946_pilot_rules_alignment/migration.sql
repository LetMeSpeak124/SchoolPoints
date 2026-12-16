-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rewardId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Activity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "createdById" TEXT,
    "classroomId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Activity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Activity_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Activity" ("category", "createdAt", "createdById", "description", "id", "title", "updatedAt") SELECT "category", "createdAt", "createdById", "description", "id", "title", "updatedAt" FROM "Activity";
DROP TABLE "Activity";
ALTER TABLE "new_Activity" RENAME TO "Activity";
CREATE INDEX "Activity_createdById_idx" ON "Activity"("createdById");
CREATE INDEX "Activity_classroomId_idx" ON "Activity"("classroomId");
CREATE TABLE "new_PointLedger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT,
    "note" TEXT,
    "awardKey" TEXT,
    "awardedById" TEXT,
    "redemptionId" TEXT,
    "policyVersionId" TEXT,
    "activityId" TEXT,
    "reversalOfId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PointLedger_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PointLedger_awardedById_fkey" FOREIGN KEY ("awardedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PointLedger_redemptionId_fkey" FOREIGN KEY ("redemptionId") REFERENCES "Redemption" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PointLedger_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PointPolicy" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PointLedger_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PointLedger_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "PointLedger" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_PointLedger" ("activityId", "amount", "awardedById", "category", "createdAt", "id", "note", "policyVersionId", "redemptionId", "studentId", "type") SELECT "activityId", "amount", "awardedById", "category", "createdAt", "id", "note", "policyVersionId", "redemptionId", "studentId", "type" FROM "PointLedger";
DROP TABLE "PointLedger";
ALTER TABLE "new_PointLedger" RENAME TO "PointLedger";
CREATE UNIQUE INDEX "PointLedger_awardKey_key" ON "PointLedger"("awardKey");
CREATE UNIQUE INDEX "PointLedger_reversalOfId_key" ON "PointLedger"("reversalOfId");
CREATE INDEX "PointLedger_studentId_idx" ON "PointLedger"("studentId");
CREATE INDEX "PointLedger_awardedById_idx" ON "PointLedger"("awardedById");
CREATE INDEX "PointLedger_type_idx" ON "PointLedger"("type");
CREATE INDEX "PointLedger_createdAt_idx" ON "PointLedger"("createdAt");
CREATE INDEX "PointLedger_redemptionId_idx" ON "PointLedger"("redemptionId");
CREATE TABLE "new_Redemption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "pointCost" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "expiresAt" DATETIME,
    "readyAt" DATETIME,
    "collectedById" TEXT,
    "collectedAt" DATETIME,
    "cancelledAt" DATETIME,
    "policyVersionId" TEXT,
    "activityId" TEXT,
    CONSTRAINT "Redemption_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Redemption_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Redemption_collectedById_fkey" FOREIGN KEY ("collectedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Redemption_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PointPolicy" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Redemption_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Redemption" ("activityId", "cancelledAt", "collectedAt", "collectedById", "createdAt", "expiresAt", "id", "pointCost", "policyVersionId", "readyAt", "rewardId", "status", "studentId", "updatedAt") SELECT "activityId", "cancelledAt", "collectedAt", "collectedById", "createdAt", "expiresAt", "id", "pointCost", "policyVersionId", "readyAt", "rewardId", "status", "studentId", "updatedAt" FROM "Redemption";
DROP TABLE "Redemption";
ALTER TABLE "new_Redemption" RENAME TO "Redemption";
CREATE INDEX "Redemption_studentId_idx" ON "Redemption"("studentId");
CREATE INDEX "Redemption_rewardId_idx" ON "Redemption"("rewardId");
CREATE INDEX "Redemption_status_idx" ON "Redemption"("status");
CREATE INDEX "Redemption_expiresAt_idx" ON "Redemption"("expiresAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "StockMovement_rewardId_createdAt_idx" ON "StockMovement"("rewardId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_actorId_idx" ON "StockMovement"("actorId");
