import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "competicoes" ADD COLUMN "chamada" varchar;
  -- O texto que vivia no global passa para a competição escolhida em Destaque,
  -- antes de o campo antigo sair: nada do que já estava escrito se perde.
  UPDATE "competicoes"
     SET "chamada" = "home"."texto_destaque"
    FROM "home"
   WHERE "competicoes"."id" = "home"."destaque_id"
     AND "competicoes"."chamada" IS NULL
     AND "home"."texto_destaque" IS NOT NULL;
  ALTER TABLE "home" DROP COLUMN "texto_destaque";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "home" ADD COLUMN "texto_destaque" varchar;
  ALTER TABLE "competicoes" DROP COLUMN "chamada";`)
}
