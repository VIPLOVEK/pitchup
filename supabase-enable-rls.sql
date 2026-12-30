-- Turn on row-level security for every table in the public schema.
--
-- Supabase exposes public tables to anyone holding the project's public key
-- (it ships in every visitor's browser). A table with RLS off can be read,
-- edited and deleted with that key. The app never uses the public key for
-- data: every read and write goes through the server with the service key,
-- which bypasses RLS. So switching RLS on, with no policy, locks the public
-- key out of these tables without affecting the app.
--
-- (polls keeps its own read policy so live chat on public games keeps working;
-- see supabase-private-polls.sql.)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = false LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    RAISE NOTICE 'Row-level security enabled on %', t.tablename;
  END LOOP;
END $$;
