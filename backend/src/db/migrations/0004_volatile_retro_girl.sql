CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "canvases" ADD COLUMN "snapshot_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_usage_user_date_idx" ON "ai_usage" USING btree ("user_id","date","status");--> statement-breakpoint
CREATE INDEX "canvases_user_deleted_idx" ON "canvases" USING btree ("user_id","deleted_at","updated_at");--> statement-breakpoint
CREATE INDEX "comments_canvas_created_idx" ON "comments" USING btree ("canvas_id","created_at");--> statement-breakpoint
CREATE INDEX "credit_tx_user_created_idx" ON "credit_transactions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "nodes_canvas_user_idx" ON "nodes" USING btree ("canvas_id","user_id");--> statement-breakpoint
CREATE INDEX "nodes_user_idx" ON "nodes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "nodes_title_trgm_idx" ON "nodes" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "nodes_body_trgm_idx" ON "nodes" USING gin ("body" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "task_runs_user_created_idx" ON "task_runs" USING btree ("user_id","created_at");