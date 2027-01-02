# Discovery — Federação de atletas, técnicos, árbitros e clubes + filiação na área do filiado

**Projeto:** FELPMA — Next.js 16.3.3 + Payload CMS 3.91 + Postgres 16 (`main` @ `413f1f0`)
**Data:** 29/11/2026 · versão 1.0
**Status:** discovery concluído. Nenhum código de produção foi alterado. A seção 9 registra um
spike descartável que validou o modelo no Payload/Postgres reais.

> **Atualização 18/12/2026:** o módulo foi implementado. A seção **Filiação** do README descreve a operação (Pessoas, Clubes, Filiações, Arquivos de filiação, Valores de filiação, Configurações de filiação), o QR Pix, o comprovante, o fluxo de menores pelo responsável, o árbitro sem pagamento e o clube pela secretaria. O que ficou para depois está listado no próprio README.
>
> **Atualização 29/12/2026:** incluído o papel `secretaria` (acesso ao grupo Filiação, leitura em Cadastros/Inscrições, conteúdo e globais, e só o próprio usuário), com a migração `20261229_215518_secretaria` (enum de perfis + `pessoas.cpf` NOT NULL). A matriz de permissões e o painel da secretaria têm verificações próprias (`pnpm verificar:permissoes` e `pnpm e2e:secretaria`).
>
> **Atualização 30/12/2026:** parcelamento da anuidade em até 3x para **Atleta (regular)** e **Treinador**, com vencimentos mensais, Pix e comprovante por parcela e controle em **Filiação › Parcelas de filiação**; a filiação só pode ficar **Ativa** quando todas as parcelas estiverem pagas. **Atleta Social** virou modalidade própria (tarifa configurável, podendo ser gratuita) e não parcela. Migrações `20261230_125816_parcelamento` e `20261230_125922_atleta_social_valor` (dados).
>
> **Atualização 31/12/2026:** carteirinha virtual na área do atleta para filiação **Ativa** (titular e dependentes), com QR para verificação pública assinada em `/verificar-filiacao/<token>`, PDF em tamanho ID-1 e suporte condicional a Apple Wallet (`APPLE_WALLET_*`) e Google Wallet (`GOOGLE_WALLET_*`). A verificação pública nunca exibe CPF, nascimento, endereço ou e-mail.

> **Aviso:** a parte de LGPD deste documento é orientação de engenharia para implementar
> controles técnicos. Ela **não substitui** parecer jurídico nem a atuação do encarregado (DPO)
> da federação. Bases legais, prazos de retenção e o texto do consentimento precisam de
> validação da assessoria jurídica antes de ir ao ar.

**Como ler:** as seções 1–3 respondem "é possível?"; 4–8 são o desenho; 9 é a prova
técnica; 10–14 são o plano; 15 são as decisões que preciso de você.

---

## 1. Resumo executivo

**O que você pediu.** Começar a federar atletas, técnicos, árbitros e clubes e, a partir disso,
mostrar na área do atleta as informações da filiação dele — ou seja, ligar a área do atleta à
área do filiado.

**Resposta curta: sim, é possível — e não há bloqueio de plataforma.** O Payload 3.91 e o
Postgres 16 já entregam tudo de que o módulo precisa: coleções novas, relações com a coleção de
autenticação, índice único, upload privado, versões, hooks, transações e migrations. O spike da
seção 9 confirmou na prática o modelo proposto, inclusive o controle de acesso "o atleta vê só a
própria filiação" e a regra "uma filiação por papel e temporada".

**O problema não é a tela; é o domínio.** Hoje **não existe registro de filiação no banco**:

- a página `/filiacao` é **conteúdo editorial** (perfis, documentos, anuidade, FAQ), com um link
  externo/contato para "iniciar filiação";
- `centros` tem um checkbox chamado **"Filiação ativa"**, mas ele não é um registro: não tem
  número, validade, anuidade, documento nem histórico;
- `atletas` é a **conta** do site, não a filiação — e hoje não há nenhum campo que diga "esta
  pessoa é filiada", "até quando" ou "a qual clube";
- técnicos e árbitros só existem como **rótulos** em `convocacoes` e como texto no seed; não são
  entidades;
- clube não existe como entidade: `centros` é o diretório público de CTs e `resultados` guarda o
  clube como texto livre.

Ou seja: o elo atleta → filiado **não pode ser derivado** do que existe. Ele precisa ser criado.

**Recomendação.** Separar **registro** de **acesso**:

```
              atletas (conta)
                    │ (opcional)
                    ▼
pessoas (atleta, técnico, árbitro)     clubes
        \                              /
         \____ filiacoes (temporada) __/
                        │
             arquivos-filiacao (privado)
```

A conta continua sendo `atletas` (login, senha, sessão, cookie próprio). O registro esportivo
passa a ser `pessoas` + `clubes`, e a filiação é uma linha anual em `filiacoes`, ligada a um ou
outro. A área do atleta lê `atleta.pessoa → filiações` e mostra número, papel, temporada,
validade, clube, anuidade, documentos e histórico. Quem não tem conta (técnico, árbitro, clube)
também pode ser federado pela secretaria — e, se quiser acesso depois, reivindica a conta.

**Por que não colocar os campos direto em `atletas`.** Funciona em 1–2 dias e resolve a tela,
mas vira um beco sem saída: não registra técnico/árbitro/clube sem conta, não guarda histórico
de renovação, não separa "conta ativa" de "filiação ativa", não tem documentos nem número
auditável. O custo de migrar depois é maior do que fazer a entidade certa agora.

**Esforço indicativo** (uma pessoa, com o padrão atual do projeto):

| Entrega | Dias |
|---|---|
| Fase 1 — MVP: registro + filiação + área "Minha filiação" (atleta e clube mínimo) | 6–9 |
| Fase 2 — os quatro perfis, solicitação online, documentos, permissões | 12–18 |
| Fase 3 — anuidade/renovação assistida, carteirinha/QR, verificação pública, integrações | 10–15 |
| **Total** | **28–42** |

O trabalho jurídico (texto de consentimento, retenção, regras de menores, transferência) corre em
paralelo e não está nessa conta.

**Decisão que trava o resto:** o que "federar" significa para a federação — registro local
(esta proposta) ou espelho/integração com o sistema da Confederação (CBW)? A seção 15 começa por
aí. A recomendação é começar local, com exportação/importação, e tratar integração como fase 3.

---

## 2. Entendimento do pedido

### 2.1 O que "federar" quer dizer aqui

Neste documento, **federar** é o ato de registrar/filiar uma pessoa ou um clube à FELPMA por uma
temporada, com número de registro, validade, anuidade e documentos — o mesmo sentido de
"filiação" que já aparece em `/filiacao` e no README. **Não** é arquitetura federada, multi-tenant
ou compartilhamento de dados entre federações.

| Pedido | Interpretação | Como será atendido |
|---|---|---|
| Federar atletas | Registro anual do atleta, com número e validade | `pessoas` (papel `atleta`) + `filiacoes` |
| Federar técnicos | Registro do profissional, com CREF e vínculo com clube | `pessoas` (papel `tecnico`) + `filiacoes` |
| Federar árbitros | Registro do árbitro, com curso/certificado | `pessoas` (papel `arbitro`) + `filiacoes` |
| Federar clubes | Registro da entidade, com CNPJ, responsável e CTs | `clubes` + `filiacoes` (tipo `clube`) |
| Área do atleta mostra a filiação | Card/resumo na área e página de detalhe | `/area` + `/area/filiacao` |
| Ligação com a área do filiado | Uma conta pode ter um ou mais papéis e filiações | `atletas.pessoa` → `pessoas.filiacoes` |
| Renovação | Nova temporada, novo registro, histórico preservado | `filiacoes` por `temporada` |
| Anuidade | Status de pagamento + comprovante | `pagamento` + `arquivos-filiacao` |
| Documentos | Upload privado por perfil, com validade | `arquivos-filiacao` |
| Verificação | Conferir se o registro está ativo | Fase 3: página pública + QR |

### 2.2 Personas

| Persona | O que precisa | Onde entra |
|---|---|---|
| Atleta | Ver a filiação, renovar, enviar comprovante, baixar comprovante/carteirinha | `/area`, `/area/filiacao` |
| Técnico | Ver o registro, CREF, clube vinculado, renovar | `/area/filiacao` |
| Árbitro | Ver o registro, certificado, renovar | `/area/filiacao` |
| Clube / CT | Ser federado, manter responsável e documentos | Painel (secretaria); fase 3: área do clube |
| Secretaria da federação | Cadastrar, analisar, aprovar, renovar, cobrar, exportar | Painel → grupo **Filiação** |
| Diretoria | Ver números, vencimentos, inadimplência | Painel → painel de filiação |
| Organizador de evento | Conferir se o atleta pode competir | Verificação pública / inscrição |
| Público | Confirmar um registro sem ver dados pessoais | `/filiacao/verificar` (fase 3) |

