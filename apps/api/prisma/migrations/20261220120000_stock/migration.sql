-- Gatil stock: articles and the history of each quantity.
CREATE TABLE "StockItem" (
    "id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    CONSTRAINT "StockItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockMove" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,
    CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StockMove_itemId_at_idx" ON "StockMove"("itemId", "at");
