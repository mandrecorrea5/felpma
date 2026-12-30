import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pessoas_sexo" AS ENUM('F', 'M');
  CREATE TYPE "public"."enum_pessoas_status" AS ENUM('ativo', 'inativo');
  CREATE TYPE "public"."enum_clubes_status" AS ENUM('ativo', 'inativo');
  CREATE TYPE "public"."enum_filiacoes_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  CREATE TYPE "public"."enum_filiacoes_categoria" AS ENUM('sub13', 'sub15', 'sub17', 'sub20', 'adulto', 'master');
  CREATE TYPE "public"."enum_filiacoes_status" AS ENUM('solicitada', 'em-analise', 'ativa', 'suspensa', 'cancelada', 'rejeitada');
  CREATE TYPE "public"."enum_filiacoes_pagamento" AS ENUM('pendente', 'pago', 'isento');
  CREATE TYPE "public"."enum_arquivos_filiacao_tipo_documento" AS ENUM('comprovante-pagamento', 'identidade', 'cpf', 'foto', 'atestado-medico', 'autorizacao-responsavel', 'cref', 'certificado-arbitragem', 'estatuto', 'ata-eleicao', 'comprovante-endereco');
  CREATE TYPE "public"."enum_valores_filiacao_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  CREATE TYPE "public"."enum_valores_filiacao_categoria" AS ENUM('sub13', 'sub15', 'sub17', 'sub20', 'adulto', 'master');
  CREATE TYPE "public"."enum_filiacao_perfis_tipo" AS ENUM('atleta', 'tecnico', 'arbitro', 'clube');
  CREATE TABLE "pessoas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"cpf" varchar,
  	"cpf_hash" varchar,
  	"cpf_mascara" varchar,
  	"data_nascimento" timestamp(3) with time zone NOT NULL,
  	"sexo" "enum_pessoas_sexo" NOT NULL,
  	"email" varchar,
  	"telefone" varchar,
  	"cep" varchar,
  	"endereco" varchar,
  	"bairro" varchar,
  	"cidade" varchar,
  	"uf" varchar,
  	"status" "enum_pessoas_status" DEFAULT 'ativo',
  	"observacoes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "clubes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"razao_social" varchar,
  	"cnpj" varchar NOT NULL,
  	"cnpj_formatado" varchar,
  	"cep" varchar,
  	"endereco" varchar,
  	"bairro" varchar,
  	"cidade" varchar NOT NULL,
  	"uf" varchar NOT NULL,
  	"email" varchar,
  	"telefone" varchar,
  	"whatsapp" varchar,
  	"responsavel_id" integer NOT NULL,
  	"cargo_responsavel" varchar,
  	"logo_id" integer,
  	"status" "enum_clubes_status" DEFAULT 'ativo',
  	"observacoes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "filiacoes_consentimentos" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"finalidade" varchar,
  	"identificador" varchar,
  	"aceito" boolean,
  	"versao" varchar,
  	"texto_hash" varchar,
  	"texto" varchar,
  	"aceito_em" timestamp(3) with time zone,
  	"ip_hash" varchar,
  	"obrigatorio" boolean
  );
  
  CREATE TABLE "filiacoes_historico" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"campo" varchar,
  	"de" varchar,
  	"para" varchar,
  	"em" timestamp(3) with time zone,
  	"por" varchar,
  	"motivo" varchar
  );
  
  CREATE TABLE "filiacoes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"tipo" "enum_filiacoes_tipo" NOT NULL,
  	"temporada" numeric DEFAULT 2027 NOT NULL,
  	"categoria" "enum_filiacoes_categoria",
  	"status" "enum_filiacoes_status" DEFAULT 'solicitada' NOT NULL,
  	"pessoa_id" integer,
  	"clube_id" integer,
  	"clube_vinculado_id" integer,
  	"responsavel_id" integer,
  	"valor" numeric NOT NULL,
  	"pagamento" "enum_filiacoes_pagamento" DEFAULT 'pendente' NOT NULL,
  	"valida_de" timestamp(3) with time zone NOT NULL,
  	"valida_ate" timestamp(3) with time zone NOT NULL,
  	"numero_registro" varchar,
  	"rotulo" varchar,
  	"pix_copia_e_cola" varchar,
  	"comprovante_id" integer,
  	"comprovante_enviado_em" timestamp(3) with time zone,
  	"motivo_rejeicao" varchar,
  	"observacoes" varchar,
  	"solicitada_em" timestamp(3) with time zone,
  	"aprovada_em" timestamp(3) with time zone,
  	"aprovada_por_id" integer,
  	"pagamento_em" timestamp(3) with time zone,
  	"pagamento_por_id" integer,
  	"chave" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "arquivos_filiacao" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titulo" varchar NOT NULL,
  	"tipo_documento" "enum_arquivos_filiacao_tipo_documento" NOT NULL,
  	"valido_ate" timestamp(3) with time zone,
  	"filiacao_id" integer,
  	"pessoa_id" integer,
  	"clube_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "valores_filiacao" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"temporada" numeric DEFAULT 2027 NOT NULL,
  	"tipo" "enum_valores_filiacao_tipo" NOT NULL,
  	"categoria" "enum_valores_filiacao_categoria",
  	"valor" numeric NOT NULL,
  	"ativo" boolean DEFAULT true,
  	"rotulo" varchar,
  	"chave" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "config_filiacao" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"temporada_atual" numeric DEFAULT 2027 NOT NULL,
  	"filiacao_aberta" boolean DEFAULT false,
  	"publicar_valores" boolean DEFAULT false,
  	"pix_chave" varchar,
  	"pix_titular" varchar,
  	"pix_nome_recebedor" varchar DEFAULT 'FELPMA',
  	"pix_cidade" varchar DEFAULT 'SAO LUIS',
  	"texto_pagamento" varchar DEFAULT 'Pague o valor da filiação pelo Pix abaixo e envie o comprovante. A secretaria confere o pagamento e libera a filiação.',
  	"texto_comprovante" varchar DEFAULT 'Envie o comprovante em PDF, JPG ou PNG. Se pagou para outra pessoa, informe o nome no campo de observação.',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "centros" ADD COLUMN "clube_id" integer;
  ALTER TABLE "atletas" ADD COLUMN "pessoa_id" integer;
  ALTER TABLE "atletas" ADD COLUMN "cep" varchar;
  ALTER TABLE "atletas" ADD COLUMN "endereco" varchar;
  ALTER TABLE "atletas" ADD COLUMN "bairro" varchar;
  ALTER TABLE "dependentes" ADD COLUMN "cpf" varchar;
  ALTER TABLE "dependentes" ADD COLUMN "cpf_hash" varchar;
  ALTER TABLE "dependentes" ADD COLUMN "cpf_mascara" varchar;
  ALTER TABLE "dependentes" ADD COLUMN "pessoa_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "pessoas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "clubes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "filiacoes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "arquivos_filiacao_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "valores_filiacao_id" integer;
  ALTER TABLE "filiacao_perfis" ADD COLUMN "tipo" "enum_filiacao_perfis_tipo";
  ALTER TABLE "clubes" ADD CONSTRAINT "clubes_responsavel_id_pessoas_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "clubes" ADD CONSTRAINT "clubes_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes_consentimentos" ADD CONSTRAINT "filiacoes_consentimentos_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."filiacoes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "filiacoes_historico" ADD CONSTRAINT "filiacoes_historico_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."filiacoes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_clube_id_clubes_id_fk" FOREIGN KEY ("clube_id") REFERENCES "public"."clubes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_clube_vinculado_id_clubes_id_fk" FOREIGN KEY ("clube_vinculado_id") REFERENCES "public"."clubes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_responsavel_id_atletas_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."atletas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_comprovante_id_arquivos_filiacao_id_fk" FOREIGN KEY ("comprovante_id") REFERENCES "public"."arquivos_filiacao"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_aprovada_por_id_users_id_fk" FOREIGN KEY ("aprovada_por_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "filiacoes" ADD CONSTRAINT "filiacoes_pagamento_por_id_users_id_fk" FOREIGN KEY ("pagamento_por_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "arquivos_filiacao" ADD CONSTRAINT "arquivos_filiacao_filiacao_id_filiacoes_id_fk" FOREIGN KEY ("filiacao_id") REFERENCES "public"."filiacoes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "arquivos_filiacao" ADD CONSTRAINT "arquivos_filiacao_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "arquivos_filiacao" ADD CONSTRAINT "arquivos_filiacao_clube_id_clubes_id_fk" FOREIGN KEY ("clube_id") REFERENCES "public"."clubes"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "pessoas_cpf_hash_idx" ON "pessoas" USING btree ("cpf_hash");
  CREATE INDEX "pessoas_updated_at_idx" ON "pessoas" USING btree ("updated_at");
  CREATE INDEX "pessoas_created_at_idx" ON "pessoas" USING btree ("created_at");
  CREATE UNIQUE INDEX "clubes_cnpj_idx" ON "clubes" USING btree ("cnpj");
  CREATE INDEX "clubes_responsavel_idx" ON "clubes" USING btree ("responsavel_id");
  CREATE INDEX "clubes_logo_idx" ON "clubes" USING btree ("logo_id");
  CREATE INDEX "clubes_updated_at_idx" ON "clubes" USING btree ("updated_at");
  CREATE INDEX "clubes_created_at_idx" ON "clubes" USING btree ("created_at");
  CREATE INDEX "filiacoes_consentimentos_order_idx" ON "filiacoes_consentimentos" USING btree ("_order");
  CREATE INDEX "filiacoes_consentimentos_parent_id_idx" ON "filiacoes_consentimentos" USING btree ("_parent_id");
  CREATE INDEX "filiacoes_historico_order_idx" ON "filiacoes_historico" USING btree ("_order");
  CREATE INDEX "filiacoes_historico_parent_id_idx" ON "filiacoes_historico" USING btree ("_parent_id");
  CREATE INDEX "filiacoes_tipo_idx" ON "filiacoes" USING btree ("tipo");
  CREATE INDEX "filiacoes_temporada_idx" ON "filiacoes" USING btree ("temporada");
  CREATE INDEX "filiacoes_status_idx" ON "filiacoes" USING btree ("status");
  CREATE INDEX "filiacoes_pessoa_idx" ON "filiacoes" USING btree ("pessoa_id");
  CREATE INDEX "filiacoes_clube_idx" ON "filiacoes" USING btree ("clube_id");
  CREATE INDEX "filiacoes_clube_vinculado_idx" ON "filiacoes" USING btree ("clube_vinculado_id");
  CREATE INDEX "filiacoes_responsavel_idx" ON "filiacoes" USING btree ("responsavel_id");
  CREATE INDEX "filiacoes_pagamento_idx" ON "filiacoes" USING btree ("pagamento");
  CREATE UNIQUE INDEX "filiacoes_numero_registro_idx" ON "filiacoes" USING btree ("numero_registro");
  CREATE INDEX "filiacoes_comprovante_idx" ON "filiacoes" USING btree ("comprovante_id");
  CREATE INDEX "filiacoes_aprovada_por_idx" ON "filiacoes" USING btree ("aprovada_por_id");
  CREATE INDEX "filiacoes_pagamento_por_idx" ON "filiacoes" USING btree ("pagamento_por_id");
  CREATE UNIQUE INDEX "filiacoes_chave_idx" ON "filiacoes" USING btree ("chave");
  CREATE INDEX "filiacoes_updated_at_idx" ON "filiacoes" USING btree ("updated_at");
  CREATE INDEX "filiacoes_created_at_idx" ON "filiacoes" USING btree ("created_at");
  CREATE INDEX "arquivos_filiacao_filiacao_idx" ON "arquivos_filiacao" USING btree ("filiacao_id");
  CREATE INDEX "arquivos_filiacao_pessoa_idx" ON "arquivos_filiacao" USING btree ("pessoa_id");
  CREATE INDEX "arquivos_filiacao_clube_idx" ON "arquivos_filiacao" USING btree ("clube_id");
  CREATE INDEX "arquivos_filiacao_updated_at_idx" ON "arquivos_filiacao" USING btree ("updated_at");
  CREATE INDEX "arquivos_filiacao_created_at_idx" ON "arquivos_filiacao" USING btree ("created_at");
  CREATE UNIQUE INDEX "arquivos_filiacao_filename_idx" ON "arquivos_filiacao" USING btree ("filename");
  CREATE UNIQUE INDEX "valores_filiacao_chave_idx" ON "valores_filiacao" USING btree ("chave");
  CREATE INDEX "valores_filiacao_updated_at_idx" ON "valores_filiacao" USING btree ("updated_at");
  CREATE INDEX "valores_filiacao_created_at_idx" ON "valores_filiacao" USING btree ("created_at");
  ALTER TABLE "centros" ADD CONSTRAINT "centros_clube_id_clubes_id_fk" FOREIGN KEY ("clube_id") REFERENCES "public"."clubes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "atletas" ADD CONSTRAINT "atletas_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dependentes" ADD CONSTRAINT "dependentes_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_pessoas_fk" FOREIGN KEY ("pessoas_id") REFERENCES "public"."pessoas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_clubes_fk" FOREIGN KEY ("clubes_id") REFERENCES "public"."clubes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_filiacoes_fk" FOREIGN KEY ("filiacoes_id") REFERENCES "public"."filiacoes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_arquivos_filiacao_fk" FOREIGN KEY ("arquivos_filiacao_id") REFERENCES "public"."arquivos_filiacao"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_valores_filiacao_fk" FOREIGN KEY ("valores_filiacao_id") REFERENCES "public"."valores_filiacao"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "centros_clube_idx" ON "centros" USING btree ("clube_id");
  CREATE UNIQUE INDEX "atletas_pessoa_idx" ON "atletas" USING btree ("pessoa_id");
  CREATE UNIQUE INDEX "dependentes_cpf_hash_idx" ON "dependentes" USING btree ("cpf_hash");
  CREATE UNIQUE INDEX "dependentes_pessoa_idx" ON "dependentes" USING btree ("pessoa_id");
  CREATE INDEX "payload_locked_documents_rels_pessoas_id_idx" ON "payload_locked_documents_rels" USING btree ("pessoas_id");
  CREATE INDEX "payload_locked_documents_rels_clubes_id_idx" ON "payload_locked_documents_rels" USING btree ("clubes_id");
  CREATE INDEX "payload_locked_documents_rels_filiacoes_id_idx" ON "payload_locked_documents_rels" USING btree ("filiacoes_id");
  CREATE INDEX "payload_locked_documents_rels_arquivos_filiacao_id_idx" ON "payload_locked_documents_rels" USING btree ("arquivos_filiacao_id");
  CREATE INDEX "payload_locked_documents_rels_valores_filiacao_id_idx" ON "payload_locked_documents_rels" USING btree ("valores_filiacao_id");`)

  // Valores iniciais da temporada 2027. A tabela fica apenas no painel até a
  // federação ligar `publicar_valores`; o valor é copiado para cada filiação no
  // momento da solicitação e pode ser ajustado depois.
  await db.execute(sql`
    INSERT INTO "valores_filiacao" ("temporada", "tipo", "categoria", "valor", "ativo", "rotulo", "chave")
    VALUES
      (2027, 'atleta', 'sub13', 100, true, '2027 · Atleta · Sub-13', '2027:atleta:sub13'),
      (2027, 'atleta', 'sub15', 100, true, '2027 · Atleta · Sub-15', '2027:atleta:sub15'),
      (2027, 'atleta', 'sub17', 200, true, '2027 · Atleta · Sub-17', '2027:atleta:sub17'),
      (2027, 'atleta', 'sub20', 200, true, '2027 · Atleta · Sub-20', '2027:atleta:sub20'),
      (2027, 'atleta', 'adulto', 200, true, '2027 · Atleta · Adulto', '2027:atleta:adulto'),
      (2027, 'atleta', 'master', 200, true, '2027 · Atleta · Master', '2027:atleta:master'),
      (2027, 'tecnico', NULL, 150, true, '2027 · Treinador', '2027:tecnico:-'),
      (2027, 'arbitro', NULL, 0, true, '2027 · Árbitro', '2027:arbitro:-'),
      (2027, 'clube', NULL, 300, true, '2027 · Clube', '2027:clube:-')
    ON CONFLICT ("chave") DO NOTHING;
  `)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pessoas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "clubes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "filiacoes_consentimentos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "filiacoes_historico" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "filiacoes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "arquivos_filiacao" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "valores_filiacao" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "config_filiacao" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pessoas" CASCADE;
  DROP TABLE "clubes" CASCADE;
  DROP TABLE "filiacoes_consentimentos" CASCADE;
  DROP TABLE "filiacoes_historico" CASCADE;
  DROP TABLE "filiacoes" CASCADE;
  DROP TABLE "arquivos_filiacao" CASCADE;
  DROP TABLE "valores_filiacao" CASCADE;
  DROP TABLE "config_filiacao" CASCADE;
  ALTER TABLE "centros" DROP CONSTRAINT "centros_clube_id_clubes_id_fk";
  
  ALTER TABLE "atletas" DROP CONSTRAINT "atletas_pessoa_id_pessoas_id_fk";
  
  ALTER TABLE "dependentes" DROP CONSTRAINT "dependentes_pessoa_id_pessoas_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_pessoas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_clubes_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_filiacoes_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_arquivos_filiacao_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_valores_filiacao_fk";
  
  DROP INDEX "centros_clube_idx";
  DROP INDEX "atletas_pessoa_idx";
  DROP INDEX "dependentes_cpf_hash_idx";
  DROP INDEX "dependentes_pessoa_idx";
  DROP INDEX "payload_locked_documents_rels_pessoas_id_idx";
  DROP INDEX "payload_locked_documents_rels_clubes_id_idx";
  DROP INDEX "payload_locked_documents_rels_filiacoes_id_idx";
  DROP INDEX "payload_locked_documents_rels_arquivos_filiacao_id_idx";
  DROP INDEX "payload_locked_documents_rels_valores_filiacao_id_idx";
  ALTER TABLE "centros" DROP COLUMN "clube_id";
  ALTER TABLE "atletas" DROP COLUMN "pessoa_id";
  ALTER TABLE "atletas" DROP COLUMN "cep";
  ALTER TABLE "atletas" DROP COLUMN "endereco";
  ALTER TABLE "atletas" DROP COLUMN "bairro";
  ALTER TABLE "dependentes" DROP COLUMN "cpf";
  ALTER TABLE "dependentes" DROP COLUMN "cpf_hash";
  ALTER TABLE "dependentes" DROP COLUMN "cpf_mascara";
  ALTER TABLE "dependentes" DROP COLUMN "pessoa_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "pessoas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "clubes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "filiacoes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "arquivos_filiacao_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "valores_filiacao_id";
  ALTER TABLE "filiacao_perfis" DROP COLUMN "tipo";
  DROP TYPE "public"."enum_pessoas_sexo";
  DROP TYPE "public"."enum_pessoas_status";
  DROP TYPE "public"."enum_clubes_status";
  DROP TYPE "public"."enum_filiacoes_tipo";
  DROP TYPE "public"."enum_filiacoes_categoria";
  DROP TYPE "public"."enum_filiacoes_status";
  DROP TYPE "public"."enum_filiacoes_pagamento";
  DROP TYPE "public"."enum_arquivos_filiacao_tipo_documento";
  DROP TYPE "public"."enum_valores_filiacao_tipo";
  DROP TYPE "public"."enum_valores_filiacao_categoria";
  DROP TYPE "public"."enum_filiacao_perfis_tipo";`)
}
