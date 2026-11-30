import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// «Material de difusión» en «Tipo de derechos» de las imágenes (carteles, notas de prensa e imágenes facilitadas por
// organizadores o instituciones para su difusión). Solo añade un valor a la lista: no cambia ninguna imagen.

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_media_rights_type" ADD VALUE IF NOT EXISTS 'difusion';`)
}

// Sin vuelta atrás de datos: quitar el valor obligaría a cambiar las imágenes que ya lo usen. El valor de más no molesta
// a la versión anterior (no lo ofrece, pero lo lee).
export async function down(_args: MigrateDownArgs): Promise<void> {
  void _args;
}
