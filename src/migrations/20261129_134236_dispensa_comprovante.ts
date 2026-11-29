import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_inscricoes_motivo_dispensa" AS ENUM('equipe-federacao', 'isencao-taxa', 'pago-fora', 'outro');
  ALTER TABLE "inscricoes" ADD COLUMN "comprovante_dispensado" boolean DEFAULT false;
  ALTER TABLE "inscricoes" ADD COLUMN "motivo_dispensa" "enum_inscricoes_motivo_dispensa";
  ALTER TABLE "inscricoes" ADD COLUMN "dispensa_em" timestamp(3) with time zone;
  ALTER TABLE "inscricoes" ADD COLUMN "dispensa_por_id" integer;
  ALTER TABLE "inscricoes" ADD CONSTRAINT "inscricoes_dispensa_por_id_users_id_fk" FOREIGN KEY ("dispensa_por_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "inscricoes_dispensa_por_idx" ON "inscricoes" USING btree ("dispensa_por_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "inscricoes" DROP CONSTRAINT "inscricoes_dispensa_por_id_users_id_fk";
  
  DROP INDEX "inscricoes_dispensa_por_idx";
  ALTER TABLE "inscricoes" DROP COLUMN "comprovante_dispensado";
  ALTER TABLE "inscricoes" DROP COLUMN "motivo_dispensa";
  ALTER TABLE "inscricoes" DROP COLUMN "dispensa_em";
  ALTER TABLE "inscricoes" DROP COLUMN "dispensa_por_id";
  DROP TYPE "public"."enum_inscricoes_motivo_dispensa";`)
}
