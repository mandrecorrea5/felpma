import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Dados auxiliares do parcelamento e do Atleta Social.
 *
 * 1. Cria a linha de Atleta Social (valor zero, editável) para cada temporada
 *    que já tem tabela de valores. A secretaria pode definir outro valor em
 *    Filiação › Valores de filiação; Atleta Social não parcela.
 * 2. Converte filiações pagas antigas (1x) em uma única parcela, para que a
 *    filiação continue podendo ser ativada/consultada pelo novo controle.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    INSERT INTO "valores_filiacao" (
      "temporada",
      "tipo",
      "categoria",
      "valor",
      "ativo",
      "rotulo",
      "chave",
      "updated_at",
      "created_at"
    )
    SELECT DISTINCT
      v."temporada",
      'atleta-social'::"enum_valores_filiacao_tipo",
      NULL::"enum_valores_filiacao_categoria",
      0,
      true,
      v."temporada"::text || ' · Atleta Social',
      v."temporada"::text || ':atleta-social:-',
      now(),
      now()
    FROM "valores_filiacao" v
    WHERE v."tipo" <> 'atleta-social'
      AND NOT EXISTS (
        SELECT 1
        FROM "valores_filiacao" s
        WHERE s."temporada" = v."temporada"
          AND s."tipo" = 'atleta-social'
      )
    ON CONFLICT ("chave") DO NOTHING;
  `)

  await db.execute(sql`
    INSERT INTO "parcelas_filiacao" (
      "filiacao_id",
      "numero",
      "valor",
      "vencimento",
      "status",
      "pago_em",
      "pago_por_id",
      "comprovante_id",
      "comprovante_enviado_em",
      "pix_copia_e_cola",
      "rotulo",
      "updated_at",
      "created_at"
    )
    SELECT
      f."id",
      1,
      f."valor",
      COALESCE(f."solicitada_em", f."created_at"),
      CASE
        WHEN f."pagamento" = 'pago' THEN 'pago'::"enum_parcelas_filiacao_status"
        ELSE 'pendente'::"enum_parcelas_filiacao_status"
      END,
      f."pagamento_em",
      f."pagamento_por_id",
      f."comprovante_id",
      f."comprovante_enviado_em",
      CASE
        WHEN f."pagamento" = 'pendente' THEN f."pix_copia_e_cola"
        ELSE NULL
      END,
      'Parcela 1 · ' || COALESCE(f."rotulo", 'Filiação'),
      now(),
      COALESCE(f."created_at", now())
    FROM "filiacoes" f
    WHERE f."tipo" <> 'arbitro'
      AND f."valor" > 0
      AND f."pagamento" IN ('pendente', 'pago')
      AND NOT EXISTS (
        SELECT 1
        FROM "parcelas_filiacao" p
        WHERE p."filiacao_id" = f."id"
      );
  `)

  await db.execute(sql`
    UPDATE "arquivos_filiacao"
    SET "parcela" = 1
    WHERE "tipo_documento" = 'comprovante-pagamento'
      AND "parcela" IS NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DELETE FROM "valores_filiacao" WHERE "tipo" = 'atleta-social';
  `)
}
