import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Desde cuándo falla cada fuente externa de «Útil» (AEMET, 112, BDNS, BOE, DGT), para avisar a la administración si
// lleva más de 24 horas. Solo añade una columna vacía a la tabla de estado external_cache: no cambia ningún dato.

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "external_cache" ADD COLUMN IF NOT EXISTS "failing_since" timestamp(3) with time zone;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "external_cache" DROP COLUMN IF EXISTS "failing_since";`)
}
