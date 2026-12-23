-- ============================================================
-- YORU — RLS Policies Migration
-- Requirements: 10.1, 10.2, 10.3, 10.6
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE anime          ENABLE ROW LEVEL SECURITY;
ALTER TABLE seasons        ENABLE ROW LEVEL SECURITY;
ALTER TABLE episodes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_sources  ENABLE ROW LEVEL SECURITY;
ALTER TABLE watch_history  ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlist      ENABLE ROW LEVEL SECURITY;
ALTER TABLE relations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs     ENABLE ROW LEVEL SECURITY;

-- ---- anime ----
CREATE POLICY "anime_select_public" ON anime FOR SELECT USING (true);
CREATE POLICY "anime_write_admin" ON anime FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- seasons ----
CREATE POLICY "seasons_select_public" ON seasons FOR SELECT USING (true);
CREATE POLICY "seasons_write_admin" ON seasons FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- episodes ----
CREATE POLICY "episodes_select_public" ON episodes FOR SELECT USING (true);
CREATE POLICY "episodes_write_admin" ON episodes FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- video_sources ----
CREATE POLICY "video_sources_select_public" ON video_sources FOR SELECT USING (true);
CREATE POLICY "video_sources_write_admin" ON video_sources FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- relations ----
CREATE POLICY "relations_select_public" ON relations FOR SELECT USING (true);
CREATE POLICY "relations_write_admin" ON relations FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- profiles ----
CREATE POLICY "profiles_select_own" ON profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_all_admin" ON profiles FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin')
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');

-- ---- watch_history ----
CREATE POLICY "watch_history_own" ON watch_history FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ---- watchlist ----
CREATE POLICY "watchlist_own" ON watchlist FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ---- audit_logs ----
-- Written only via service_role (bypasses RLS); admins can SELECT
CREATE POLICY "audit_logs_select_admin" ON audit_logs FOR SELECT TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) = 'admin');
