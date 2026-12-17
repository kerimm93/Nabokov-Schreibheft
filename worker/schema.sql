CREATE TABLE IF NOT EXISTS sync_jobs (
 source_id TEXT NOT NULL,
 job_id TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('submitting','complete','uncertain','retryable','rejected')),
 page_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (source_id, job_id)
);