### 2.3 Jornadas principais

1. **Atleta que já tem conta e nunca se filiou.** Entra em `/area`, vê o card "Você ainda não é
   filiado", escolhe o perfil, preenche a solicitação, anexa documentos, aceita o consentimento e
   acompanha a análise.
2. **Atleta que já é filiado.** Entra em `/area`, vê "Filiação 2026 · Atleta · válida até
   31/12/2026 · CT X", com anuidade paga/pendente e documentos. Pode ver o histórico, baixar o
   comprovante e renovar quando a janela abrir.
3. **Técnico/árbitro sem conta.** A secretaria cadastra a pessoa e a filiação no painel; o
   profissional recebe um e-mail para criar a conta e reivindicar o registro (CPF + e-mail).
4. **Clube.** A secretaria cadastra o clube, o responsável e os CTs; aprova a filiação do clube.
   O responsável, se tiver conta, vê o clube na área (fase 3).
5. **Renovação.** Na virada de temporada, a secretaria dispara a campanha; o filiado vê
   "Renovação 2027 disponível", paga a anuidade e envia o comprovante; a secretaria aprova e o
   novo número é gerado.

---

## 3. O que existe hoje (fatos verificados no código)

### 3.1 Inventário

| Peça | O que é hoje | Onde | O que falta para a filiação |
|---|---|---|---|
| `atletas` | Conta de autenticação **e** perfil do atleta; CPF cifrado + índice cego; status `pendente/ativo/bloqueado`; aprovação e sessões | [`Atletas.ts`](../src/collections/Atletas.ts) | Não tem filiação, número, validade, clube, histórico nem documentos |
| `filiacao` (global) | Página editorial: perfis, documentos, anuidade, passos, FAQ, link externo | [`Filiacao.ts`](../src/globals/Filiacao.ts) | Não grava nada; o CTA cai em `/contato` quando não há link externo |
| `/filiacao` | Página pública que lê o global e mostra os perfis | [`page.tsx`](<../src/app/(frontend)/filiacao/page.tsx>) | Não tem formulário, login, protocolo nem acompanhamento |
| `centros` | Diretório público de CTs: endereço, mapa, técnico, tags, `ativo` rotulado **"Filiação ativa"** | [`Centros.ts`](../src/collections/Centros.ts#L114-L119) | Não tem CNPJ, responsável legal, validade, número nem vínculo com atletas |
| `convocacoes` | Convocações em PDF, com tipo `atletas/tecnicos/arbitros` | [`Convocacoes.ts`](../src/collections/Convocacoes.ts#L24-L30) | O tipo é um rótulo; não aponta para pessoas |
| `resultados` | Resultados por atleta, com **clube como texto** | [`Resultados.ts`](../src/collections/Resultados.ts) | Não há clube normalizado |
| `inscricoes` | Inscrição ligada a `atletas` e a um evento; regra de disponibilidade centralizada | [`Inscricoes.ts`](../src/collections/Inscricoes.ts#L502-L520), [`estado.ts`](../src/lib/inscricoes/estado.ts) | Não pergunta se o atleta é filiado |
| `users` | Usuários do painel: `admin` e `editor` | [`Users.ts`](../src/collections/Users.ts#L25-L43) | Não existe papel `secretaria` nem acesso restrito ao módulo |
| `/area` | Login próprio, formulários, inscrições, comprovantes, meus dados, consentimentos, privacidade | [`area/page.tsx`](<../src/app/(frontend)/area/page.tsx>) | Não tem rota, card nem consulta de filiação |
| `access` | Isolamento por coleção (`users` × `atletas`) | [`access/index.ts`](../src/access/index.ts#L45-L58) | Não há regra "dono da filiação" |
| Upload privado | `arquivos-inscricao` com `read` só do painel e download pela rota do atleta | [`ArquivosInscricao.ts`](../src/collections/ArquivosInscricao.ts) | Não serve para documentos de filiação (campo `inscricao` obrigatório) |
| LGPD | Consentimentos com texto/hash/data/IP, expurgo por retenção, auditoria por log | [`consentimento.ts`](../src/lib/inscricoes/consentimento.ts), [`auditoria.ts`](../src/lib/lgpd/auditoria.ts) | Não há consentimento nem retenção de filiação |
| PDF | Geração de comprovante de inscrição com `pdfkit` | [`comprovante-inscricao.ts`](../src/lib/inscricoes/comprovante-inscricao.ts) | Não há comprovante de filiação nem carteirinha |
| Migrations | 18 migrations; produção usa `push: false` e roda as pendentes no boot | [`payload.config.ts`](../src/payload.config.ts#L86-L92), [`migrations/`](../src/migrations) | Nenhuma tabela de filiação |

### 3.2 O que **não** existe

- Registro de filiação (linha no banco) para pessoa ou clube.
- Número de registro, temporada, validade, status de filiação.
- Histórico de filiações e renovações.
- Entidade "clube" separada de "centro de treinamento".
- Cadastro de técnico e de árbitro como pessoas.
- Documentos por perfil (atestado, CREF, certificado de arbitragem, estatuto do clube).
- Anuidade, comprovante e conferência de pagamento da filiação.
- Verificação pública de registro.
- Carteirinha digital.
- Papel de secretaria no painel.
- Vínculo entre a área do atleta e qualquer registro de filiação.

### 3.3 O que isso significa

A área do atleta **até pode** exibir um texto institucional sobre filiação, mas não pode exibir
"a sua filiação" sem que exista um registro. Qualquer tentativa de mostrar número/validade hoje
seria dado inventado, planilha paralela ou digitação manual — exatamente o que o módulo vem
substituir.

Também há duas fontes de verdade a reconciliar:

1. **`centros.ativo`** se chama "Filiação ativa", mas é só um interruptor de exibição pública.
   Quando existir `clubes`, esse campo precisa virar derivado (ou ser renomeado para "Exibir no
   site") para não haver dois lugares dizendo se o clube é filiado.
2. **`resultados.linhas.clube`** e **`convocacoes.detalhe`** guardam clube/pessoa como texto. A
   normalização para `clubes`/`pessoas` pode ficar para a fase 3, mas o modelo novo precisa
   nascer sabendo que esses textos existem.

---

## 4. Decisões de arquitetura (ADRs curtos)

### ADR 1 — Registro separado do acesso

**Contexto.** A conta (`atletas`) é autenticação, sessão e cookie. A filiação é um vínculo
esportivo anual, que pode existir sem conta (técnico cadastrado pela secretaria) e pode
sobreviver à conta (histórico, obrigação legal).

**Decisão.** `pessoas` e `clubes` são o registro; `atletas` é a conta. A conta aponta para a
pessoa (`atletas.pessoa`), nunca o contrário como fonte de verdade.

**Consequência.** Dá para federar quem não tem e-mail/conta. A conta pode ser criada depois, por
reivindicação (CPF + e-mail). A área lê o registro, não o perfil da conta.

### ADR 2 — Pessoa e clube são entidades diferentes

**Contexto.** Clube tem CNPJ, estatuto, responsável legal e CTs; pessoa tem CPF, nascimento,
sexo e documentos pessoais. Misturar os dois em uma coleção "filiados" obriga a deixar metade
dos campos opcional e a criar validações condicionais em tudo.

**Decisão.** `pessoas` (indivíduos) e `clubes` (entidades) separados; `filiacoes` aponta para um
ou outro com dois campos tipados (`pessoa`, `clube`), validando "exatamente um".

**Consequência.** Consultas e permissões ficam simples (`{ pessoa: { equals } }`), sem relação
polimórfica. O custo é uma linha de validação no hook.

### ADR 3 — Uma filiação por papel e temporada; histórico preservado

**Contexto.** A mesma pessoa pode ser atleta e técnica; o mesmo clube pode ter filiação própria;
a renovação é anual.

**Decisão.** Cada linha de `filiacoes` é `(pessoa|clube, tipo, temporada)`. A combinação é única
(índice cego `chave`). Renovação = nova linha na temporada seguinte. Cancelamento = mudança de
status na linha existente, não nova linha.

**Consequência.** Histórico completo e consulta "qual era a filiação em 2026" trivial. O índice
único impede duplicidade por clique duplo ou importação repetida.

### ADR 4 — Conta ativa ≠ filiação ativa

**Contexto.** Hoje `atletas.status` (`pendente/ativo/bloqueado`) é a situação da conta. A
filiação tem outro ciclo: `solicitada → em-analise → ativa → suspensa/cancelada` (a situação
`vencida` é calculada pelas datas, não é um status digitado).

**Decisão.** Não reutilizar `atletas.status` para filiação. A área mostra os dois de forma
distinta: "Conta ativa" e "Filiação ativa/vencida".

**Consequência.** Um atleta pode ter conta ativa e filiação vencida (e continuar navegando, mas
não competir). Um técnico pode ter filiação ativa e conta pendente (cadastrado pela secretaria).

### ADR 5 — CPF em uma única fonte

**Contexto.** `atletas.cpf` é cifrado e `atletas.cpfHash` é único. Se `pessoas` também guardar
CPF, passam a existir duas unicidades que o banco não cruza.

**Decisão.** O CPF canônico vai para `pessoas` (cifrado + `cpfHash` único + máscara). A conta
`atletas` mantém a referência `pessoa` e, na transição, pode manter uma cópia de compatibilidade
sincronizada por hook. Nenhuma criação de pessoa pode ignorar a checagem de CPF existente.

**Consequência.** Uma pessoa = um CPF = uma linha em `pessoas`, mesmo que tenha conta, filiação
de atleta e filiação de técnico. O maior risco é a migração dos CPFs já existentes; a seção 8.4
descreve o backfill e o tratamento de colisão.

### ADR 6 — Documentos privados em coleção própria

**Contexto.** `arquivos-inscricao` exige `inscricao` e é amarrado ao fluxo de inscrição.
Documento de filiação tem outro dono (pessoa/clube), outra validade (atestado médico) e outra
retenção.

**Decisão.** Nova coleção `arquivos-filiacao`, upload privado, `read` só do painel e download
pela rota da área com checagem de dono. Mesmo padrão de [`ArquivosInscricao.ts`](../src/collections/ArquivosInscricao.ts).

**Consequência.** Não mistura atestado de inscrição com atestado de filiação; o expurgo e a
auditoria ficam por coleção.

### ADR 7 — Número de registro imutável e gerado no servidor

**Contexto.** Número de registro é público, verificável e não pode ser reatribuído. Contar
linhas para gerar o próximo número tem corrida.

**Decisão.** Formato legível por temporada e tipo (ex.: `FELPMA-2026-ATL-0001`), gerado no
servidor no momento da aprovação (ou na criação, como provisório). A garantia de unicidade é o
índice `unique`; em caso de colisão, o servidor tenta de novo. O `id` interno nunca é o número
público.

**Consequência.** Número estável para carteirinha, verificação e ofícios. A geração precisa de
uma sequência confiável (seção 8.5).

### ADR 8 — Validade calculada, não digitada

**Contexto.** Status digitado à mão vence sozinho e ninguém percebe; a área mostraria "ativa"
para uma filiação vencida.

**Decisão.** Guardar `validaDe`, `validaAte` e um status administrativo (`ativa`, `suspensa`,
`cancelada`). A "situação" exibida é calculada na leitura: `vencida` quando `hoje > validaAte`,
`ativa` quando dentro da janela. Um campo virtual `situacao` replica o padrão de
`situacaoComprovante` em [`Inscricoes.ts`](../src/collections/Inscricoes.ts).

**Consequência.** Nada de cron obrigatório no MVP; o cron de avisos de vencimento entra na fase 3.

### ADR 9 — A área é do filiado; a rota continua `/area`

**Contexto.** A rota `/area` e o cookie `felpma-atleta` estão espalhados pelo site. Renomear a
rota quebra links, e-mails e analytics.

**Decisão.** Manter `/area`, o cookie e a coleção `atletas`; mudar apenas o rótulo visível para
**"Área do filiado"** e acrescentar `/area/filiacao`. Quem só tem conta de atleta continua
entrando no mesmo lugar.

**Consequência.** Zero migração de URL. A nomenclatura "atleta" fica no código por um tempo
(como já acontece em `Atletas`), mas o produto fala "filiado".

### ADR 10 — A inscrição pode exigir filiação, mas quem decide é o evento

**Contexto.** Nem todo evento exige filiação (festival, clínica, evento aberto). A regra de
disponibilidade já é centralizada em [`estado.ts`](../src/lib/inscricoes/estado.ts) e aplicada
na página, no formulário e na server action.

**Decisão.** Novo campo `exigirFiliacao` em `competicoes` (desligado por padrão) e um novo estado
`sem-filiacao` em `estadoInscricao`, com contexto `filiacaoAtiva`. A checagem acontece também na
server action, como as demais.

**Consequência.** A federação liga a exigência quando a base estiver pronta, sem travar os
eventos de 2026 que já estão abertos.

### ADR 11 — Papel `secretaria` no painel

**Contexto.** Hoje todo usuário do painel é `admin` ou `editor`; `authenticated` libera qualquer
um para editar qualquer coleção. A secretaria não deveria editar notícias nem usuários.

**Decisão.** Adicionar o papel `secretaria`, com acesso ao grupo **Filiação** e leitura do
restante. Criar helpers de acesso por papel em [`access/index.ts`](../src/access/index.ts), sem
afrouxar `doPainel`.

**Consequência.** Menor privilégio e trilha de quem aprovou. Exige revisar os `authenticated`
das coleções de conteúdo (hoje qualquer `users` passa).

### ADR 12 — `clubes` e `centros` são coisas diferentes, com vínculo

**Contexto.** O site chama os CTs de "clubes filiados", mas `centros` não tem CNPJ, responsável
legal nem filiação. Um clube pode ter mais de um CT; um CT pode ser independente.

**Decisão.** `clubes` é o registro legal/federativo; `centros` continua sendo o diretório
público, com um campo opcional `clube`. O checkbox "Filiação ativa" de `centros` passa a ser
derivado da filiação do clube (ou renomeado para "Exibir no site").

**Consequência.** Não se cria um clube falso só para publicar um CT, nem se perde o mapa. A
migração de `centros` existentes para `clubes` é manual/assistida (quantidade pequena).

---

## 5. Escopo funcional — Painel (a secretaria)

### 5.1 Grupo **Filiação**

Novo grupo no menu do Payload, ao lado de **Inscrições** e **Competições**:

- **Pessoas** — atletas, técnicos e árbitros.
- **Clubes** — entidades filiadas e seus CTs.
- **Filiações** — o registro anual.
- **Documentos de filiação** — uploads privados.
- **Painel de filiação** — números, vencimentos, pendências e renovações (fase 2).

### 5.2 Pessoas

- Lista com busca por nome/CPF (máscara), filtros por papel, temporada, status e clube.
- Cadastro: nome, CPF, nascimento, sexo, contato, endereço, foto, papéis, clube vinculado.
- CPF cifrado; lista mostra máscara; "revelar" é auditado (mesmo padrão do CPF do atleta).
- Vínculo com conta (`atletas`) quando existir; botão "Criar convite de acesso".
- Documentos por pessoa, com validade e checklist.
- Histórico de filiações na própria pessoa (campo `join`).
- Detecção de duplicidade por `cpfHash`; merge assistido na fase 2.

### 5.3 Clubes

- Cadastro: razão social, nome fantasia, CNPJ, endereço, CEP, cidade/UF, contatos, logo.
- Responsável legal (relação com `pessoas`) e cargo.
- CTs vinculados (relação com `centros`).
- Filiações do clube (join) e filiações de atletas/técnicos vinculados ao clube (join por
  `filiacoes.clubeVinculado`).
- Status: ativo no site, filiação vigente, pendências.
- Importação/atualização de CNPJ (fase 3; sem integração externa no MVP).

### 5.4 Filiações

- Lista com filtros: temporada, tipo, status, clube, vencendo em 30/60/90 dias, anuidade pendente.
- Detalhe com:
  - número, tipo, temporada, pessoa/clube, clube vinculado;
  - status administrativo + situação calculada;
  - validade, anuidade, pagamento e comprovante;
  - checklist de documentos (obrigatórios por perfil);
  - consentimentos (texto, hash, data, IP pseudonimizado);
  - histórico (quem mudou o quê, quando);
  - observações internas.
- Ações: aprovar, rejeitar (com motivo), suspender, reativar, cancelar, renovar, gerar número,
  dispensar documento, dispensar anuidade (com motivo).
- Ações em lote: aprovar selecionadas, gerar números, exportar CSV.
- Validações no servidor: exatamente um dono; documento obrigatório; anuidade; menor de idade;
  duplicidade; transição de status permitida.
- Exportação CSV por temporada/tipo, no padrão de [`exportacao.ts`](../src/lib/inscricoes/exportacao.ts).

### 5.5 Documentos de filiação

- Upload privado com tipo: identidade, CPF, foto, atestado médico, autorização do responsável,
  CREF, certificado de arbitragem, estatuto, ata de eleição, comprovante de endereço,
  comprovante de anuidade.
- Validade por documento (atestado médico, por exemplo) e alerta de vencimento.
- Aprovação/rejeição por documento, com motivo.
- Download auditado; nada público.

### 5.6 Painel de filiação (fase 2)

Cards e listas:

- filiados ativos por tipo e temporada;
- solicitações aguardando análise;
- filiações vencendo em 30/60/90 dias;
- anuidades pendentes;
- documentos vencidos;
- renovações concluídas vs. esperadas;
- exportação e impressão de relatório.

### 5.7 Permissões

| Papel | Filiação | Conteúdo | Usuários |
|---|---|---|---|
| `admin` | tudo | tudo | tudo |
| `secretaria` | tudo no grupo Filiação | leitura | não |
| `editor` | nada (ou leitura, se o admin liberar) | tudo | não |

A implementação exige revisar os `authenticated` atuais: hoje qualquer usuário do painel edita
qualquer coleção. Sem isso, `secretaria` teria poder de editor.

---

## 6. Escopo funcional — Site e área do filiado

### 6.1 `/filiacao` (pública)

- Mantém a página atual (perfis, documentos, anuidade, passos, FAQ).
- Troca o CTA "Iniciar filiação" por:
  - **"Já sou filiado — entrar"** → `/area/entrar?retorno=/area/filiacao`;
  - **"Solicitar filiação"** → `/area/filiacao/solicitar` (fase 2) ou `/area/entrar` com retorno.
- Se o perfil ainda não tem formulário online, mantém o contato como fallback.
- Mostra o que é a filiação, o que muda com ela (competir, ser convocado, usar a carteirinha) e
  a janela de renovação.

### 6.2 `/area` (área do filiado)

- Rótulo "Área do filiado" no header, footer, título e mensagens.
- Hero com chips: **"Filiação ativa 2026"**, **"Anuidade paga"**, **"Vence em 31/12"**.
- Nova seção **"Minha filiação"**, antes dos formulários:
  - **Sem filiação:** card explicativo + botão "Solicitar filiação".
  - **Solicitada/em análise:** status, data, documentos pendentes, botão "Acompanhar".
  - **Ativa:** número, papel, temporada, clube, validade, anuidade; botões "Ver detalhes",
    "Comprovante", "Renovar" (quando a janela abrir).
  - **Vencida:** aviso claro, botão "Renovar" e explicação do que fica bloqueado.
  - **Suspensa/cancelada:** status e canal de contato; sem detalhes sensíveis.
  - **Múltiplos papéis:** um card por papel (Atleta, Técnico, Árbitro) ou abas; cada papel tem
    seu número de registro, todos ligados à mesma pessoa.
- Atalhos: "Minha filiação", "Documentos", "Anuidade".
- O card de filiação não substitui os cards de formulários/inscrições; convive com eles.

### 6.3 `/area/filiacao` (detalhe)

- Cabeçalho com número, tipo, temporada, situação e validade.
- Blocos:
  - **Dados do registro** (nome, CPF mascarado, nascimento, clube, CT).
  - **Documentos** (enviados, aprovados, vencidos, pendentes; botão enviar/substituir).
  - **Anuidade** (valor, status, comprovante, botão enviar).
  - **Histórico** (solicitação, análise, aprovação, renovações, suspensões).
  - **Consentimentos** (texto, data, revogação quando aplicável).
- Ações: renovar, enviar comprovante, enviar documento, solicitar correção, baixar comprovante
  de filiação, abrir carteirinha (fase 3).
- Privacidade: o atleta só vê a própria filiação; o clube, a do clube; a secretaria, todas.

### 6.4 `/area/filiacao/solicitar` (fase 2)

Formulário em etapas, no padrão do formulário de inscrição:

1. **Perfil** (atleta, técnico, árbitro, clube) — define documentos e campos.
2. **Dados** (pré-preenchidos do cadastro; CPF/nascimento travados; clube vinculado).
3. **Documentos** (upload privado, com checklist e limites).
4. **Anuidade** (valor, Pix, aviso de que o comprovante pode ser enviado depois).
5. **Consentimentos** (LGPD, dados sensíveis, menor, imagem quando aplicável).
6. **Revisão e envio** (protocolo da solicitação + status; o número de registro só é gerado na
   aprovação).

Regras no servidor, não na tela: CPF existente, pessoa já filiada na temporada, documentos
obrigatórios, menor de idade, clube ativo.

### 6.5 Verificação pública (fase 3)

- `/filiacao/verificar` ou `/verificar/:codigo`.
- Entrada: número de registro + sobrenome (ou QR da carteirinha).
- Saída: nome (abreviado), tipo, temporada, clube, situação, validade. **Sem CPF, sem endereço,
  sem data de nascimento.**
- Rate limit por IP; sem listagem; sem enumerar números.
- Uso na mesa de pesagem: conferir se o atleta pode competir.

### 6.6 Carteirinha digital (fase 3)

- PDF A4 ou cartão, no padrão visual da federação, com `pdfkit` (já usado no projeto).
- QR assinado (não contém CPF), apontando para a verificação.
- Download na área; opção de impressão.
- Reemissão registra auditoria.

### 6.7 `meus-dados`

- Continua sendo o lugar de corrigir nome, contato, endereço e nascimento.
- Quando a pessoa tiver filiação, a alteração de nome/data precisa refletir no registro e, se
  houver filiação ativa, avisar a secretaria (como já acontece com a inscrição).
- CPF e sexo continuam bloqueados para o titular; correção pela federação, auditada.

### 6.8 Exclusão de conta

Hoje [`excluirContaAction`](<../src/app/(frontend)/area/actions.ts#L423-L455>) apaga arquivos,
inscrições e a conta. Com filiação, isso precisa mudar:

- **Filiação ativa:** não apagar; oferecer "encerrar filiação" e explicar a obrigação de
  retenção.
- **Filiação encerrada:** anonimizar após o prazo legal, preservando o número e os registros
  mínimos exigidos (a validar com o jurídico).
- **Conta:** pode ser excluída, deixando a pessoa/filiação anonimizada ou desvinculada.

Essa é uma das mudanças de comportamento mais sensíveis do projeto e precisa de decisão jurídica.

---

## 7. Regras de negócio (proposta para validação)

| Tema | Regra recomendada | Precisa confirmar |
|---|---|---|
| Quem pode se filiar | Pessoa física (atleta, técnico, árbitro) e clube/CT com CNPJ | Idade mínima; exigência de CREF/curso |
| Temporada | Ano civil (01/01 a 31/12), com janela de renovação | Ou 12 meses corridos? |
| Validade | `validaDe`/`validaAte` da temporada; situação calculada | Renovação antecipada muda a data? |
| Papéis | Uma pessoa pode ter 1+ papéis e 1+ filiações | Atleta e técnico ao mesmo tempo? |
| Clube vinculado | Atleta/técnico pode ter clube; árbitro normalmente não | Filiação sem clube é permitida? |
| Anuidade | Valor por tipo/temporada, com isenções motivadas | Valores; pro-rata; desconto por clube |
| Pagamento | Pix + comprovante enviado na área; secretaria confere | Boleto? Cartão? Gateway? |
| Documentos | Checklist por tipo; atestado médico com validade | Lista final e prazo de validade |
| Menores | Autorização do responsável + consentimento específico | Idade de corte e assinatura |
| Renovação | Nova linha na temporada; dados copiados; novo número | Número novo ou reaproveita? |
| Inadimplência | Filiação ativa com anuidade pendente? Bloqueia inscrição? | Regra de bloqueio |
| Transferência | Registro de origem, data e documento | Procedimento com a CBW |
| Suspensão | Status administrativo com motivo e prazo | Efeito em inscrições/convocações |
| Cancelamento | Status; número preservado para auditoria | Reembolso da anuidade? |
| Reativação | Mesma linha da temporada, sem novo número | Taxa de reativação? |
| Numeração | `FELPMA-{temporada}-{TIPO}-{sequencial}` | Formato e reinício por ano |
| Verificação pública | Número + sobrenome ou QR; dados mínimos | Quais campos podem aparecer |
| Filiação × inscrição | Evento pode exigir filiação ativa; padrão desligado | Obrigatório em 2027? |

---

## 8. Modelo de dados

### 8.1 Visão geral

```mermaid
erDiagram
    PESSOAS ||--o{ FILIACOES : "é filiada"
    CLUBES ||--o{ FILIACOES : "é filiado"
    CLUBES ||--o{ CENTROS : "possui CT"
    PESSOAS |o--|| ATLETAS : "tem conta"
    PESSOAS ||--o{ ARQUIVOS_FILIACAO : "documentos"
    CLUBES ||--o{ ARQUIVOS_FILIACAO : "documentos"
    FILIACOES ||--o{ ARQUIVOS_FILIACAO : "documentos"
```

### 8.2 `pessoas` (nova, não autenticada)

Registro canônico de indivíduos. Não é conta; pode existir sem e-mail.

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `nome` | text | sim | Nome completo |
| `cpf` | text (hidden) | sim | Cifrado com [`campos.ts`](../src/lib/crypto/campos.ts) |
| `cpfHash` | text (hidden) | sim | Índice cego, **unique** |
| `cpfMascara` | text | sim | `***.***.***-**`, leitura auditada |
| `dataNascimento` | date | sim | Categoria de idade e menor de idade |
| `sexo` | select `F/M` | sim | Igual ao atleta |
| `email` | email | não | Necessário para convite/acesso |
| `telefone` | text | não | WhatsApp |
| `cidade` / `uf` | text | não | Endereço |
| `foto` | upload `media` | não | Foto 3x4 |
| `papeis` | select hasMany | sim | `atleta`, `tecnico`, `arbitro` |
| `conta` | join | — | `collection: atletas`, `on: pessoa`; o vínculo autoritativo é `atletas.pessoa` |
| `status` | select | sim | `ativo`, `inativo` |
| `consentimentos` | array | não | Texto, hash, data, IP, finalidade |
| `observacoes` | textarea | não | Interno |
| `filiacoes` | join | — | `on: pessoa`, leitura no painel |
| `createdAt` / `updatedAt` | — | — | Automáticos |

### 8.3 `clubes` (nova, não autenticada)

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `nome` | text | sim | Nome fantasia |
| `razaoSocial` | text | não | Razão social |
| `cnpj` | text | sim | **unique**, validação de dígitos |
| `cidade` / `uf` | text | sim | |
| `endereco` / `cep` | text | não | |
| `email` / `telefone` | text | não | Contato institucional |
| `responsavel` | relationship `pessoas` | sim | Responsável legal |
| `cargoResponsavel` | text | não | Presidente, diretor… |
| `centros` | join | — | `on: clube` |
| `filiacoes` | join | — | `on: clube` |
| `logo` | upload `media` | não | |
| `publico` | checkbox | sim | Aparece no site |
| `status` | select | sim | `ativo`, `inativo` |

### 8.4 `filiacoes` (nova)

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `numeroRegistro` | text | condicional | **unique**, gerado na aprovação; vazio enquanto `solicitada`/`em-analise` |
| `tipo` | select | sim | `atleta`, `tecnico`, `arbitro`, `clube` |
| `temporada` | number | sim | Ex.: 2026 |
| `pessoa` | relationship `pessoas` | condicional | Exatamente um dos dois; validado por hook |
| `clube` | relationship `clubes` | condicional | Exatamente um dos dois; validado por hook |
| `clubeVinculado` | relationship `clubes` | não | Para atleta/técnico |
| `status` | select | sim | `solicitada`, `em-analise`, `ativa`, `suspensa`, `cancelada`, `rejeitada` (a situação `vencida` é calculada, não digitada) |
| `situacao` | text (virtual) | — | Calculada: ativa/vencida |
| `validaDe` / `validaAte` | date | sim | Temporada |
| `anuidade` | number | não | Snapshot do valor |
| `pagamento` | select | não | `pendente`, `pago`, `isento` |
| `pagamentoEm` | date | não | |
| `documentos` | join | — | `on: filiacao`; o comprovante de anuidade é um documento desse join |
| `aprovadoEm` / `aprovadoPor` | date / relationship `users` | não | |
| `motivoRejeicao` | textarea | condicional | |
| `observacoes` | textarea | não | Interno |
| `consentimentos` | array | não | Prova LGPD |
| `historico` | array | não | `de`, `para`, `em`, `por`, `motivo` |
| `chave` | text (hidden) | sim | **unique**: `p{id}:{tipo}:{temporada}` ou `c{id}:{tipo}:{temporada}` |
| `retencaoAte` | date | não | Se a política exigir expurgo |

### 8.5 `arquivos-filiacao` (nova, upload privado)

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `titulo` | text | sim | Nome original |
| `tipoDocumento` | select | sim | `identidade`, `cpf`, `foto`, `atestado-medico`, `autorizacao-responsavel`, `cref`, `certificado-arbitragem`, `estatuto`, `ata-eleicao`, `comprovante-endereco`, `comprovante-anuidade` |
| `pessoa` | relationship `pessoas` | não | Dono pessoa |
| `clube` | relationship `clubes` | não | Dono clube |
| `filiacao` | relationship `filiacoes` | não | Vínculo |
| `validoAte` | date | não | Atestado médico, por exemplo |

O binário é o próprio documento da coleção de upload (`staticDir: arquivos-filiacao`). `read` só
do painel; o download da área passa por uma rota que confere o dono.

### 8.6 Alterações em coleções existentes

**`atletas`**
- `pessoa` — relationship `pessoas`, **unique**, opcional (contas antigas sem filiação).
- Não precisa de `join` de filiações na conta: o join fica em `pessoas`. Na conta, um campo
  virtual "filiação atual" (ou uma consulta na área) é mais útil.
- Na fase 1, `pessoas` nasce com o CPF canônico. `atletas.cpf`/`cpfHash` continuam existindo para
  o cadastro de quem ainda não tem pessoa; a criação de pessoa checa os **dois** índices e, quando
  `atletas.pessoa` existe, a leitura usa `pessoas`. Se o CPF já pertence a uma conta sem pessoa, o
  sistema **vincula** em vez de criar duplicata (busca por `cpfHash`, que usa o mesmo sal nos dois
  lados). Nome, nascimento, sexo e contato podem ser copiados por hook enquanto os dois lados
  existirem. A remoção do CPF de `atletas` é uma migration da fase 2.

**`users`**
- Novo valor `secretaria` em `role`.
- Revisar `authenticated`/`isAdmin` para separar conteúdo de filiação.

**`competicoes`**
- `exigirFiliacao` (checkbox, padrão `false`).
- `filiacaoMensagem` (textarea, opcional) para explicar a exigência fora do padrão.

**`centros`**
- `clube` — relationship `clubes`, opcional.
- `ativo` — renomear para "Exibir no site" ou tornar derivado da filiação do clube.

**`convocacoes` / `resultados`** (fase 3)
- Trocar texto de clube por relationship `clubes`; opcionalmente relacionar atletas por `pessoas`.
- Migração de dados existentes: casar por nome/CNPJ, com revisão manual.

### 8.7 Índices e restrições

| Restrição | Onde | Por quê |
|---|---|---|
| `cpfHash` unique | `pessoas` | Uma pessoa por CPF |
| `cnpj` unique | `clubes` | Um clube por CNPJ |
| `numeroRegistro` unique | `filiacoes` | Número público único |
| `chave` unique | `filiacoes` | Uma filiação por dono/tipo/temporada |
| `pessoa` unique | `atletas` | Uma conta por pessoa |
| Índice `(tipo, temporada, status)` | `filiacoes` | Listas e relatórios |
| Índice `(pessoa, temporada)` | `filiacoes` | Área e renovação |
| Índice `(clube, temporada)` | `filiacoes` | Painel do clube |

### 8.8 Migração e backfill

**Fase 1 (aditiva, sem risco destrutivo)**

1. Criar `pessoas`, `clubes`, `filiacoes`, `arquivos-filiacao`.
2. Criar `atletas.pessoa` (nullable) e `competicoes.exigirFiliacao`.
3. Gerar a migration com `pnpm migrate:create filiacao`, revisar o SQL e rodar
   `pnpm generate:types`.
4. Backfill opcional: script que cria `pessoas` a partir de `atletas` (nome, CPF, nascimento,
   sexo, contato) e liga `atletas.pessoa`. Pode ser feito sob demanda (quando a pessoa pede
   filiação) para não migrar contas inativas.
5. `centros` → `clubes`: mapeamento assistido dos CTs que são clubes; os demais continuam só
   como centro.

**Fase 2 (identidade)**

1. Mover a leitura de dados pessoais da área/inscrições para `pessoa` (com fallback para
   `atleta` enquanto a transição durar).
2. Sincronizar escrita nos dois lados por hook, com um único ponto de verdade (pessoa).
3. Só então remover os campos duplicados de `atletas` (migration separada, com backup).

**Produção**

- `push: false`; migrations rodam no boot ([`payload.config.ts`](../src/payload.config.ts#L86-L92)).
- Gerar a migration **contra um banco já migrado** (não contra um banco vazio), como o próprio
  projeto já exige. O comentário em [`auditoria.ts`](../src/lib/lgpd/auditoria.ts) registra o
  problema de gerar "às cegas".
- Revisar SQL de `ALTER TABLE` e `CREATE INDEX`; testar restore do backup antes.

### 8.9 Numeração: opções e recomendação

| Opção | Como | Prós | Contras |
|---|---|---|---|
| `id` formatado | `FELPMA-2026-000123` | Zero corrida, simples | Expõe volume; não separa tipo |
| Contagem + retry | `count(tipo, temporada)+1` | Legível | Corrida; precisa de retry e índice |
| Sequência Postgres | `nextval('filiacao_2026_atl')` | Atômica | Uma sequência por ano/tipo; migration manual |
| Global `contadores` | documento com `proximo` | Fácil de editar | Concorrência exige lock/transação |

**Recomendação:** formato `FELPMA-{temporada}-{TIPO}-{sequencial}` com **sequência Postgres por
tipo/temporada** (ou `id` formatado no MVP), gerado na aprovação; `unique` + retry como rede de
segurança. O número nunca é reutilizado, mesmo após cancelamento.

---

## 9. Prova técnica (spike)

Para responder "é possível?" com evidência, foi montado um ambiente descartável:

- Postgres 16 em container, banco vazio;
- Payload 3.91 com as coleções `pessoas`, `clubes`, `filiacoes` e `atletas.pessoa`;
- `join` em `pessoas.filiacoes`;
- execução via API local, sem interface.

O upload privado **não** foi recriado no spike: o projeto já tem esse padrão em
[`ArquivosInscricao.ts`](../src/collections/ArquivosInscricao.ts), e a proposta é reutilizá-lo.

O spike **não foi commitado** e foi descartado ao final. Ele usou `push: true` (sincronização de
desenvolvimento); a migration de produção continua sendo um passo separado.

### 9.1 O que foi verificado

| Verificação | Resultado |
|---|---|
| Criar as coleções e as relações no Postgres | ✅ tabelas e FKs criadas |
| Ligar uma conta `atletas` a uma `pessoa` | ✅ relação 1:1 |
| Uma pessoa com dois papéis (atleta e técnico) | ✅ duas filiações na mesma temporada |
| Atleta vê só as próprias filiações | ✅ 2 registros, nenhum de outra pessoa |
| Painel vê todas | ✅ 4 registros |
| Anônimo não vê nada | ✅ `403` |
| Duplicar `(pessoa, tipo, temporada)` | ✅ recusado pelo índice `unique` da `chave` |
| Filiação sem pessoa e sem clube | ✅ recusada pelo hook |
| Filiação de clube | ✅ aceita com `clube` |
| `join` de filiações na pessoa | ✅ retorna os documentos com `depth ≥ 1` |
| Filtro por pessoa + status `ativa` | ✅ retorna só a ativa daquela pessoa |

### 9.2 O que o spike **não** prova

- A migration de produção (foi usado `push`, não `migrate:create`).
- A migração dos CPFs existentes de `atletas` para `pessoas` (backfill e colisões).
- A performance com volume real (poucos registros no teste).
- A integração com a inscrição (campo `exigirFiliacao` e estado `sem-filiacao`).
- A geração concorrente de número de registro.
- A interface (o spike foi só API local).

### 9.3 Conclusão do spike

O modelo é viável no stack atual, sem gambiarra: relação com coleção de autenticação, unicidade
composta, múltiplos papéis, leitura por dono e `join` funcionam. O padrão de documentos privados já
existe no projeto. O que resta é trabalho de produto e de migração — não de plataforma.

---

## 10. LGPD

### 10.1 Inventário (proposta de ROPA)

| Dado | Finalidade | Base legal (proposta) | Retenção (a validar) |
|---|---|---|---|
| Nome, nascimento, sexo | Identificação e categoria | Execução de contrato/regulamento esportivo (art. 7º, V) | Enquanto a filiação existir + prazo legal |
| CPF | Identificação única e registro | Obrigação legal/regulatória (art. 7º, II) e execução de contrato | Idem |
| Contato (e-mail, telefone, endereço) | Comunicação e registro | Execução de contrato | Idem |
| Foto | Carteirinha e identificação | Consentimento (art. 7º, I) | Enquanto a carteirinha existir |
| Documento de identidade | Prova de identidade | Obrigação regulatória | Prazo legal |
| Atestado médico | Aptidão esportiva | **Dado sensível — consentimento específico (art. 11, I)** | Temporada + prazo curto |
| CREF / certificado de arbitragem | Habilitação profissional | Obrigação regulatória | Enquanto o registro existir |
| Estatuto / ata / CNPJ do clube | Habilitação da entidade | Obrigação regulatória | Prazo legal |
| Comprovante de anuidade | Prova de pagamento | Execução de contrato / obrigação fiscal | Prazo fiscal |
| Histórico de status | Auditoria | Obrigação legal / legítimo interesse | Prazo legal |
| Logs de acesso | Segurança | Legítimo interesse (art. 7º, IX) | Prazo curto, com rotação |

### 10.2 Consentimento e prova

Reutilizar o padrão de [`consentimento.ts`](../src/lib/inscricoes/consentimento.ts): texto,
versão, finalidade, hash do texto, data/hora, IP pseudonimizado, obrigatório, revogação. A
filiação precisa de consentimentos próprios:

- tratamento de dados para filiação;
- dados sensíveis (atestado médico);
- imagem (carteirinha/site), quando aplicável;
- menor de idade (responsável);
- comunicações (opcional).

O consentimento não pode ser "checkbox escondido": a tela mostra o texto e o link da política.

### 10.3 Menores de idade

- Autorização do responsável (nome, parentesco, CPF, contato) e consentimento específico.
- O responsável pode revogar/atualizar; a secretaria vê o registro.
- A carteirinha do menor não expõe dados além do necessário.
- Regra de idade e emancipação a validar com o jurídico.

### 10.4 Direitos do titular

- **Acesso/exportação:** a área já exporta JSON; incluir `pessoas`, `filiacoes` e documentos
  (metadados; o binário é baixado separadamente).
- **Correção:** meus dados + solicitação auditada de correção de CPF/nome.
- **Eliminação:** conflita com obrigação legal e com filiação ativa. Fluxo:
  1. filiação ativa → não excluir; oferecer encerramento;
  2. encerrada → anonimizar após o prazo, preservando número e status para auditoria;
  3. conta → pode ser excluída, desvinculada da pessoa.
- **Revogação de consentimento:** para imagem/comunicações; não para o registro obrigatório.

### 10.5 Retenção

Definir por tipo de dado, não uma data única:

- filiação e número: prazo legal/regulatório (a validar; candidato: 5 anos após o encerramento);
- atestado médico: até o fim da temporada + 1 ano (candidato);
- comprovante de anuidade: prazo fiscal (candidato: 5 anos);
- logs: 6–12 meses, com rotação;
- documentos de identidade: enquanto a filiação existir + prazo legal.

O expurgo pode reutilizar o padrão de [`expurgo.ts`](../src/lib/lgpd/expurgo.ts), com um
`EXPURGO_FILIACAO_DESATIVADO` para emergência.

### 10.6 Auditoria

- Revelação de CPF, download de documento, aprovação/rejeição, mudança de status e geração de
  número.
- Reutilizar [`auditarAcesso`](../src/lib/lgpd/auditoria.ts) (log estruturado) e, se o volume
  exigir, migrar para tabela em fase posterior.
- A área do filiado registra o acesso do titular? Não é necessário para LGPD; o painel, sim.

### 10.7 Verificação pública

- Só o mínimo: nome abreviado, tipo, temporada, clube, situação, validade.
- Sem CPF, nascimento, endereço, telefone, foto ou documentos.
- Rate limit e impossibilidade de listar; QR assinado com validade.
- Registro de acesso para detectar varredura.

---

## 11. Segurança de aplicação

- **IDOR:** toda leitura/escrita da área passa por `exigirAtleta` + checagem de que
  `filiacao.pessoa === atleta.pessoa` (ou `clube.responsavel`). Nunca aceitar `id` do formulário
  sem conferir o dono. O padrão já existe em [`actions.ts`](<../src/app/(frontend)/area/actions.ts>).
- **Upload:** validar MIME, tamanho e extensão; `staticDir` privado; download por rota com sessão;
  nunca servir `arquivos-filiacao` como `media`.
- **CPF:** cifrado em repouso, máscara nas listas, revelação auditada, nunca em log/URL/QR.
- **Rate limit:** solicitação, upload, verificação pública e recuperação de senha, no padrão de
  [`rate-limit.ts`](../src/lib/rate-limit.ts).
- **Numeração:** `unique` + transação/retry; não confiar em `count`.
- **Permissões:** `secretaria` com menor privilégio; revisar `authenticated` para não dar a ela
  poder de editar conteúdo/usuários.
- **Concorrência:** aprovação idempotente (não gerar dois números para a mesma filiação);
  transições de status validadas no servidor.
- **Logs:** mascarar CPF/e-mail; não logar conteúdo de documento.
- **Backups:** a filiação entra no backup existente; a chave `LGPD_CHAVE_CAMPOS` continua sendo
  indispensável para restaurar CPF.

---

## 12. Design system e UX

### 12.1 Reuso

Nada de biblioteca nova. Usar as classes e componentes já existentes:

- `PageHero`, `card card--pad`, `status status--green/red/gray`, `tag`, `alerta`, `empty`,
  `tiles`, `btn btn--...`, `info-list`, `inscricao-lista`.
- Formulários no padrão `FormularioAcao` + server actions, com erro por campo e foco no primeiro.
- Mobile-first, como a área atual.

### 12.2 Estados da filiação na área

| Estado | Título | Texto | Ação |
|---|---|---|---|
| Sem registro | "Sua filiação" | "Você ainda não é filiado à FELPMA. Filie-se para competir em eventos oficiais e ser convocado." | "Solicitar filiação" |
| Solicitada | "Solicitação enviada" | "Recebemos sua solicitação em 12/03/2026. A secretaria vai analisar os documentos." | "Acompanhar" |
| Em análise | "Em análise" | "Falta o atestado médico. Envie para agilizar." | "Enviar documento" |
| Ativa | "Filiação 2026 · Atleta" | "Registro FELPMA-2026-ATL-0001 · válido até 31/12/2026 · CT X" | "Ver detalhes", "Comprovante" |
| Anuidade pendente | "Filiação ativa, anuidade pendente" | "Pague a anuidade de R$ 150,00 e envie o comprovante." | "Enviar comprovante" |
| Vencida | "Filiação vencida" | "Sua filiação venceu em 31/12/2025. Renove para voltar a competir." | "Renovar" |
| Suspensa | "Filiação suspensa" | "Fale com a federação para regularizar." | "Contato" |
| Cancelada | "Filiação cancelada" | "O registro foi cancelado. Você pode solicitar uma nova filiação." | "Solicitar" |
| Múltiplos papéis | "Minhas filiações" | Um card por papel | "Ver detalhes" |
| Clube | "Meu clube" | "Clube X · filiação ativa até 31/12/2026 · 12 atletas" | "Ver detalhes" (fase 3) |

### 12.3 Acessibilidade

- Status com texto, não só cor.
- `aria-live` para resultado de envio.
- Contraste e foco visível no padrão atual.
- Tabela de histórico com cabeçalhos e `scope`.
- Upload com `label` real, dica de formato/tamanho e mensagem de erro clara.

---

## 13. Arquitetura técnica e arquivos

### 13.1 Novos

```
src/collections/Pessoas.ts
src/collections/Clubes.ts
src/collections/Filiacoes.ts
src/collections/ArquivosFiliacao.ts
src/lib/filiacao/consultas.ts        # filiação atual, histórico, por pessoa/clube
src/lib/filiacao/estado.ts           # situação calculada, transições válidas
src/lib/filiacao/numero.ts           # geração do número
src/lib/filiacao/documentos.ts       # checklist por tipo, validade
src/lib/filiacao/consentimento.ts    # prova LGPD
src/lib/filiacao/pdf.ts              # comprovante e carteirinha (fase 3)
src/app/(frontend)/area/filiacao/page.tsx
src/app/(frontend)/area/filiacao/[id]/page.tsx
src/app/(frontend)/area/filiacao/solicitar/page.tsx   # fase 2
src/app/(frontend)/area/filiacao/actions.ts
src/components/area/FiliacaoCard.tsx
src/components/area/FiliacaoStatus.tsx
src/components/area/FormularioFiliacao.tsx            # fase 2
src/app/(frontend)/filiacao/verificar/page.tsx        # fase 3
src/migrations/2026..._filiacao.ts                    # gerada
```

### 13.2 Alterados

- [`src/collections/Atletas.ts`](../src/collections/Atletas.ts) — `pessoa`, sincronização
  transitória, labels.
- [`src/collections/Users.ts`](../src/collections/Users.ts) — papel `secretaria`.
- [`src/collections/Competicoes.ts`](../src/collections/Competicoes.ts) — `exigirFiliacao`.
- [`src/collections/Centros.ts`](../src/collections/Centros.ts) — `clube`, renomear `ativo`.
- [`src/access/index.ts`](../src/access/index.ts) — acessos por papel e por dono.
- [`src/payload.config.ts`](../src/payload.config.ts) — registrar coleções.
- [`src/lib/inscricoes/estado.ts`](../src/lib/inscricoes/estado.ts) — estado `sem-filiacao`.
- [`src/app/(frontend)/area/page.tsx`](<../src/app/(frontend)/area/page.tsx>) — seção "Minha
  filiação" e rótulos.
- [`src/app/(frontend)/area/actions.ts`](<../src/app/(frontend)/area/actions.ts>) — exclusão de
  conta com filiação.
- [`src/app/(frontend)/filiacao/page.tsx`](<../src/app/(frontend)/filiacao/page.tsx>) — CTA.
- [`src/components/layout/Header.tsx`](../src/components/layout/Header.tsx),
  [`HeaderClient.tsx`](../src/components/layout/HeaderClient.tsx),
  [`Footer.tsx`](../src/components/layout/Footer.tsx) — "Área do filiado".
- `src/payload-types.ts` — gerado.
- `README.md`, `src/seed/index.ts` — documentação e conteúdo de exemplo.

### 13.3 Pontos de plataforma

- **Payload 3.91** já suporta `join`, relações com coleções de autenticação, upload privado,
  versões, hooks e transações (`transactionID`). O spike confirmou o núcleo do módulo (relação com
  `atletas`, unicidade da `chave`, `join`, leitura por dono); upload/versões/transações seguem o
  padrão já usado no projeto.
- **Ambiente local:** o Postgres de dev não está de pé nesta máquina (o `docker compose up -d`
  resolve). O spike usou um container descartável.
- **Produção:** `push: false`; a migration roda no boot. Gerar e revisar antes do deploy; testar
  restore. Não usar `push` em produção.
- **Tipos:** rodar `pnpm generate:types` depois da configuração; o `Atleta` atual ganha `pessoa`.
- **Testes:** criar `scripts/verificar-filiacao.ts` no padrão de
  [`verificar-inscricoes.ts`](../scripts/verificar-inscricoes.ts): cria pessoa/clube/filiação,
  confere isolamento, unicidade, documentos e situação.
- **Next.js:** antes de codar, seguir a regra do projeto de ler a documentação local em
  `node_modules/next/dist/docs/` (o projeto usa Next 16.3.3, com mudanças em relação ao que é
  comum).

---

## 14. Fases, esforço e critérios de aceite

### Fase 0 — Decisões de produto e jurídico (2–3 dias, em paralelo)

- Responder a seção 15.
- Fechar lista de documentos, valores, validade, numeração e regra de menores.
- Validar o texto de consentimento e a retenção com o jurídico.
- Definir quem opera (secretaria) e quem aprova.

### Fase 1 — MVP "Minha filiação" (6–9 dias)

**Escopo**

- `pessoas`, `clubes`, `filiacoes`, `arquivos-filiacao` (campos essenciais).
- `atletas.pessoa`; criação de pessoa a partir da conta sob demanda.
- Painel: CRUD, aprovar/rejeitar, gerar número, checklist de documentos, comprovante.
- Área: card na home + `/area/filiacao` com dados, status, validade, clube, anuidade e histórico.
- Consentimento LGPD da filiação.
- Migration, seed, testes e README.

**Critérios de aceite**

- [ ] Atleta com filiação ativa vê número, tipo, temporada, validade, clube, anuidade e status.
- [ ] Atleta sem filiação vê CTA e consegue solicitar (ou é orientado ao contato, se a fase 2
      ainda não entrou).
- [ ] Atleta não vê filiação de outra pessoa (teste de IDOR).
- [ ] Secretaria cria, aprova, rejeita e renova; número é único e imutável.
- [ ] Documento privado não é acessível sem sessão/dono.
- [ ] `pnpm typecheck`, `pnpm lint` e o script de verificação passam.
- [ ] Migration aplicada em banco migrado; backup testado.

### Fase 2 — Os quatro perfis e solicitação online (12–18 dias)

**Escopo**

- Técnicos e árbitros como `pessoas` (sem conta obrigatória).
- Clubes com CNPJ, responsável e CTs; filiação de clube.
- Formulário online de solicitação por perfil, com documentos e consentimentos.
- Convite/reivindicação de acesso para quem foi cadastrado pela secretaria.
- Papel `secretaria` e revisão de permissões.
- Painel de filiação (vencimentos, pendências, renovações).
- `exigirFiliacao` na inscrição + estado `sem-filiacao`.
- Verificação pública (se entrar na fase 2) ou fase 3.
- Importação CSV da base atual (se houver planilha).

**Critérios de aceite**

- [ ] Os quatro perfis podem ser federados e aparecem na área do responsável.
- [ ] Solicitação online cria filiação `solicitada` e notifica a secretaria.
- [ ] Documentos obrigatórios bloqueiam a aprovação.
- [ ] `secretaria` não edita conteúdo nem usuários.
- [ ] Evento com `exigirFiliacao` bloqueia inscrição sem filiação ativa, no servidor.
- [ ] Importação não duplica CPF/CNPJ.

### Fase 3 — Anuidade, carteirinha e integrações (10–15 dias)

**Escopo**

- Renovação assistida, campanha de e-mail, relatório de inadimplência.
- Comprovante de filiação em PDF e carteirinha com QR.
- Verificação pública.
- Normalização de clube em resultados/convocacoes.
- Exportação para a CBW (CSV/planilha) e importação de retorno, se aplicável.
- Área do clube (elenco, financeiro) — se priorizado.

**Critérios de aceite**

- [ ] Renovação gera nova filiação e novo número, preservando o histórico.
- [ ] Carteirinha só é emitida para filiação ativa e anuidade regular.
- [ ] Verificação pública não expõe dado sensível e resiste a enumeração.
- [ ] Relatórios batem com o painel e com a exportação.

### Fora do escopo (a menos que você peça)

- Gateway de pagamento/cartão (Pix + comprovante resolve o MVP).
- Integração automática com a CBW (começar por exportação).
- Gestão de elenco pelo clube, escalação e transferência automática.
- Ranking estadual, aplicativo, biometria, controle de acesso físico.
- Assinatura digital de documentos.

---

## 15. Riscos e decisões abertas

### Produto

1. **"Federar" é registro local ou integração com a CBW?**
   *Recomendação:* local primeiro, com exportação CSV; integração depois.
2. **A filiação será obrigatória para se inscrever em eventos?**
   *Recomendação:* não no MVP; campo `exigirFiliacao` por evento, desligado por padrão.
3. **Quem pode se filiar?** Atleta de qualquer idade? Técnico com CREF? Árbitro com curso?
   Clube com CNPJ e estatuto? *Precisa da regra da federação.*
4. **Anuidade:** valores por tipo, isenções (menor, equipe da federação), pro-rata, desconto por
   clube? *Recomendação:* valor único por tipo/temporada, isenção motivada, sem pro-rata no MVP.
5. **Validade:** ano civil ou 12 meses? Renovação abre em qual janela? *Recomendação:* ano civil,
   renovação a partir de novembro.
6. **Número:** formato, reinício por ano, público? *Recomendação:*
   `FELPMA-2026-ATL-0001`, público, imutável.
7. **Clube:** todo atleta precisa de clube? Um clube pode ter vários CTs? O responsável pode ser
   técnico? *Precisa da regra.*
8. **Conta do clube:** o responsável usa a conta pessoal ou o clube tem login próprio?
   *Recomendação:* conta pessoal do responsável no MVP; login do clube na fase 3.
9. **Dados atuais:** existe planilha/base de filiados? Quantos registros? Em que formato?
   *Precisa do arquivo para o plano de importação.*
10. **Marca:** "Área do atleta" vira "Área do filiado"? *Recomendação:* sim, mantendo `/area`.

### Jurídico/LGPD

11. **Retenção:** por quanto tempo guardar filiação, documentos, atestado e comprovante?
    *Precisa do jurídico.*
12. **Menores:** idade mínima, autorização, emancipação, uso de imagem. *Precisa do jurídico.*
13. **Dados sensíveis:** o atestado médico diz apenas "apto" ou contém diagnóstico?
    *Recomendação:* só "apto/inapto" e validade, sem diagnóstico.
14. **Compartilhamento:** os dados vão para a CBW? Com qual base legal e salvaguarda?
    *Precisa do jurídico.*
15. **Exclusão:** o titular pode excluir a filiação a qualquer momento? Como conciliar com a
    obrigação de registro? *Precisa do jurídico.*

### Técnico

16. **Permissões:** criar o papel `secretaria` agora ou usar `editor` no MVP?
    *Recomendação:* criar agora; o custo de revisar `authenticated` é pequeno e evita risco.
17. **CPF:** mover para `pessoas` já na fase 1 ou manter duplicado com sincronização?
    *Recomendação:* `pessoas` canônico (inclusive o CPF); `atletas` mantém só nome/contato de
    compatibilidade até a fase 2, com checagem dupla na criação.
18. **`centros`:** migrar todos para `clubes` ou só os que são clubes?
    *Recomendação:* só os que são clubes; CT independente continua `centros`.
19. **Numeração:** sequência Postgres ou `id` formatado? *Recomendação:* sequência por
    tipo/temporada; `id` formatado como fallback no MVP.
20. **Filiação vencida:** bloqueia login, inscrição ou só competição? *Recomendação:* login não;
    inscrição depende do evento; competição depende da organização.

---

## 16. Próximo passo sugerido

1. **Responder a seção 15** (principalmente as perguntas 1–6, 9 e 11–15). Sem isso, o modelo
   pode nascer certo e a regra nascer errada.
2. **Validar a lista de documentos e a anuidade** com a secretaria e o jurídico.
3. **Escolher o recorte da fase 1**: atleta + clube mínimo, ou já os quatro perfis? A
   recomendação é atleta + clube mínimo para colocar a área no ar em 1–2 semanas e aprender com
   o uso real.
4. **Aprovar este discovery** e transformar a fase 1 em plano de implementação (arquivos,
   migration, telas, testes).
5. **Separar uma planilha de exemplo** da base atual, se existir, para o plano de importação.

### Checklist da primeira semana (se a fase 1 for aprovada)

- [ ] Criar `pessoas`, `clubes`, `filiacoes`, `arquivos-filiacao`.
- [ ] Adicionar `atletas.pessoa` e a criação sob demanda.
- [ ] Gerar a migration contra banco migrado e revisar o SQL.
- [ ] Implementar o painel mínimo (criar, aprovar, rejeitar, gerar número).
- [ ] Implementar o card e a página `/area/filiacao`.
- [ ] Consentimento LGPD da filiação.
- [ ] Teste de isolamento (atleta A não vê B) e script `verificar:filiacao`.
- [ ] Atualizar README e seed.

---

## Apêndice A — Glossário

| Termo | Significado |
|---|---|
| **Federar** | Registrar/filiar uma pessoa ou clube à federação por uma temporada |
| **Filiação** | O vínculo anual registrado (linha em `filiacoes`) |
| **Filiado** | Pessoa ou clube com filiação |
| **Temporada** | Ano de referência da filiação (ex.: 2026) |
| **Anuidade** | Valor cobrado pela filiação anual |
| **Registro** | Número público da filiação |
| **Clube** | Entidade legal filiada (CNPJ) |
| **CT** | Centro de treinamento (diretório público em `centros`) |
| **Papel** | Atleta, técnico ou árbitro |
| **Situação** | Estado calculado (ativa/vencida) a partir das datas |
| **Conta** | Credencial de acesso (`atletas`), separada do registro |

## Apêndice B — Arquivos citados

- [`src/collections/Atletas.ts`](../src/collections/Atletas.ts)
- [`src/collections/Centros.ts`](../src/collections/Centros.ts)
- [`src/collections/Convocacoes.ts`](../src/collections/Convocacoes.ts)
- [`src/collections/Resultados.ts`](../src/collections/Resultados.ts)
- [`src/collections/Inscricoes.ts`](../src/collections/Inscricoes.ts)
- [`src/collections/ArquivosInscricao.ts`](../src/collections/ArquivosInscricao.ts)
- [`src/collections/Users.ts`](../src/collections/Users.ts)
- [`src/globals/Filiacao.ts`](../src/globals/Filiacao.ts)
- [`src/access/index.ts`](../src/access/index.ts)
- [`src/lib/atleta/sessao.ts`](../src/lib/atleta/sessao.ts)
- [`src/lib/inscricoes/estado.ts`](../src/lib/inscricoes/estado.ts)
- [`src/lib/inscricoes/consentimento.ts`](../src/lib/inscricoes/consentimento.ts)
- [`src/lib/lgpd/auditoria.ts`](../src/lib/lgpd/auditoria.ts)
- [`src/lib/lgpd/expurgo.ts`](../src/lib/lgpd/expurgo.ts)
- [`src/app/(frontend)/area/page.tsx`](<../src/app/(frontend)/area/page.tsx>)
- [`src/app/(frontend)/area/actions.ts`](<../src/app/(frontend)/area/actions.ts>)
- [`src/app/(frontend)/filiacao/page.tsx`](<../src/app/(frontend)/filiacao/page.tsx>)
- [`src/payload.config.ts`](../src/payload.config.ts)
- [`README.md`](../README.md)
- [`DISCOVERY-INSCRICOES.md`](./DISCOVERY-INSCRICOES.md)

## Apêndice C — O que não foi verificado

- Migração de produção com dados reais (o spike usou banco vazio e `push`).
- Performance com milhares de filiados/documentos.
- Integração com a CBW (endpoint, formato, autenticação) — não há documentação no repositório.
- Regras jurídicas de retenção, menores e compartilhamento.
- Usabilidade com a secretaria real (nomes de campos, fluxo de aprovação, volume).
- Compatibilidade de navegadores/leitores de QR da carteirinha.
