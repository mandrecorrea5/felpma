# Assinatura digital — FELPMA (e-CPF Lívia Figueiredo Soares)

Assinatura dos dois documentos da FELPMA com o certificado **e-CPF A1** da
**Lívia Figueiredo Soares** (CPF 100.708.277-10), representante legal da
**Escola Brasil de Força**.

> **Situação atual (01/12/2026): assinaturas digitais retiradas.**
> A pedido, os documentos voltaram a circular **sem assinatura digital**; a
> Lívia vai assinar **à caneta**. Os arquivos para impressão são
> `termo-frustracao-assembleia-felpma-PARA-ASSINATURA.pdf` e
> `edital-convocacao-eleicao-felpma-v5-PARA-ASSINATURA.pdf`, ambos cópia
> byte a byte dos originais revisados, sem `/AcroForm`, campos ou carimbo.

## O que foi assinado (histórico)

| Documento | Arquivo assinado | Página do bloco | Revisão | Situação |
|---|---|---|---|---|
| Termo de Frustração e Certidão de Não Realização de AGO Eleitoral | `termo-frustracao-assembleia-felpma-ASSINADO-LIVIA.pdf` | 1 | 27/11/2026 | assinatura retirada |
| Edital de Convocação nº 02/2026 | `edital-convocacao-eleicao-felpma-v5-ASSINADO-LIVIA.pdf` | 2 | 30/11/2026 | assinatura retirada |

Os originais (`termo-frustracao-assembleia-felpma.docx.pdf` e
`edital-convocacao-eleicao-felpma-v5.docx.pdf`) **não foram alterados**.

### Revisão v5 do Edital (30/11/2026)

Data da eleição corrigida de **16/12/2026 (quarta-feira)** para
**14/12/2026 (segunda-feira)** — o dia da semana acompanhou a data, já que
14/12/2026 cai numa segunda-feira.

A correção foi feita **no próprio PDF**, não no `.docx`: o
`edital-convocacao-eleicao-felpma-v4.docx` está desatualizado em relação ao
PDF revisado (traz horários 09:00/09:30 e os blocos de assinatura em branco,
sem os nomes das entidades). Regerar a partir dele perderia esse conteúdo.

O `edital-convocacao-eleicao-felpma-v4-ASSINADO-LIVIA.pdf` fica **substituído**
por esta v5 e não deve mais circular.


## Especificação técnica

- **Padrão:** PAdES (ETSI EN 319 142-1), subfiltro `/ETSI.CAdES.detached`
- **Digest:** SHA-256 · **Chave:** RSA 2048 · **Key usage:** `non_repudiation`
- **Cobertura:** arquivo inteiro (`ENTIRE_FILE`) — nenhuma alteração posterior é possível
- **Carimbo do tempo:** RFC 3161, TSA DigiCert (`http://timestamp.digicert.com`)
- **Assinatura visível** posicionada dentro do bloco da Lívia, sem sobrepor texto existente

Cadeia de certificação:

```
LIVIA FIGUEIREDO SOARES:10070827710   (e-CPF A1, 27/11/2026 → 27/11/2027)
  └── AC SERPRORFBv5
        └── AC Secretaria da Receita Federal do Brasil v4
              └── Autoridade Certificadora Raiz Brasileira v5  (ICP-Brasil)
```

## Verificação

```bash
python3 verificar.py                  # os dois PDFs assinados
python3 verificar.py arquivo.pdf      # um arquivo específico
```

O verificador roda **offline**, ancorando apenas nos certificados públicos
`icp-brasil-acraiz-v5.pem` e `digicert-assured-id-root.pem`. Sai com código 0
quando todas as assinaturas estão íntegras e confiáveis.

Também é possível conferir em:

- **Adobe Acrobat Reader** — painel "Assinaturas"
- **validar.iti.gov.br** — validador oficial do ICP-Brasil

## Como reassinar / assinar outros documentos

```bash
# 1. criar o ambiente (uma vez)
python3 -m venv .sign-venv
.sign-venv/bin/python -m pip install "pyHanko[opentype]" pypdf pymupdf

# 2. assinar (pede a senha do .pfx de forma oculta)
.sign-venv/bin/python assinar_pdf.py                 # todos os documentos
.sign-venv/bin/python assinar_pdf.py --job edital    # só o edital

# ou, para conferir o layout antes, sem gastar carimbo do tempo:
.sign-venv/bin/python assinar_pdf.py --preview       # grava em /tmp/felpma-preview
```

A senha nunca é gravada em disco: o script lê de `PFXPASS` (variável de
ambiente) ou pergunta no terminal com `getpass`.

Os documentos, páginas e coordenadas do carimbo ficam na lista `JOBS` em
`assinar_pdf.py`. As coordenadas vieram da posição real do texto no PDF (linha
de assinatura em `y=125.9` no termo e `y=418.0` no edital, coluna em `x=237.6`).

### Corrigir texto de um PDF cujo `.docx` está desatualizado

`ajustar_data_edital.py` é o patch usado na revisão v5: como o PDF vem do Word
com posicionamento glifo a glifo (Cambria em subconjunto, codificação
Identity-H de 2 bytes), a correção troca CIDs e recalcula os deslocamentos a
partir da tabela `/W` da fonte. Serve de modelo para outras correções pontuais
— ajuste as strings e as coordenadas no topo do script.


### Assinar com os outros representantes

José Ribamar de Melo Matos e Michelle Costa Macedo ainda precisam assinar
(blocos deles estão em branco). Para manter **um único PDF com várias
assinaturas**, cada um deve assinar o arquivo que já contém a assinatura da
Lívia — a assinatura é incremental. Basta ajustar em `JOBS`/no script:

- `CERT_PFX` → o `.pfx` do novo signatário
- `SIGNER_NAME`, `SIGNER_CPF`
- `field` → um nome único de campo
- `box` → coluna do respectivo bloco (`x ≈ 69.6` ou `x ≈ 405.6`)

## Detalhe sobre a fonte do carimbo

`fonts/Arial-upem1000.ttf` é a Arial do sistema convertida de 2048 para 1000
unidades/em com `fontTools`. O pyHanko posiciona glifos assumindo 1000 upem;
com a fonte original em 2048 o texto do carimbo sai com espaçamento dobrado e
transborda a caixa.

## Observações

- O carimbo do tempo é da DigiCert, uma TSA pública reconhecida, mas **não** é
  uma ACT credenciada pelo ICP-Brasil. A assinatura PAdES continua válida e
  verificável; se o registro em cartório exigir ACT credenciada, é possível
  reassinar com uma.
- A senha do `.pfx` foi informada durante a sessão — vale rotacioná-la, como
  já estava previsto.
