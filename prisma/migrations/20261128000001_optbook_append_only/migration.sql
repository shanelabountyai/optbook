-- optbook Phase 2 (work item 2.3, PRD AC-a3, D-061): ConsentEvent, DecisionRecord, SendLog and Tombstone are
-- append-only. Modelled on the template's audit_event_append_only (row trigger) and audit_event_no_truncate
-- (statement trigger, v1.7.0).
--  * UPDATE raises, except on Tombstone a change of status from 'active' to 'lifted' that also sets liftedAt and
--    changes nothing else.
--  * DELETE raises while the row's org still exists. Deleting an Org cascades: by the time the cascade reaches a child
--    row the Org row is gone, so the delete is allowed (tests/optbook/append-only.test.ts shows it).
--  * TRUNCATE raises, except in a *_test database (test helpers empty every table) or with
--    SET LOCAL app.allow_truncate = 'on'; app.truncate_guard = 'strict' turns the *_test exemption off.

CREATE FUNCTION optbook_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  o jsonb;
  n jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM "Org" WHERE "id" = OLD."orgId") THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION '% is append-only: DELETE refused while its org exists', TG_TABLE_NAME;
  END IF;
  IF TG_TABLE_NAME = 'Tombstone' THEN
    o := to_jsonb(OLD);
    n := to_jsonb(NEW);
    IF o->>'status' = 'active' AND n->>'status' = 'lifted' AND n->>'liftedAt' IS NOT NULL
       AND (o - 'status' - 'liftedAt') = (n - 'status' - 'liftedAt') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Tombstone is append-only: the only allowed update is active -> lifted with liftedAt';
  END IF;
  RAISE EXCEPTION '% is append-only: UPDATE refused', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "ConsentEvent_append_only" BEFORE UPDATE OR DELETE ON "ConsentEvent"
  FOR EACH ROW EXECUTE FUNCTION optbook_append_only();
CREATE TRIGGER "DecisionRecord_append_only" BEFORE UPDATE OR DELETE ON "DecisionRecord"
  FOR EACH ROW EXECUTE FUNCTION optbook_append_only();
CREATE TRIGGER "SendLog_append_only" BEFORE UPDATE OR DELETE ON "SendLog"
  FOR EACH ROW EXECUTE FUNCTION optbook_append_only();
CREATE TRIGGER "Tombstone_append_only" BEFORE UPDATE OR DELETE ON "Tombstone"
  FOR EACH ROW EXECUTE FUNCTION optbook_append_only();

CREATE FUNCTION optbook_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.allow_truncate', true) = 'on'
     OR (current_database() LIKE '%\_test' AND current_setting('app.truncate_guard', true) IS DISTINCT FROM 'strict') THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION '% is append-only: TRUNCATE refused (SET LOCAL app.allow_truncate = ''on'' to override)', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "ConsentEvent_no_truncate" BEFORE TRUNCATE ON "ConsentEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION optbook_no_truncate();
CREATE TRIGGER "DecisionRecord_no_truncate" BEFORE TRUNCATE ON "DecisionRecord"
  FOR EACH STATEMENT EXECUTE FUNCTION optbook_no_truncate();
CREATE TRIGGER "SendLog_no_truncate" BEFORE TRUNCATE ON "SendLog"
  FOR EACH STATEMENT EXECUTE FUNCTION optbook_no_truncate();
CREATE TRIGGER "Tombstone_no_truncate" BEFORE TRUNCATE ON "Tombstone"
  FOR EACH STATEMENT EXECUTE FUNCTION optbook_no_truncate();
