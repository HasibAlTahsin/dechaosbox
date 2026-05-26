-- RLS Enable
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_envs ENABLE ROW LEVEL SECURITY;
ALTER TABLE deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY org_isolation ON projects
USING ("orgId"::text = current_setting('app.current_org_id', true));

CREATE POLICY org_isolation ON deployments
USING ("orgId"::text = current_setting('app.current_org_id', true));

CREATE POLICY org_isolation ON project_envs
USING ("projectId" IN (
  SELECT id FROM projects
  WHERE "orgId"::text = current_setting('app.current_org_id', true)
));

CREATE POLICY org_isolation ON chat_messages
USING ("orgId"::text = current_setting('app.current_org_id', true));

CREATE POLICY org_isolation ON audit_logs
USING ("orgId"::text = current_setting('app.current_org_id', true));
