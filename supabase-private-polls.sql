-- Keep private (group-only) games unreadable with the public database key.
--
-- The app's public key ships in every visitor's browser, and the old policy let
-- it read EVERY row of polls — including private games' players, teams and
-- chat — straight from the database, bypassing the app. Private games are now
-- read only through the app's server, which checks group membership.
--
-- Public games are unaffected (including live chat updates). Private games'
-- chat refreshes every few seconds instead of instantly.
drop policy if exists "Anyone can read polls" on polls;
create policy "Anyone can read polls that are not private"
  on polls for select
  using (visibility is distinct from 'groups');
