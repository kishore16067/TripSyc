CREATE TABLE IF NOT EXISTS "HiddenGem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "submittedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "name" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT '',
  "country" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "budgetPerDay" REAL,
  "tags" JSONB NOT NULL DEFAULT '[]',
  "latitude" REAL,
  "longitude" REAL,
  "imagePath" TEXT NOT NULL,
  "imageMimeType" TEXT NOT NULL,
  "imageName" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "moderationNote" TEXT NOT NULL DEFAULT '',
  "reviewedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "HiddenGem_submittedById_fkey"
    FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "HiddenGem_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "HiddenGem_status_createdAt_idx"
  ON "HiddenGem" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "HiddenGem_submittedById_createdAt_idx"
  ON "HiddenGem" ("submittedById", "createdAt");
