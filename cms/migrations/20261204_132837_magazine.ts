import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_magazine_kind" AS ENUM('reportaje', 'entrevista', 'columna');
  CREATE TYPE "public"."enum_magazine_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__magazine_v_version_kind" AS ENUM('reportaje', 'entrevista', 'columna');
  CREATE TYPE "public"."enum__magazine_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "magazine" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"kind" "enum_magazine_kind" DEFAULT 'reportaje',
  	"excerpt" varchar,
  	"image_id" integer,
  	"image_caption" varchar,
  	"body" jsonb,
  	"author_id" integer,
  	"published_at" timestamp(3) with time zone,
  	"slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_magazine_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "magazine_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "_magazine_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_kind" "enum__magazine_v_version_kind" DEFAULT 'reportaje',
  	"version_excerpt" varchar,
  	"version_image_id" integer,
  	"version_image_caption" varchar,
  	"version_body" jsonb,
  	"version_author_id" integer,
  	"version_published_at" timestamp(3) with time zone,
  	"version_slug" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__magazine_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_magazine_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "magazine_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"active" boolean DEFAULT false,
  	"name" varchar DEFAULT 'Magazine' NOT NULL,
  	"tagline" varchar DEFAULT 'Historias de las Cuencas para leer con tiempo',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "principles" ALTER COLUMN "provisional" SET DEFAULT false;
  ALTER TABLE "principles" ALTER COLUMN "intro" SET DEFAULT 'Planta 14 nace para contar las Cuencas desde dentro: lo que pasa en sus pueblos y villas, lo que hace su gente y lo que se mueve en su territorio. Estos son los compromisos con los que trabajamos.';
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "magazine_id" integer;
  ALTER TABLE "magazine" ADD CONSTRAINT "magazine_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "magazine" ADD CONSTRAINT "magazine_author_id_authors_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."authors"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "magazine_rels" ADD CONSTRAINT "magazine_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."magazine"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "magazine_rels" ADD CONSTRAINT "magazine_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_magazine_v" ADD CONSTRAINT "_magazine_v_parent_id_magazine_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."magazine"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_magazine_v" ADD CONSTRAINT "_magazine_v_version_image_id_media_id_fk" FOREIGN KEY ("version_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_magazine_v" ADD CONSTRAINT "_magazine_v_version_author_id_authors_id_fk" FOREIGN KEY ("version_author_id") REFERENCES "public"."authors"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_magazine_v_rels" ADD CONSTRAINT "_magazine_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_magazine_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_magazine_v_rels" ADD CONSTRAINT "_magazine_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "magazine_image_idx" ON "magazine" USING btree ("image_id");
  CREATE INDEX "magazine_author_idx" ON "magazine" USING btree ("author_id");
  CREATE UNIQUE INDEX "magazine_slug_idx" ON "magazine" USING btree ("slug");
  CREATE INDEX "magazine_updated_at_idx" ON "magazine" USING btree ("updated_at");
  CREATE INDEX "magazine_created_at_idx" ON "magazine" USING btree ("created_at");
  CREATE INDEX "magazine__status_idx" ON "magazine" USING btree ("_status");
  CREATE INDEX "magazine_rels_order_idx" ON "magazine_rels" USING btree ("order");
  CREATE INDEX "magazine_rels_parent_idx" ON "magazine_rels" USING btree ("parent_id");
  CREATE INDEX "magazine_rels_path_idx" ON "magazine_rels" USING btree ("path");
  CREATE INDEX "magazine_rels_media_id_idx" ON "magazine_rels" USING btree ("media_id");
  CREATE INDEX "_magazine_v_parent_idx" ON "_magazine_v" USING btree ("parent_id");
  CREATE INDEX "_magazine_v_version_version_image_idx" ON "_magazine_v" USING btree ("version_image_id");
  CREATE INDEX "_magazine_v_version_version_author_idx" ON "_magazine_v" USING btree ("version_author_id");
  CREATE INDEX "_magazine_v_version_version_slug_idx" ON "_magazine_v" USING btree ("version_slug");
  CREATE INDEX "_magazine_v_version_version_updated_at_idx" ON "_magazine_v" USING btree ("version_updated_at");
  CREATE INDEX "_magazine_v_version_version_created_at_idx" ON "_magazine_v" USING btree ("version_created_at");
  CREATE INDEX "_magazine_v_version_version__status_idx" ON "_magazine_v" USING btree ("version__status");
  CREATE INDEX "_magazine_v_created_at_idx" ON "_magazine_v" USING btree ("created_at");
  CREATE INDEX "_magazine_v_updated_at_idx" ON "_magazine_v" USING btree ("updated_at");
  CREATE INDEX "_magazine_v_latest_idx" ON "_magazine_v" USING btree ("latest");
  CREATE INDEX "_magazine_v_rels_order_idx" ON "_magazine_v_rels" USING btree ("order");
  CREATE INDEX "_magazine_v_rels_parent_idx" ON "_magazine_v_rels" USING btree ("parent_id");
  CREATE INDEX "_magazine_v_rels_path_idx" ON "_magazine_v_rels" USING btree ("path");
  CREATE INDEX "_magazine_v_rels_media_id_idx" ON "_magazine_v_rels" USING btree ("media_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_magazine_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazine"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_magazine_id_idx" ON "payload_locked_documents_rels" USING btree ("magazine_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "magazine" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "magazine_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_magazine_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_magazine_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "magazine_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "magazine" CASCADE;
  DROP TABLE "magazine_rels" CASCADE;
  DROP TABLE "_magazine_v" CASCADE;
  DROP TABLE "_magazine_v_rels" CASCADE;
  DROP TABLE "magazine_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_magazine_fk";
  
  DROP INDEX "payload_locked_documents_rels_magazine_id_idx";
  ALTER TABLE "principles" ALTER COLUMN "provisional" SET DEFAULT true;
  ALTER TABLE "principles" ALTER COLUMN "intro" SET DEFAULT 'Estos son los compromisos con los que trabaja la redacción de Planta 14.';
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "magazine_id";
  DROP TYPE "public"."enum_magazine_kind";
  DROP TYPE "public"."enum_magazine_status";
  DROP TYPE "public"."enum__magazine_v_version_kind";
  DROP TYPE "public"."enum__magazine_v_version_status";`)
}
