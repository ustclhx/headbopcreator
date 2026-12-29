-- rollback-safe: 只新增表 ai_referral_prompt，旧代码不读也不写
SET lock_timeout = '5s';--> statement-breakpoint
SET statement_timeout = '10s';--> statement-breakpoint
CREATE TABLE "ai_referral_prompt" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"prompt" text NOT NULL,
	"landing_path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
