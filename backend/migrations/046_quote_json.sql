-- Store the agreed client quote on the task so payment can use the quoted price.
ALTER TABLE tasks ADD COLUMN quote_json TEXT;
