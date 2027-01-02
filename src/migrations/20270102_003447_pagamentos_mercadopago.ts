import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pagamentos_mercadopago_tipo" AS ENUM('parcela-filiacao', 'anuidade-filiacao', 'inscricao');
  CREATE TYPE "public"."enum_pagamentos_mercadopago_status" AS ENUM('approved', 'pending', 'in_process', 'authorized', 'in_mediation', 'rejected', 'cancelled', 'refunded', 'charged_back');
  CREATE TABLE "pagamentos_mercadopago" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"descricao" varchar NOT NULL,
  	"payment_id" varchar NOT NULL,
  	"external_reference" varchar NOT NULL,
  	"tipo" "enum_pagamentos_mercadopago_tipo" NOT NULL,
  	"status" "enum_pagamentos_mercadopago_status" NOT NULL,
  	"status_detalhe" varchar,
  	"quitou" boolean DEFAULT false,
  	"valor" numeric,
  	"metodo" varchar,
  	"aprovado_em" timestamp(3) with time zone,
  	"filiacao_id" integer,
  	"parcela_id" integer,
  	"atleta_id" integer,
  	"evento_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "pagamentos_mercadopago_id" integer;
  ALTER TABLE "pagamentos_mercadopago" ADD CONSTRAINT "pagamentos_mercadopago_filiacao_id_filiacoes_id_fk" FOREIGN KEY ("filiacao_id") REFERENCES "public"."filiacoes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pagamentos_mercadopago" ADD CONSTRAINT "pagamentos_mercadopago_parcela_id_parcelas_filiacao_id_fk" FOREIGN KEY ("parcela_id") REFERENCES "public"."parcelas_filiacao"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pagamentos_mercadopago" ADD CONSTRAINT "pagamentos_mercadopago_atleta_id_atletas_id_fk" FOREIGN KEY ("atleta_id") REFERENCES "public"."atletas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pagamentos_mercadopago" ADD CONSTRAINT "pagamentos_mercadopago_evento_id_competicoes_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."competicoes"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "pagamentos_mercadopago_payment_id_idx" ON "pagamentos_mercadopago" USING btree ("payment_id");
  CREATE INDEX "pagamentos_mercadopago_external_reference_idx" ON "pagamentos_mercadopago" USING btree ("external_reference");
  CREATE INDEX "pagamentos_mercadopago_status_idx" ON "pagamentos_mercadopago" USING btree ("status");
  CREATE INDEX "pagamentos_mercadopago_quitou_idx" ON "pagamentos_mercadopago" USING btree ("quitou");
  CREATE INDEX "pagamentos_mercadopago_filiacao_idx" ON "pagamentos_mercadopago" USING btree ("filiacao_id");
  CREATE INDEX "pagamentos_mercadopago_parcela_idx" ON "pagamentos_mercadopago" USING btree ("parcela_id");
  CREATE INDEX "pagamentos_mercadopago_atleta_idx" ON "pagamentos_mercadopago" USING btree ("atleta_id");
  CREATE INDEX "pagamentos_mercadopago_evento_idx" ON "pagamentos_mercadopago" USING btree ("evento_id");
  CREATE INDEX "pagamentos_mercadopago_updated_at_idx" ON "pagamentos_mercadopago" USING btree ("updated_at");
  CREATE INDEX "pagamentos_mercadopago_created_at_idx" ON "pagamentos_mercadopago" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_pagamentos_mercadopago_fk" FOREIGN KEY ("pagamentos_mercadopago_id") REFERENCES "public"."pagamentos_mercadopago"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_pagamentos_mercadopago_id_idx" ON "payload_locked_documents_rels" USING btree ("pagamentos_mercadopago_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pagamentos_mercadopago" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pagamentos_mercadopago" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_pagamentos_mercadopago_fk";
  
  DROP INDEX "payload_locked_documents_rels_pagamentos_mercadopago_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "pagamentos_mercadopago_id";
  DROP TYPE "public"."enum_pagamentos_mercadopago_tipo";
  DROP TYPE "public"."enum_pagamentos_mercadopago_status";`)
}
