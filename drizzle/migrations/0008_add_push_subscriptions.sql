CREATE TABLE IF NOT EXISTS "push_subscriptions" (
  "endpoint" text PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
