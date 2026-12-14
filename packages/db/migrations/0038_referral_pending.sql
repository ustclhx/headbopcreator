-- rollback-safe: 只给 signup_identity 加两个可空列与一个索引，旧代码不读也不写这些列
-- 待验邮的邀请归因：受邀者带邀请码首次用 Google 注册、邮箱暂未验证时记下，本站验邮成功后结算并清空
SET lock_timeout = '5s';--> statement-breakpoint
SET statement_timeout = '10s';--> statement-breakpoint
ALTER TABLE "signup_identity" ADD COLUMN "pending_invitee_user_id" uuid;--> statement-breakpoint
ALTER TABLE "signup_identity" ADD COLUMN "pending_inviter_user_id" uuid;--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation -- reason: drizzle 迁移在事务内执行无法 CONCURRENTLY；signup_identity 每个 Google 用户一行、行数少，新列全为 NULL，索引构建只扫描一次
CREATE INDEX "signup_identity_pending_invitee_idx" ON "signup_identity" USING btree ("pending_invitee_user_id");
