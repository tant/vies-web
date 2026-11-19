import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "reset_password_requested_at" timestamp(3) with time zone;
  CREATE INDEX IF NOT EXISTS "media_locales_parent_id_idx" ON "media_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "categories_locales_parent_id_idx" ON "categories_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "brands_locales_parent_id_idx" ON "brands_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "products_specifications_locales_parent_id_idx" ON "products_specifications_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "products_locales_parent_id_idx" ON "products_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_products_v_version_specifications_locales_parent_id_idx" ON "_products_v_version_specifications_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_products_v_locales_parent_id_idx" ON "_products_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "news_locales_parent_id_idx" ON "news_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_news_v_locales_parent_id_idx" ON "_news_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "services_benefits_locales_parent_id_idx" ON "services_benefits_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "services_locales_parent_id_idx" ON "services_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_services_v_version_benefits_locales_parent_id_idx" ON "_services_v_version_benefits_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_services_v_locales_parent_id_idx" ON "_services_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "pages_locales_parent_id_idx" ON "pages_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_pages_v_locales_parent_id_idx" ON "_pages_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_checkbox_locales_parent_id_idx" ON "forms_blocks_checkbox_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_country_locales_parent_id_idx" ON "forms_blocks_country_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_email_locales_parent_id_idx" ON "forms_blocks_email_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_message_locales_parent_id_idx" ON "forms_blocks_message_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_number_locales_parent_id_idx" ON "forms_blocks_number_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_select_options_locales_parent_id_idx" ON "forms_blocks_select_options_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_select_locales_parent_id_idx" ON "forms_blocks_select_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_state_locales_parent_id_idx" ON "forms_blocks_state_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_text_locales_parent_id_idx" ON "forms_blocks_text_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_blocks_textarea_locales_parent_id_idx" ON "forms_blocks_textarea_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_emails_locales_parent_id_idx" ON "forms_emails_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_locales_parent_id_idx" ON "forms_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "site_settings_contact_phone_locales_parent_id_idx" ON "site_settings_contact_phone_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "site_settings_locales_parent_id_idx" ON "site_settings_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "header_navigation_children_locales_parent_id_idx" ON "header_navigation_children_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "header_navigation_locales_parent_id_idx" ON "header_navigation_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "header_locales_parent_id_idx" ON "header_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "footer_columns_links_locales_parent_id_idx" ON "footer_columns_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "footer_columns_locales_parent_id_idx" ON "footer_columns_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "footer_locales_parent_id_idx" ON "footer_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "media_locales_parent_id_idx";
  DROP INDEX IF EXISTS "categories_locales_parent_id_idx";
  DROP INDEX IF EXISTS "brands_locales_parent_id_idx";
  DROP INDEX IF EXISTS "products_specifications_locales_parent_id_idx";
  DROP INDEX IF EXISTS "products_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_products_v_version_specifications_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_products_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "news_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_news_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "services_benefits_locales_parent_id_idx";
  DROP INDEX IF EXISTS "services_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_services_v_version_benefits_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_services_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "pages_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_pages_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_checkbox_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_country_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_email_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_message_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_number_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_select_options_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_select_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_state_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_text_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_blocks_textarea_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_emails_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_locales_parent_id_idx";
  DROP INDEX IF EXISTS "site_settings_contact_phone_locales_parent_id_idx";
  DROP INDEX IF EXISTS "site_settings_locales_parent_id_idx";
  DROP INDEX IF EXISTS "header_navigation_children_locales_parent_id_idx";
  DROP INDEX IF EXISTS "header_navigation_locales_parent_id_idx";
  DROP INDEX IF EXISTS "header_locales_parent_id_idx";
  DROP INDEX IF EXISTS "footer_columns_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "footer_columns_locales_parent_id_idx";
  DROP INDEX IF EXISTS "footer_locales_parent_id_idx";
  ALTER TABLE "users" DROP COLUMN IF EXISTS "reset_password_requested_at";`)
}
