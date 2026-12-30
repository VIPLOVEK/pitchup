-- Removes the World Cup prediction game's tables. Run AFTER the app version
-- that no longer uses them is deployed. This deletes their data for good.
DROP TABLE IF EXISTS wc_chat;
DROP TABLE IF EXISTS wc_predictions;
DROP TABLE IF EXISTS wc_matches;
