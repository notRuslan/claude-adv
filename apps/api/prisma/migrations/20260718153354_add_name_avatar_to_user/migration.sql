-- AlterTable
ALTER TABLE "user" ADD COLUMN     "avatarUrl" TEXT,
ADD COLUMN     "name" TEXT;

-- Backfill existing rows before enforcing NOT NULL
UPDATE "user" SET "name" = split_part("email", '@', 1) WHERE "name" IS NULL;

-- AlterTable
ALTER TABLE "user" ALTER COLUMN "name" SET NOT NULL;
