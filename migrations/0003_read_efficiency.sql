-- Range scans for live match polling and notifications; no existing data is changed.
CREATE INDEX IF NOT EXISTS fixtures_kickoff ON fixtures(kickoff);
