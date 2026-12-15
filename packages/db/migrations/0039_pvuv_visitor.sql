-- rollback-safe: 只新增 pvuv_visitor 表（含外键），旧代码不读也不写
SET lock_timeout = '5s';--> statement-breakpoint
SET statement_timeout = '10s';--> statement-breakpoint
CREATE TABLE "pvuv_visitor" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"site" text NOT NULL,
	"visitor_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pvuv_visitor" ADD CONSTRAINT "pvuv_visitor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;