CREATE TABLE IF NOT EXISTS "partners" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "type" varchar(20) NOT NULL,
  "name" varchar(255) NOT NULL,
  "city" varchar(255),
  "website" text,
  "contact_name" varchar(255),
  "contact_role" varchar(255),
  "contact_email" varchar(255),
  "contact_phone" varchar(30),
  "stage" varchar(20) DEFAULT 'research' NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id"),
  "next_follow_up" date,
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
-- One record per college or startup, so two people never work the same one.
CREATE UNIQUE INDEX IF NOT EXISTS "partners_type_name" ON "partners" ("type", lower("name"));
CREATE TABLE IF NOT EXISTS "partner_notes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "partner_id" uuid NOT NULL REFERENCES "partners"("id") ON DELETE CASCADE,
  "author_id" uuid NOT NULL REFERENCES "users"("id"),
  "text" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" varchar(100) PRIMARY KEY,
  "value" text NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "partner_id" uuid REFERENCES "partners"("id") ON DELETE SET NULL;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "resource_links" text[] DEFAULT '{}'::text[] NOT NULL;
