CREATE TABLE scan_history (
 user_id TEXT NOT NULL,
 id TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('sms','email','url','file','voice')),
 score INTEGER CHECK(score BETWEEN 0 AND 100),
 model_score REAL CHECK(model_score BETWEEN 0 AND 100),
 findings INTEGER NOT NULL CHECK(findings BETWEEN 0 AND 50),
 scan_time INTEGER NOT NULL,
 PRIMARY KEY(user_id,id)
);
--> statement-breakpoint
CREATE INDEX scan_history_user_time ON scan_history(user_id,scan_time DESC);
