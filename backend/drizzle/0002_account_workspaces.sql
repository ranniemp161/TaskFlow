ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Backfill (hand-written): every login account owns its own row...
UPDATE "users" SET "account_id" = "id" WHERE "password_hash" IS NOT NULL;--> statement-breakpoint
-- ...and all existing people and projects move into the oldest account's workspace.
-- With no account yet, they stay unassigned (NULL) until the first sign-up claims them.
UPDATE "users" SET "account_id" = (SELECT "id" FROM "users" WHERE "password_hash" IS NOT NULL ORDER BY "created_at", "id" LIMIT 1) WHERE "account_id" IS NULL;--> statement-breakpoint
UPDATE "projects" SET "account_id" = (SELECT "id" FROM "users" WHERE "password_hash" IS NOT NULL ORDER BY "created_at", "id" LIMIT 1) WHERE "account_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "users_account_email_unique" ON "users" USING btree ("account_id",lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_login_email_unique" ON "users" USING btree (lower("email")) WHERE "users"."password_hash" IS NOT NULL;