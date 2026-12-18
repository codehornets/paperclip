CREATE TABLE plugin_delivery_loop_081f912f8a.handoffs (
  company_id uuid NOT NULL,
  project_id uuid NOT NULL,
  profile text NOT NULL,
  issue_id uuid NOT NULL REFERENCES public.issues(id) ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  PRIMARY KEY (company_id, project_id, profile, issue_id)
);
