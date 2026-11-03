-- Publications are no longer only for events: key them by what they are about, and let them have no end date.
ALTER TABLE "Promotion" RENAME COLUMN "postId" TO "sourceKey";
ALTER INDEX "Promotion_postId_key" RENAME TO "Promotion_sourceKey_key";
ALTER TABLE "Promotion" ALTER COLUMN "eventStartsAt" DROP NOT NULL;
