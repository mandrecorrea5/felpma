import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Inscrição para terceiros (menores de idade).
 *
 * Cria o cadastro de dependentes (sem login, ligado à conta do responsável) e
 * liga cada inscrição ao menor inscrito. `inscrito_nome` congela o nome de quem
 * compete no momento do envio; `atleta_id` continua sendo a conta que responde
 * pela inscrição.
 */
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_dependentes_sexo" AS ENUM('F', 'M');
    CREATE TYPE "public"."enum_dependentes_parentesco" AS ENUM('filho', 'filha', 'enteado', 'enteada', 'neto', 'neta', 'sobrinho', 'sobrinha', 'tutelado', 'tutelada', 'outro');

    CREATE TABLE "dependentes" (
      "id" serial PRIMARY KEY NOT NULL,
      "nome" varchar NOT NULL,
      "data_nascimento" timestamp(3) with time zone NOT NULL,
      "sexo" "enum_dependentes_sexo" NOT NULL,
      "parentesco" "enum_dependentes_parentesco" NOT NULL,
      "responsavel_id" integer NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    ALTER TABLE "inscricoes" ADD COLUMN "dependente_id" integer;
    ALTER TABLE "inscricoes" ADD COLUMN "inscrito_nome" varchar;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "dependentes_id" integer;

    ALTER TABLE "dependentes" ADD CONSTRAINT "dependentes_responsavel_id_atletas_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."atletas"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "inscricoes" ADD CONSTRAINT "inscricoes_dependente_id_dependentes_id_fk" FOREIGN KEY ("dependente_id") REFERENCES "public"."dependentes"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_dependentes_fk" FOREIGN KEY ("dependentes_id") REFERENCES "public"."dependentes"("id") ON DELETE cascade ON UPDATE no action;

    CREATE INDEX "dependentes_responsavel_idx" ON "dependentes" USING btree ("responsavel_id");
    CREATE INDEX "dependentes_updated_at_idx" ON "dependentes" USING btree ("updated_at");
    CREATE INDEX "dependentes_created_at_idx" ON "dependentes" USING btree ("created_at");
    CREATE INDEX "inscricoes_dependente_idx" ON "inscricoes" USING btree ("dependente_id");
    CREATE INDEX "payload_locked_documents_rels_dependentes_id_idx" ON "payload_locked_documents_rels" USING btree ("dependentes_id");
  `)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "inscricoes" DROP CONSTRAINT "inscricoes_dependente_id_dependentes_id_fk";
    ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_dependentes_fk";
    DROP TABLE "dependentes" CASCADE;

    DROP INDEX "inscricoes_dependente_idx";
    DROP INDEX "payload_locked_documents_rels_dependentes_id_idx";
    ALTER TABLE "inscricoes" DROP COLUMN "dependente_id";
    ALTER TABLE "inscricoes" DROP COLUMN "inscrito_nome";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "dependentes_id";
    DROP TYPE "public"."enum_dependentes_sexo";
    DROP TYPE "public"."enum_dependentes_parentesco";
  `)
}
