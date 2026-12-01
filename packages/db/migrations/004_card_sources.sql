-- Product page of each card type on PriceCharting (sold-listing source). Resolved automatically
-- on first run, or set by an admin in the card catalogue when the automatic match is wrong.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS pricecharting_url text;
