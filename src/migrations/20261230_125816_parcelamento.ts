import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_parcelas_filiacao_status" AS ENUM('pendente', 'pago');
  ALTER TYPE "public"."enum_filiacoes_tipo" ADD VALUE 'atleta-social' BEFORE 'tecnico';
  ALTER TYPE "public"."enum_valores_filiacao_tipo" ADD VALUE 'atleta-social' BEFORE 'tecnico';
  ALTER TYPE "public"."enum_filiacao_perfis_tipo" ADD VALUE 'atleta-social' BEFORE 'tecnico';
  CREATE TABLE "parcelas_filiacao" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"filiacao_id" integer NOT NULL,
  	"numero" numeric NOT NULL,
  	"valor" numeric NOT NULL,
  	"vencimento" timestamp(3) with time zone NOT NULL,
  	"status" "enum_parcelas_filiacao_status" DEFAULT 'pendente' NOT NULL,
  	"pago_em" timestamp(3) with time zone,
  	"pago_por_id" integer,
  	"comprovante_id" integer,
  	"comprovante_enviado_em" timestamp(3) with time zone,
  	"pix_copia_e_cola" varchar,
  	"observacoes" varchar,
  	"rotulo" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "filiacoes" ADD COLUMN "quantidade_parcelas" numeric DEFAULT 1 NOT NULL;
  ALTER TABLE "arquivos_filiacao" ADD COLUMN "parcela" numeric;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "parcelas_filiacao_id" integer;
  ALTER TABLE "parcelas_filiacao" ADD CONSTRAINT "parcelas_filiacao_filiacao_id_filiacoes_id_fk" FOREIGN KEY ("filiacao_id") REFERENCES "public"."filiacoes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "parcelas_filiacao" ADD CONSTRAINT "parcelas_filiacao_pago_por_id_users_id_fk" FOREIGN KEY ("pago_por_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "parcelas_filiacao" ADD CONSTRAINT "parcelas_filiacao_comprovante_id_arquivos_filiacao_id_fk" FOREIGN KEY ("comprovante_id") REFERENCES "public"."arquivos_filiacao"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "parcelas_filiacao_filiacao_idx" ON "parcelas_filiacao" USING btree ("filiacao_id");
  CREATE INDEX "parcelas_filiacao_status_idx" ON "parcelas_filiacao" USING btree ("status");
  CREATE INDEX "parcelas_filiacao_pago_por_idx" ON "parcelas_filiacao" USING btree ("pago_por_id");
  CREATE INDEX "parcelas_filiacao_comprovante_idx" ON "parcelas_filiacao" USING btree ("comprovante_id");
  CREATE INDEX "parcelas_filiacao_updated_at_idx" ON "parcelas_filiacao" USING btree ("updated_at");
  CREATE INDEX "parcelas_filiacao_created_at_idx" ON "parcelas_filiacao" USING btree ("created_at");
  CREATE UNIQUE INDEX "filiacao_numero_idx" ON "parcelas_filiacao" USING btree ("filiacao_id","numero");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parcelas_filiacao_fk" FOREIGN KEY ("parcelas_filiacao_id") REFERENCES "public"."parcelas_filiacao"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_parcelas_filiacao_id_idx" ON "payload_locked_documents_rels" USING btree ("parcelas_filiacao_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "parcelas_filiacao" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "parcelas_filiacao" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_parcelas_filiacao_fk";
  
  ALTER TABLE "filiacoes" ALTER COLUMN "tipo" SET DATA TYPE text;
  DROP TYPE "public"."enum_filiacoes_tipo";
  CREATE TYPE "public"."enum_filiacoes_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  ALTER TABLE "filiacoes" ALTER COLUMN "tipo" SET DATA TYPE "public"."enum_filiacoes_tipo" USING "tipo"::"public"."enum_filiacoes_tipo";
  ALTER TABLE "valores_filiacao" ALTER COLUMN "tipo" SET DATA TYPE text;
  DROP TYPE "public"."enum_valores_filiacao_tipo";
  CREATE TYPE "public"."enum_valores_filiacao_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  ALTER TABLE "valores_filiacao" ALTER COLUMN "tipo" SET DATA TYPE "public"."enum_valores_filiacao_tipo" USING "tipo"::"public"."enum_valores_filiacao_tipo";
  ALTER TABLE "filiacao_perfis" ALTER COLUMN "tipo" SET DATA TYPE text;
  DROP TYPE "public"."enum_filiacao_perfis_tipo";
  CREATE TYPE "public"."enum_filiacao_perfis_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  ALTER TABLE "filiacao_perfis" ALTER COLUMN "tipo" SET DATA TYPE "public"."enum_filiacao_perfis_tipo" USING "tipo"::"public"."enum_filiacao_perfis_tipo";
  DROP INDEX "payload_locked_documents_rels_parcelas_filiacao_id_idx";
  ALTER TABLE "filiacoes" DROP COLUMN "quantidade_parcelas";
  ALTER TABLE "arquivos_filiacao" DROP COLUMN "parcela";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "parcelas_filiacao_id";
  DROP TYPE "public"."enum_parcelas_filiacao_status";`)
}
