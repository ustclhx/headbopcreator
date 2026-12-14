-- rollback-safe: 只新增两张表（signup_identity、share_bonus）、referral 的两个可空列与新索引/唯一约束并回填，旧代码不读也不写这些列和表
-- Google 身份摘要 = sha256('google:' || account.account_id) 的十六进制，与 packages/billing/src/referral.ts 的 googleIdentityHash 一致
SET lock_timeout = '5s';--> statement-breakpoint
SET statement_timeout = '10s';--> statement-breakpoint
CREATE TABLE "share_bonus" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"identity_hash" text NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_bonus_identity_hash_unique" UNIQUE("identity_hash"),
	CONSTRAINT "share_bonus_email_hash_unique" UNIQUE("email_hash")
);
--> statement-breakpoint
CREATE TABLE "signup_identity" (
	"identity_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "referral" ADD COLUMN "inviter_identity_hash" text;--> statement-breakpoint
ALTER TABLE "referral" ADD COLUMN "referred_identity_hash" text;--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation -- reason: drizzle 迁移在事务内执行无法 CONCURRENTLY；referral 是 0036 新建的表、行数极少，新列全为 NULL，索引构建只扫描一次
CREATE INDEX "referral_inviter_identity_hash_idx" ON "referral" USING btree ("inviter_identity_hash");--> statement-breakpoint
-- squawk-ignore constraint-missing-not-valid,disallowed-unique-constraint -- reason: 约束只涉及本迁移新增、全为 NULL 的列，referral 是 0036 新建的小表，建唯一索引与锁表都只在毫秒级
ALTER TABLE "referral" ADD CONSTRAINT "referral_referred_identity_hash_unique" UNIQUE("referred_identity_hash");--> statement-breakpoint
-- 已有 Google 账号都算已注册过：删号后用同一 Google 身份重建不算新用户
INSERT INTO "signup_identity" ("identity_hash")
SELECT DISTINCT encode(sha256(convert_to('google:' || "account_id", 'UTF8')), 'hex')
FROM "account" WHERE "provider_id" = 'google'
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "referral" r SET "inviter_identity_hash" = encode(sha256(convert_to('google:' || a."account_id", 'UTF8')), 'hex')
FROM "account" a WHERE a."user_id" = r."inviter_user_id" AND a."provider_id" = 'google' AND r."inviter_identity_hash" IS NULL;--> statement-breakpoint
UPDATE "referral" r SET "referred_identity_hash" = encode(sha256(convert_to('google:' || a."account_id", 'UTF8')), 'hex')
FROM "account" a WHERE a."user_id" = r."referred_user_id" AND a."provider_id" = 'google' AND r."referred_identity_hash" IS NULL;