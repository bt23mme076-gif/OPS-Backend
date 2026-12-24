CREATE TABLE IF NOT EXISTS "instagram_daily" (
  "day" date PRIMARY KEY,
  "followers" integer NOT NULL,
  "following" integer NOT NULL,
  "posts" integer NOT NULL,
  "reach" integer,
  "views" integer,
  "profile_views" integer,
  "interactions" integer,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS "integration_tokens" (
  "provider" varchar(50) PRIMARY KEY,
  "access_token" text NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
