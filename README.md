# FELPMA — site institucional

Site da Federação de Levantamento de Pesos do Maranhão, feito com **Next.js 16** e **Payload CMS 3** (painel administrativo embutido, em português) sobre **Postgres**.

O visual segue o layout criado no Claude Design: azul `#1C0A96`, vermelho `#D7000F`, preto `#14141A`, Montserrat nos títulos e IBM Plex Sans no texto. As fontes são servidas pelo próprio site, sem Google Fonts.

## Rodando localmente

Requisitos: Node 20.18+ (recomendado 22), pnpm e Docker (ou um Postgres instalado).

```bash
cp .env.example .env          # ajuste se necessário
docker compose up -d          # sobe o Postgres
pnpm install
pnpm seed                     # conteúdo de exemplo + usuário admin (a senha aparece no terminal)
pnpm dev
```

- Site: http://localhost:3000
- Painel: http://localhost:3000/admin

> O `pnpm seed` **apaga** o conteúdo existente antes de recriar. Use só em desenvolvimento.
> Tudo que aparece entre colchetes, como `[Nome do CT 1]`, é placeholder para a federação substituir.

## O que tem no site

| Página | Endereço | Conteúdo vem de |
|---|---|---|
| Início | `/` | Página inicial (global) + competições, notícias, convocações, CTs |
| Notícias | `/noticias`, `/noticias/[slug]` | Notícias (com rascunho e pré-visualização) |
| Calendário | `/calendario`, `/calendario/[slug]` | Competições e eventos |
| Feed de agenda | `/calendario.ics` | Assinável no Google Agenda, Outlook e iPhone |
| Eventos e cursos | `/eventos` | Competições do tipo Curso/Evento |
| Inscrições | `/inscricoes/[slug]` | Formulário de inscrição do evento (só com login) |
| Área do atleta | `/area` | Formulários disponíveis e já preenchidos, comprovante de inscrição, comprovantes de pagamento, consentimentos, privacidade |
| Convocações | `/convocacoes` | Convocações (PDF obrigatório) |
| Resultados | `/resultados`, `/resultados/[slug]` | Resultados (tabela por atleta e/ou súmula PDF) |
| Recordes estaduais | `/recordes` | Recordes |
| Centros de Treinamento | `/centros`, `/centros/[slug]` | Centros (com mapa OpenStreetMap) |
| Filiação | `/filiacao` | Filiação (global): perfis, documentos, FAQ + tabela de valores (quando publicada) e CTA para a área |
| Filiação na área | `/area/filiacao` | Registro do titular e dos dependentes, QR Pix, comprovante e acompanhamento |
| Carteirinha virtual | `/area/carteirinha` | Carteira do filiado ativo (titular e dependentes), PDF, QR e wallets |
| Verificação de carteirinha | `/verificar-filiacao/[token]` | Confirmação pública do vínculo ativo (sem login) |
| A Federação | `/federacao` | A Federação (global) + Diretoria |
| Documentos | `/documentos` | Documentos (estatuto, regulamentos, editais…) |
| Transparência | `/transparencia` | Documentos das categorias de prestação de contas, atas, convênios e estatuto |
| Contato | `/contato` | Formulário: as mensagens caem em **Mensagens de contato** no painel |
| Busca | `/busca` | Busca em notícias, competições, documentos, convocações, CTs e resultados |
| Páginas avulsas | `/institucional/[slug]` | Ex.: política de privacidade (`politica-de-privacidade`) |

Também ficam disponíveis `sitemap.xml`, `robots.txt`, metadados de compartilhamento e dados estruturados (schema.org) nas páginas de competição.

### Regras automáticas úteis

- **Status das competições**: no modo "Automático", o site mostra *Inscrições abertas*, *Em breve*, *Em andamento* ou *Encerrado* conforme as datas. Para *Convocação publicada*, *Adiado* ou *Cancelado*, escolha manualmente.
- **Destaque da home**: um carrossel com até 3 competições, em ordem de prazo — a escolhida em *Página inicial* primeiro, depois as marcadas como "Destaque na página inicial" e, se faltar, as próximas. **Evento encerrado sai sozinho**: a data de término corta o destaque, inclusive o escolhido manualmente. Gira a cada 7 s, pausa no hover/foco e não gira com `prefers-reduced-motion`. Cada slide mostra o **Texto de destaque** da própria competição; em branco, mostra as categorias (ou a área).
- **Botão de ação no calendário**: *Ver resultados* (se houver resultado ligado) → *Inscrever atleta* (se inscrições abertas; usa o formulário interno publicado ou, na falta dele, o link externo) → *Ver convocação* → *Detalhes*.
- **Total no resultado**: calculado sozinho (arranco + arremesso) quando fica vazio.
- **Vagas**: o padrão é contar inscrições (quem se inscreve em Sub-17 e Sub-20 ocupa duas). Em *Competições › Contar vagas por* a competição pode optar por contar **atletas**, aí a pessoa ocupa uma vaga só.
- **Curtidas nas notícias**: coração com contador na página da notícia e o número nos cards da listagem e da home. É anônimo: cada navegador recebe um UUID em cookie httpOnly `felpma-visitante` e curte/descurte uma vez por notícia — sem conta, sem IP, sem e-mail. O contador em `noticias.curtidas` é recalculado a partir da coleção **Curtidas** a cada clique (a fonte da verdade é a coleção); o índice único `(noticia, chave)` impede curtida duplicada em cliques simultâneos.
- **Área do atleta**: o cabeçalho e o rodapé apontam para `/area`; *Configurações do site › Links externos* permite sobrescrever com um endereço externo (ex.: SSO).
- **Mais de uma categoria de idade**: quando *Formulários de inscrição › Inscrições por atleta* é maior que 1, o campo de **categoria de idade** vira uma lista de caixas e o atleta escolhe **todas as categorias de uma vez** — cada uma vira uma inscrição com protocolo, comprovante e confirmação próprios. A pesagem é uma só, então todas as inscrições do atleta no evento têm de ficar na **mesma categoria de peso** (o formulário só oferece o kg já usado); repetir uma faixa já inscrita é recusado e a lista esconde as categorias que ele já tem. O limite de inscrições do formulário e as vagas do evento são conferidos antes de gravar; se algo falhar no meio, as inscrições daquela tentativa são desfeitas. Quem já se inscreveu antes também pode usar **Adicionar categoria** no detalhe da inscrição.
- **Inscrição para terceiros (menores de 18)**: o responsável cadastra um ou mais **dependentes** em *Área do atleta › Dependentes* (nome, nascimento, sexo e parentesco). Na hora de preencher, escolhe **Para quem é esta inscrição?** — o próprio titular ou um menor. Cada pessoa tem inscrição, protocolo, categoria e limite próprios; a conta (`inscricoes.atleta`) continua sendo a do responsável, que vê, paga e recebe os e-mails. O menor **não tem login**. A modalidade é exclusiva para menores de 18 anos: a data é revalidada no cadastro do dependente e de novo na server action (quem completou 18 não pode ser inscrito por aqui). Nada impede que um pai crie uma conta com os dados do filho — nesse caso ele usa a conta normalmente. No painel, a inscrição mostra **Menor inscrito** e **Conta responsável**; o CSV ganhou as colunas *Tipo de inscrição*, *Inscrito* e *Conta responsável*.
- **Nome das categorias**: o site mostra a categoria de idade com a faixa etária entre parênteses — *Sub-20 (18 a 20 anos)* — e a categoria de peso só com os kg — *95 kg* —, mesmo que a opção no painel esteja escrita "Sub-20 – 18 a 20 anos" ou "Sub-20, Adulto e Master — 95 kg". A regra vale no formulário, na revisão, na área do atleta, no CSV e no comprovante de inscrição (`src/lib/inscricoes/categorias-rotulo.ts`). O valor gravado da opção não muda.
- **Filiação**: o cadastro da conta é obrigatório para atletas, treinadores e responsáveis legais; menores entram por **Dependentes**, com CPF. A tabela de valores fica em *Filiação › Valores de filiação* (a de 2027 já vem preenchida, inclusive **Atleta Social**) e só aparece em `/filiacao` quando *Configurações de filiação › Publicar tabela de valores* é ligado. As solicitações só abrem com *Abrir solicitações de filiação*. O clube é cadastrado/filiado pela secretaria, sem fluxo no site; o árbitro pode ser cadastrado pelo site ou pela secretaria e não paga. **Atleta (regular) e treinador podem parcelar a anuidade em até 3x**; cada parcela tem seu QR Pix (BR Code estático, sem gateway) e comprovante próprio. A secretaria controla cada parcela em *Filiação › Parcelas de filiação*; a filiação só fica **Ativa** depois da última parcela paga (ou quando isenta). Detalhes em [Filiação](#filiação).
- **Evento já preenchido sai dos disponíveis**: depois que o atleta se inscreve em um evento, ele deixa de aparecer em **Formulários disponíveis** na área e fica só em **Formulários preenchidos** — nada de *Preencher agora* para quem já preencheu. Outra categoria de idade continua possível pelo botão **Adicionar categoria** da inscrição existente (e pelo *Inscrever em outra categoria* na página do evento). Inscrição cancelada não conta: o evento volta a aparecer como disponível.

## Inscrições e área do atleta

O módulo **Inscrições** fica no painel, ao lado de "Competições":

- **Formulários de inscrição** — pertencem a um evento e são montados por blocos (texto,
  e-mail, telefone, data, número, seleção, múltipla escolha, declaração e seção). Publicar
  gera uma **versão** nova; cada inscrição guarda a versão e o snapshot das perguntas.
- **Inscrições recebidas** — protocolo, respostas, consentimentos (texto + hash + data +
  origem), responsável (quando menor) e observações internas.
- **Contas de atleta** — a área do filiado Nível 1. Login próprio, separado do painel.

**Categoria de peso.** A resposta do formulário é copiada para o campo próprio da inscrição,
que aparece na lista do painel, na área do atleta e no CSV. Ela é obrigatória mesmo que o bloco
no CMS não tenha sido marcado como obrigatório: sem categoria não há como organizar a
competição. Inscrições antigas são preenchidas pela migração
`20261120_214500_categoria_peso_inscricao` a partir do snapshot das respostas.

**Quem manda na inscrição é o evento.** Na edição da competição, o grupo lateral
*Inscrições* tem a chave "Permitir inscrições", a janela (`Inscrições de`/`até`), o limite de
vagas e o aviso fora do período. A regra vive em `src/lib/inscricoes/estado.ts` e é aplicada
na página, no formulário **e** na server action — link salvo não fura a janela.

A área do atleta (`/area`) tem cadastro com **ativação por e-mail**, login, recuperação de
senha, meus dados, consentimentos (revogáveis) e privacidade (exportar JSON ou excluir).

Ao entrar, o atleta cai na lista de **formulários disponíveis** (cada um com botão que abre o
formulário em um clique) e de **formulários preenchidos** (protocolo, evento e situação). Quem
clicou em "Preencher" antes de entrar volta para essa lista com o formulário de origem em
destaque, pronto para continuar — sem precisar procurar o evento no calendário.

**Dados do cadastro aproveitados na inscrição.** O formulário nasce preenchido com o que já
existe na conta: nome, e-mail, telefone, cidade, UF, data de nascimento, idade e **sexo**. Todos
esses campos ficam travados (aparecem desabilitados, com aviso para corrigir em **Meus dados**) e
o servidor os sobrescreve com o dado da conta — o atleta não consegue trocar o sexo no navegador
para entrar em outra categoria, nem digitar um telefone que não é o do cadastro. Em **Meus dados**
o atleta corrige nome, contato, endereço e **data de nascimento**; a correção da data é validada e
registrada, e, se ele já tiver inscrição enviada, a federação recebe um e-mail para revisar a
categoria de idade. O CPF e o sexo (depois de informado) só mudam pela federação. O sexo é pedido
no cadastro novo; contas antigas informam uma única vez em **Meus dados** ou na primeira inscrição
(o valor é salvo na conta). A idade usa como referência **31/12 do ano do evento**. Clube/CT,
treinador, prova e categoria de peso não existem na conta e continuam sendo perguntados. O passo
**Revisão** mostra a identificação do atleta (nome, e-mail, CPF e nascimento) acima das respostas.

**Pagamento em destaque no formulário:** a página do formulário mostra, antes dos campos, uma
caixa com o **valor da inscrição** e a **chave Pix** (com botão de copiar) — campos *Valor da
inscrição (R$)*, *Chave Pix* e *Titular da chave Pix* em **Competições**. Sem valor e sem chave,
a caixa não aparece.

**Comprovante de inscrição (emitido pela aplicação):** ao gravar a inscrição, o site gera um
PDF com protocolo, evento, data, local, categorias e as respostas não sensíveis (dado protegido
sai como “informação protegida”), **anexa ao e-mail de confirmação** e deixa o mesmo documento
disponível em **Área do atleta › inscrição › Comprovante de inscrição**
(`/area/inscricoes/[protocolo]/comprovante`), com *Ver comprovante* (abre no navegador) e
*Baixar PDF*. O PDF é privado — exige a sessão do atleta dono do protocolo — e é gerado sob
demanda em `src/lib/inscricoes/comprovante-inscricao.ts`, então sempre mostra a situação atual
da inscrição. **Não confundir com o comprovante de pagamento:** o de inscrição é emitido pela
aplicação; o de pagamento é responsabilidade do atleta e entra em *Comprovantes*.

**Comprovante de pagamento depois da inscrição:** em **Área do atleta › Comprovantes**
(`/area/comprovantes`), o atleta escolhe a **competição** (não a inscrição) e envia o
comprovante em PDF/JPG/PNG (até 2 MB). O comprovante é do atleta naquele evento: vale por todas
as inscrições dele ali (Sub-17, Sub-20, Adulto…) e nunca é compartilhado entre eventos. Dá para
enviar até **3 comprovantes por competição** (pagamento dividido); um só já quita todas. O arquivo entra na coleção privada `arquivos-inscricao`
com o campo técnico `comprovante-pagamento`, fica vinculado à inscrição e aparece na área e no
painel (bloco **Comprovantes de pagamento**). Cada envio dispara um e-mail para a caixa
operacional da federação com o comprovante em anexo. O mesmo caminho aparece no detalhe da
inscrição e nos formulários preenchidos da área.

**Pendência de comprovante:** enquanto a inscrição estiver ativa (`recebida`, `em análise`,
`aprovada` ou `lista de espera`) e não tiver nenhum comprovante — nem no formulário, nem pelo
envio posterior —, a área do atleta mostra o selo **Pendente**, o aviso “Falta enviar o
comprovante de pagamento” e um atalho para regularizar. No painel, a lista de inscrições ganha a
coluna **Comprovante** com `Pendente`/`Enviado`. O estado é derivado dos arquivos, então some
sozinho quando o comprovante chega; não sobrescreve a situação oficial da inscrição.

**Homologar sem comprovante (dispensa):** no painel, abra a inscrição e marque **Homologar sem
comprovante de pagamento** na barra lateral, escolhendo o **motivo** — *Equipe da federação*,
*Isenção da taxa (cortesia/convite)*, *Pagamento conferido fora do sistema* ou *Outro*. Ao
marcar, a situação vira **Aprovada** se ainda estava `recebida` ou `em análise` (um status
escolhido na mesma edição é respeitado). A dispensa:
- vale para todas as inscrições do atleta naquele evento (o comprovante já é por competição, não
  por categoria) — inclusive as criadas depois, ao adicionar outra categoria de idade;
- troca a coluna **Comprovante** de `Pendente` para `Dispensado` e registra **quem** liberou e
  **quando** (`Dispensa registrada por/em`, preenchidos automaticamente);
- tira o alerta de pendência e o botão de envio da área do atleta; em **Comprovantes**, a
  competição aparece como *Dispensado pela federação*;
- **não apaga nem substitui** um comprovante já enviado — se houver arquivo, o histórico continua;
- é reversível: desmarcar limpa motivo/autor/data e a pendência volta se não houver comprovante.

**Cadastro novo entra como "Pendente de ativação"** e recebe um e-mail com o link
`/area/ativar?token=…`. Ao clicar, o e-mail é confirmado e a conta vira **Ativa** — o atleta já
entra com e-mail e senha, sem esperar aprovação manual. O link é de uso único e não expira
enquanto não for usado. No painel, o menu **Cadastros aguardando ativação** (com contador) abre
a lista de contas `status = pendente`; se o e-mail não chegar, o administrador pode mudar a
situação para **Ativa** para liberar manualmente (a liberação também marca o e-mail como
confirmado). Cada ativação registra data e, quando manual, quem liberou.
Ela **não** dá acesso ao `/admin`: `admin.user` é `users`, e os helpers de acesso exigem
`user.collection === 'users'` (`src/access/index.ts`). Os endpoints de autenticação que o
Payload criaria para `atletas` (`/api/atletas/login`, `/me`…) são bloqueados em `src/proxy.ts`.

**LGPD:** CPF e dados marcados como sensíveis são gravados cifrados (AES-256-GCM) com índice
cego (HMAC) para busca; o CPF aparece mascarado. Cada aceite guarda o texto exibido, a versão,
o hash e a data, com IP pseudonimizado. O prazo de retenção é calculado por formulário no
momento do envio (`retencaoAte`) e o **expurgo roda sozinho uma vez por dia** no processo do
site (`src/lib/lgpd/expurgo.ts`): inscrição vencida e seus arquivos privados são eliminados.
Desligue com `EXPURGO_DESATIVADO=1` se uma data de retenção estiver errada.

A **trilha de auditoria** de acesso a dado pessoal sai como linha JSON no stdout
(`audit="acesso_dado_pessoal"`), coletada pelo promtail e consultável no Loki: quem (usuário do
painel), o quê (coleção/documento), quando e o IP pseudonimizado. Cobre leitura, alteração e
exclusão em `inscricoes`, `arquivos-inscricao` e `atletas` pelo painel. É log, não tabela — o
schema é aplicado por migrations e criar coleção nova exigiria uma migration gerada contra o
banco de produção; trocar por tabela é um passo separado.

### Exportar inscritos de um evento ou formulário

Há dois caminhos, ambos só para **administradores**:

- **Por evento (o mais direto):** abra **Inscrições › Inscrições recebidas**. No topo da lista,
  o bloco **Exportar inscrições** lista os eventos que já receberam inscrições; escolha o evento
  e clique em **Exportar CSV**. O arquivo reúne as inscrições de **todos os formulários daquele
  evento** e, quando há mais de um, ganha a coluna **Formulário** para diferenciá-las.
- **Por formulário:** abra **Inscrições › Formulários de inscrição** e entre no formulário. No
  topo da tela, o botão **Exportar inscritos (N)** baixa o CSV daquele formulário.

O CSV tem uma linha por inscrição e uma coluna por pergunta:

- Traz protocolo, situação, **tipo de inscrição** (*Titular* ou *Dependente*), data de envio,
  versão do formulário, **inscrito** (quem compete), **conta responsável**, e-mail, CPF, nascimento,
  telefone, cidade/UF, idade, **categoria de peso**, responsável legal (quando menor) e
  consentimentos aceitos, além de **todas as respostas** — inclusive as de versões anteriores do
  formulário (entram no fim, com o rótulo congelado no snapshot).
- Abre direto no Excel em português: UTF-8 com BOM, separador `;` e valores entre aspas.
- A exportação é registrada na trilha de auditoria (`audit="acesso_dado_pessoal"`); dados
  marcados como sensíveis são decifrados apenas nesse arquivo.
- Endpoints: `GET /api/inscricoes/exportar?evento=:id` e
  `GET /api/formularios-inscricao/:id/exportar` (exigem sessão de administrador).

### Arquivo no formulário (upload privado)

Na aba **Campos**, o bloco **Arquivo (upload)** pede um documento ao atleta — atestado médico,
comprovante de pagamento, declaração do responsável etc.

- **Tipos aceitos** por campo: PDF, PDF ou foto, ou só foto (JPG/PNG). O limite é **2 MB por
  arquivo** e **10 MB por inscrição**, conferido no navegador e de novo no servidor.
- O arquivo **não fica público**: vai para a coleção `arquivos-inscricao` e para o volume
  `uploads-inscricoes`, nunca para `media`. No painel, a inscrição tem o bloco **Arquivos
  enviados**; o atleta baixa o próprio arquivo em **Área do atleta › Inscrição › O que você
  respondeu**.
- Comprovante enviado **depois** da inscrição entra pelo mesmo cofre, com o campo
  `comprovante-pagamento`, e aparece no bloco **Comprovantes de pagamento** do painel. O atleta
  o envia em **Área do atleta › Comprovantes** ou no detalhe da própria inscrição.
- Toda inscrição e todo comprovante geram uma cópia por e-mail para a federação, com os
  arquivos em anexo (ver *E-mail transacional*).
- Fotos são reencodadas com `sharp` (orientação aplicada e EXIF/GPS removidos) antes de gravar;
  PDFs têm o cabeçalho `%PDF-` conferido.
- O download do atleta usa `GET /area/inscricoes/:protocolo/arquivos/:id`, que exige a sessão
  do atleta e confere o dono do arquivo. A API do Payload só serve o arquivo para o painel.
- Limite de upload: o Server Action usa `bodySizeLimit: '12mb'` em `next.config.ts` — sem isso
  o padrão de 1 MB do Next corta a requisição antes da validação.

### Coerência entre campos (grupos de opções)

Campos de seleção podem depender de outro campo para não aceitar combinações impossíveis — por
exemplo, **Master 40+** com **Infantil 35 kg**.

- Em cada opção de **Seleção única** ou **Múltipla escolha** existe o campo **Grupo**. Opções
  que pertencem à mesma faixa recebem o mesmo grupo (ex.: `infantil`, `sub15_sub17`,
  `sub20_adulto_master`).
- No campo que deve ser filtrado (ex.: **Categoria de peso**), preencha **Filtrar opções pelo
  campo** com o nome técnico do campo que define o grupo (ex.: `categoria_idade`).
- O atleta só vê as opções do grupo da categoria escolhida; ao trocar a categoria, uma opção
  incompatível é limpa automaticamente. O servidor repete a regra na validação, então um
  payload forjado também é rejeitado.
- Opções sem grupo continuam sempre visíveis. Sem o campo de referência preenchido, as opções
  com grupo ficam ocultas.

### Modal de confirmação com o edital

Na aba **Mensagens › Modal antes do envio**, o formulário pode exibir um modal quando o atleta
clica em **Enviar inscrição**, no último passo:

- **Título** e **texto** do modal são livres; o texto aparece acima do arquivo.
- **Arquivo exibido no modal** escolhe um documento de **Documentos** (o PDF de um edital
  publicado aparece lá automaticamente). Só documentos com **Visível no site** podem ser
  escolhidos, e publicar o formulário valida isso.
- Com o modal configurado, nada é gravado antes do clique em **Confirmar e enviar**. Sem
  arquivo e sem texto, o envio continua direto, como antes.

## Filiação

Módulo em *Filiação* no painel. A conta do site (`atletas`) continua sendo o acesso; o
registro esportivo é `pessoas`, e a filiação anual é uma linha em `filiacoes`.

### Coleções e configuração

| Peça | Para que serve |
|---|---|
| **Pessoas** | Registro canônico de atletas, treinadores e árbitros. Pode existir sem conta (árbitro cadastrado pela secretaria) e aponta para a conta e/ou o dependente. CPF cifrado + índice cego único; admin/secretaria veem o CPF no formulário (leitura auditada), as listas usam a máscara. |
| **Clubes** | Entidade legal (CNPJ, responsável, CTs). O clube não tem conta no site. |
| **Filiações** | Registro anual por dono/tipo/temporada. Guarda categoria, valor total (acompanha a soma das parcelas), quantidade de parcelas, pagamento (calculado pelas parcelas), validade, número, comprovante, consentimentos e histórico. |
| **Arquivos de filiação** | Upload privado (comprovante de cada parcela enviado pela área e documentos anexados por admin/secretaria). O campo **Parcela** aponta a parcela (1–3). Volume `uploads-filiacao`. |
| **Parcelas de filiação** | Cobrança parcela a parcela: número (1–3), valor, vencimento, status (pendente/paga), comprovante, Pix, pago em/por, observações e situação calculada (paga, pendente ou vencida). A secretaria controla; a criação/exclusão de linhas é admin. A filiação só pode ficar Ativa quando todas estiverem pagas. |
| **Valores de filiação** | Tabela por temporada/tipo/categoria, incluindo **Atleta Social**. O valor é copiado para a filiação no pedido; alterar a tabela não mexe em quem já pediu. |
| **Configurações de filiação** | Temporada, abrir/fechar solicitações, publicar a tabela no site, chave/titular/nome/cidade do Pix e textos da área. |

A **temporada de 2027** já está na tabela: Sub-13/Sub-15 R$ 100; Sub-17/Sub-20/Adulto/Master
R$ 200; treinador R$ 150; clube R$ 300; árbitro sem custo; **Atleta Social R$ 0,00** (gratuito,
editável). Sub-23 e Sênior são cobrados como **Adulto** (a idade de referência é 31/12 da
temporada, como nas competições; Master a partir dos 35). O padrão é **tabela não publicada** e
**solicitações fechadas** — a federação liga os interruptores quando for abrir.

**Atleta Social** é uma modalidade própria (`tipo: atleta-social`), com linha própria na tabela
de valores. A migração cria a linha com **R$ 0,00**; a secretaria pode definir outro valor em
*Filiação › Valores de filiação* (tarifa reduzida ou gratuita). A modalidade é escolhida no
formulário e passa pela aprovação da secretaria. Atleta regular e Atleta Social são
**excludentes na mesma temporada**: quem tem uma não pode abrir a outra. Atleta Social **não
parcela** (se a tarifa for maior que zero, é paga à vista em uma única linha de pagamento).
O perfil editorial em `/filiacao` é opcional: o seed já traz "Atleta Social" em bases novas;
numa base existente, adicione o perfil em *Filiação › Filiação* se quiser anunciá-lo.

### Quem pode fazer o quê

| Papel | Filiação | Restante do painel |
|---|---|---|
| **Administrador** | tudo | tudo, inclusive usuários e conteúdo |
| **Secretaria** | cria/edita Pessoas, Clubes, Filiações, Valores e Configurações de filiação; edita as Parcelas de filiação (status, vencimento, valor, comprovante, observações); anexa documentos; aprova e marca pagamento | vê **Cadastros e Inscrições** (Contas de atleta, cadastros pendentes, Dependentes, Formulários de inscrição, Inscrições e Arquivos de inscrição), conteúdo e globais — somente leitura; só vê o próprio usuário; pode enviar imagens (logo de clube); não cria/edita conteúdo nem configurações do site |
| **Editor de conteúdo** | sem acesso | cria/edita conteúdo; só vê o próprio usuário (não a equipe) |

A secretaria é o papel operacional da filiação. O grupo **Filiação** fica disponível para
`admin` e `secretaria`; o editor de conteúdo não entra nele. Para criar um usuário da
secretaria, o administrador escolhe **Perfil > Secretaria (filiação)** em **Usuários do
painel**. Quem já estava logado precisa entrar de novo para o novo perfil valer no token.

**Parcelas de filiação** é a tela de controle do pagamento parcelado. A secretaria edita cada
parcela (status, vencimento, valor, comprovante, observações) e vê o QR/valor/Pix e quem
confirmou. A criação e a exclusão de linhas ficam com o admin; a quantidade inicial (1x/2x/3x) é
escolhida pelo filiado e a geração é automática. A lista tem busca por rótulo e filtros por
coluna (status, vencimento etc.).

![Painel da secretaria](.docs/e2e-secretaria-admin.png)

O campo CPF de **Pessoas** fica editável e é exibido decifrado para admin/secretaria (a leitura
é auditada); as listas continuam usando a máscara. No restante do painel a secretaria é
somente-leitura: ela vê toda a área de **Inscrições** e o atalho **Cadastros aguardando
ativação**, mas não cria nem edita contas, dependentes, formulários, inscrições ou arquivos de
inscrição.

### Fluxo do site

1. A pessoa cria a conta em `/area/criar-conta` (atletas, treinadores e responsáveis legais) ou
   entra em `/area/entrar`.
2. Em `/area/filiacao`, o titular vê a própria situação e a dos dependentes. Pode solicitar
   filiação de **atleta**, **atleta social**, **treinador** ou **árbitro**; a categoria de idade
   e o valor são calculados no servidor.
3. A solicitação nasce como *Solicitada*. O formulário oferece **1x, 2x ou 3x** para atleta
   regular e treinador; as parcelas ganham vencimentos mensais e cada uma tem seu **QR Pix**
   (Copia e Cola no próprio BR Code, sem gateway). Atleta Social e clube pagam à vista; árbitro
   é isento. O filiado envia um **comprovante por parcela** (PDF/JPG/PNG).
4. A secretaria confere cada parcela na tela **Parcelas de filiação** e marca como **Paga**. O
   pagamento da filiação só fica **Pago** quando a última parcela é marcada; o status **Ativa**
   só é aceito nesse momento (ou quando isento), e o número
   `FELPMA-{temporada}-{ATL|SOC|TEC|ARB|CLB}-{id}` é gerado ali. Se uma parcela de uma filiação
   ativa for reaberta, a filiação volta para **Em análise** e o pagamento para pendente.
5. A federação recebe um e-mail operacional (best-effort) a cada nova solicitação e a cada
   comprovante (com a parcela). A caixa é definida por `EMAIL_FEDERACAO`; em dev o adaptador
   simulado imprime o envio no terminal.

![Formulário de solicitação de filiação 2027, com as opções de 1x, 2x e 3x](.docs/e2e-filiacao-solicitar.png)

**Parcelamento:** só **Atleta (regular)** e **Treinador** parcelam, em **1x, 2x ou 3x**. A 1ª
parcela vence no dia da solicitação e as demais são mensais; o formulário mostra valores e
vencimentos de cada opção. A divisão é em centavos (ex.: R$ 200,00 em 3x = 66,67 + 66,67 +
66,66). Cada parcela tem seu próprio Pix (txid ...P1, ...P2, ...P3) e o comprovante é enviado
por parcela. A secretaria controla status (pendente/paga), vencimento, valor, comprovante,
observações, quem confirmou e quando; a situação **Vencida** é calculada pelo vencimento. O
valor total da filiação acompanha a soma das parcelas editadas pela secretaria.
**Atleta Social, clube e árbitro não parcelam** (clube e Atleta Social pagam à vista em uma
única linha; árbitro é isento). A filiação só fica **Ativa** quando todas as parcelas estão
pagas.

![Parcelas de filiação — controle da secretaria](.docs/e2e-secretaria-parcelas.png)

![Edição de uma parcela — status, vencimento, valor, comprovante e observações](.docs/e2e-secretaria-parcela.png)

**Menores:** o responsável cadastra o menor em `/area/dependentes` com o CPF e usa **Filiar
este menor** (Atleta) ou **Filiar este menor como atleta social**. A modalidade social também
passa pela aprovação da secretaria. A conta é do responsável; o dono da filiação é a pessoa do
dependente. O menor não tem login e a conta de menor não consegue se auto-filiar. Sem CPF, o
dependente ainda pode ser inscrito em eventos, mas não filiado.

**Clubes:** o clube e a filiação de clube são cadastrados só pela secretaria. O clube não
parcela; o pagamento é uma única linha em **Parcelas de filiação**. O QR Pix do clube aparece no
próprio registro de filiação, no painel. O site não oferece cadastro de clube; o perfil
"Clube / CT" em `/filiacao` leva ao contato.

**Árbitros:** podem ser cadastrados pelo site (com conta) ou pela secretaria (pessoa sem conta).
O registro é sempre `pagamento: isento`, `valor: 0`, sem QR Pix.

**Numeração e duplicidade:** a combinação `(pessoa|clube, tipo, temporada)` é única pela chave
`chave` (índice único). Atleta regular e Atleta Social também são **excludentes na mesma
temporada** (não se pode ter as duas). A situação *Vencida* é calculada pela data de validade,
não digitada. *Suspensa*, *Cancelada* e *Rejeitada* são status administrativos. Uma solicitação
rejeitada ou cancelada na mesma temporada não pode ser recriada pelo site; a federação reabre
pelo painel.

### Carteirinha virtual

Quando a filiação está **Ativa**, o atleta (ou o responsável por um dependente) abre
`/area/carteirinha` e vê a carteira virtual do vínculo. A área do atleta ganhou o atalho
**Carteirinha** e o botão **Abrir carteirinha**; se há mais de um vínculo ativo (titular e
dependentes), cada um tem o seu cartão.

O cartão mostra nome, iniciais, tipo (Atleta, Atleta Social, Treinador, Árbitro), categoria,
temporada, registro, validade e clube/CT. O QR abre `/verificar-filiacao/<token>`, uma página
pública que confirma o vínculo ativo com nome, registro, tipo, categoria, temporada, validade e
clube — **sem CPF, nascimento, endereço ou e-mail**. O token é assinado (HMAC) com
`FILIACAO_VERIFICACAO_SECRET` (fallback `PAYLOAD_SECRET`); trocar o segredo invalida QRs já
emitidos. A página é `noindex` e não permite enumerar filiações.

O botão **Baixar PDF** gera a carteirinha em tamanho ID-1 (85,6 × 54 mm), com autenticação da
sessão do atleta; só o titular/responsável com filiação ativa consegue baixar. Filiação
vencida, suspensa, cancelada ou em andamento não tem carteirinha; um QR válido para ela mostra
que o vínculo não está ativo.

![Carteirinha virtual de filiado](.docs/e2e-carteirinha.png)

**Apple Wallet / Google Wallet.** Os botões aparecem quando as credenciais da federação estão
configuradas; sem elas a carteira em PDF + QR continua igual. O código gera:

- **Apple Wallet:** `.pkpass` assinado; configure `APPLE_WALLET_PASS_TYPE_ID`,
  `APPLE_WALLET_TEAM_ID`, `APPLE_WALLET_SIGNER_CERT_PEM`, `APPLE_WALLET_SIGNER_KEY_PEM`,
  `APPLE_WALLET_WWDR_PEM` e, se o certificado tiver senha, `APPLE_WALLET_SIGNER_KEY_PASSPHRASE`.
  Requer Apple Developer Program, um Pass Type ID e o certificado intermediário WWDR da Apple.
- **Google Wallet:** link “Salvar no Google Wallet” assinado; configure
  `GOOGLE_WALLET_ISSUER_ID` e `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` (JSON ou base64 da conta de
  serviço autorizada no Google Wallet Business Console). A classe e o objeto são criados pelo
  próprio JWT no primeiro salvamento; `GOOGLE_WALLET_CLASS_ID` é opcional.
- O `docker-compose.yml` já repassa essas variáveis ao site; os PEM/JSON podem ser base64 de uma
  linha para caber no `.env`. `NEXT_PUBLIC_SERVER_URL` precisa ser o domínio público, pois o QR,
  o logo do Google Wallet e o link de verificação usam esse endereço.

O passe do wallet é um retrato do momento em que foi salvo; a **verificação pelo QR é a fonte
de verdade** para saber se o vínculo continua ativo. Atualizações automáticas de passes já
salvos (web service da Apple / API do Google) não estão implementadas.

### Operação e verificação

- Migration: `src/migrations/20261218_030313_filiacao.ts` (inclui as tabelas novas, as colunas
  em `atletas`/`dependentes`/`centros` e os nove valores iniciais de 2027). Rode `pnpm migrate`
  no ambiente migrado.
- Migration: `src/migrations/20261229_215518_secretaria.ts` (adiciona `secretaria` ao enum de
  perfis e torna `pessoas.cpf` NOT NULL — CPF obrigatório no cadastro de pessoa). Rode
  `pnpm migrate` no ambiente migrado.
- Migration: `src/migrations/20261230_125816_parcelamento.ts` — cria `parcelas_filiacao`,
  adiciona `filiacoes.quantidade_parcelas` e `arquivos_filiacao.parcela` e inclui o valor
  `atleta-social` nos enums de tipo de filiação, valores e perfis.
- Migration: `src/migrations/20261230_125922_atleta_social_valor.ts` — dados: cria a linha de
  **Atleta Social** (R$ 0,00, editável) para as temporadas já cadastradas e converte as
  filiações pagas antigas em uma parcela única (1x legado). Rode depois da migração de
  esquema.
- `pnpm verificar:filiacao` — API local (55 verificações): tabela, categoria, criação de pessoa,
  número, duplicidade, isolamento entre contas, menor pelo responsável, árbitro sem conta,
  clube, Atleta Social, parcelamento em 3x, divisão em centavos, Pix por parcela, bloqueio de
  ativação com parcela em aberto, pagamento só na última parcela, reabertura, valor total
  acompanhando as parcelas, troca da chave Pix regenerando as parcelas e acesso REST.
  Apaga os dados de teste no fim.
- `pnpm e2e:filiacao` — navegador (Playwright, 28 verificações): login, área, Atleta Social sem
  parcelamento, solicitação de atleta em 3x, QR por parcela, comprovante e download
  autenticado, progresso das parcelas, menor, treinador com parcelamento, árbitro e tabela
  pública. Precisa do site rodando em `NEXT_PUBLIC_SERVER_URL` e de
  `pnpm exec playwright install chromium`. Também apaga os dados de teste e restaura a
  configuração.
- `pnpm verificar:permissoes` — API local (54 verificações): secretaria x editor x admin em
  pessoas, clubes, filiações, valores, configurações, conteúdo, cadastros, inscrições, usuários
  e **Parcelas de filiação**. Confere que a secretaria lê/confirma parcelas, que o editor não
  acessa, que a secretaria vê Cadastros e Inscrições mas não cria/edita, que o CPF aparece
  decifrado para ela, que não promove a si mesma e que só vê o próprio usuário. Apaga os dados
  de teste no fim.
- `pnpm e2e:secretaria` — navegador (Playwright, 21 verificações): login no `/admin`, grupo
  Filiação com criação, **lista de Parcelas de filiação com as três parcelas e formulário de
  edição da parcela (status, vencimento, valor, comprovante, observações)**, formulário de
  Pessoa com CPF editável e decifrado, conteúdo somente leitura, Cadastros e Inscrições somente
  leitura, atalho de cadastros pendentes, Configurações de filiação editáveis, Configurações do
  site somente leitura e lista de usuários só com a própria secretaria. Precisa do site rodando
  e do Chromium instalado.
- `pnpm e2e:carteirinha` — navegador (Playwright, 14 verificações): cria conta e filiação ativa
  de teste, confere a carteirinha, QR de verificação pública (também sem login), bloqueio de
  CPF/PII, PDF autenticado, sessão obrigatória e token adulterado. Precisa do site rodando e do
  Chromium instalado. Apaga os dados de teste no fim.
- O volume `uploads-filiacao` foi adicionado ao `docker-compose.yml` e ao backup de produção.
  Sem ele, os comprovantes enviados pela área se perdem no deploy.

### O que ainda fica para depois

- Exclusão de conta com filiação ativa: o fluxo de exclusão da área ainda não verifica
  `filiacoes`. A conta sai, mas o registro em `pessoas`/`filiacoes` permanece (o histórico
  fica com a federação). O jurídico precisa decidir se a exclusão é bloqueada ou se a
  filiação é encerrada antes.
- Checklist de documentos: admin/secretaria já anexam documentos em **Arquivos de filiação**
  (atestado, CREF, certificado de arbitragem, estatuto etc.), mas a área do filiado envia o
  comprovante de cada parcela e não há exigência/aprovação por documento.
- Foto na carteirinha: o cadastro não tem campo de foto; o cartão usa as iniciais do nome.
  Para uma foto oficial, é preciso criar o campo/imagem no cadastro e o upload pela área.
- Atualização automática de passes já salvos no Apple/Google Wallet: hoje o QR é a verificação
  em tempo real; se a filiação for suspensa, o passe salvo continua exibindo os dados antigos
  até o QR ser conferido.
- Comprovação de Atleta Social: a modalidade é escolhida pelo filiado no formulário e a
  secretaria aprova/rejeita manualmente; não há upload de comprovação de condição social nem
  fluxo de aprovação próprio.
- Baixa automática de parcelas: a secretaria marca cada parcela como paga manualmente (não há
  leitura automática de extrato/Pix); se a federação quiser conciliação automática, precisa de
  um gateway ou integração bancária.
- Backfill em lote das contas/dependentes antigos para `pessoas`: a criação é sob demanda (a
  primeira solicitação/visita à filiação cria a pessoa). O histórico antigo não é migrado.
- Numeração sequencial por tipo/temporada: o número atual usa o `id` interno (estável e sem
  corrida). Se a federação quiser 1, 2, 3… por tipo, troca-se a função em
  `src/lib/filiacao/numero.ts`.
- O texto do consentimento está versionado em `src/lib/filiacao/consentimento.ts`; uma revisão
  jurídica deve atualizar texto e versão juntos.

## Resultados

**Importe a súmula em vez de digitar.** Em **Competições › Resultados**, o bloco
**Importar súmula** (e o botão **Importar linhas** dentro de um resultado já aberto) leva a
`/admin/importar-resultado`. O fluxo é curto: escolher onde gravar, mandar o arquivo, conferir
linha a linha e importar. Nada é gravado antes da conferência.

![Tela de importação de súmula](.docs/e2e-importar-sumula.png)

![Conferência das linhas lidas do PDF](.docs/e2e-importar-conferencia.png)

### O que dá para mandar

| Entrada | Quando usar |
|---|---|
| **PDF da súmula** | O mesmo arquivo que vai em *Súmula oficial (PDF)*. É o caminho normal: é o que a federação já publica. |
| **Planilha `.xlsx`** | A exportação do owlcms ou a planilha que gerou o PDF. Mais fiel que o PDF: lê todas as abas com o mesmo cabeçalho (uma por sessão). |
| **CSV/TSV** | Exportação de qualquer outra ferramenta. |
| **Tabela colada** | Último recurso: cole direto do Excel/navegador, com a linha de títulos. |

O leitor de PDF não procura texto solto: ele usa a posição de cada palavra na página para
reconstruir a tabela (linhas pelo eixo Y, colunas pelo eixo X, grupos *Arranco/Arremesso/Total*
pelo rótulo acima das tentativas). Por isso funciona com a súmula do owlcms, que tem cabeçalho
em duas alturas (*Classifi* + *cação*) e células que não têm borda.

### O que a aplicação entende

- **Categoria do owlcms** — `U13 M 32` vira Sexo masculino, Sub-13 e `32 kg`; `INF W 40+` vira
  Sub-13, feminino, `+40 kg`; `M35 70` vira Master, `70 kg`; `SR M >110` vira Sênior, `+110 kg`.
  `YTH` entra como Sub-17 e `JR` como Sub-20. Quando a linha não traz sexo/categoria, vale a
  **seção** acima dela (`U13 M 38`) — que pode atravessar páginas.
- **Marcas** — `25,10`, `25.1` e `25,10 kg` são o mesmo número. `(12)` é tentativa perdida e não
  entra no máximo; `-`, `N/T` e vazio viram 0 (bomb out), e o site mostra *N/T*.
- **Nome** — sobrenome e nome separados viram *Nome SOBRENOME* (como a federação publica). Quando
  o PDF cola os dois na mesma célula (`SALOMAO ALVES BRITO Davi`), a caixa alta separa o
  sobrenome do nome próprio.
- **Total** — usa o total da súmula; se não houver, soma arranco + arremesso.
- **Colocação** — usa a classificação da súmula. Só calcula pelo total (dentro de
  sexo + idade + peso) para as linhas que vieram sem posição; o *Recalcular a colocação* é opcional
  e fica **desligado** por padrão, para não mexer na ordem oficial.
- **Conferência** — cada linha pode ser corrigida na tela (atleta, clube, sexo, idade, peso, marcas)
  e desmarcada se não for atleta. Avisos aparecem quando falta sexo/idade/peso, quando o total não
  bate com arranco + arremesso, quando o peso corporal passa da categoria ou quando o atleta
  repete na mesma categoria.
- **Acrescentar × substituir** — importar o resultado masculino e depois o feminino no mesmo
  documento é o caso comum: *Acrescentar às linhas atuais* ignora quem já está na mesma categoria
  (nome + sexo + idade + peso), então importar o mesmo arquivo duas vezes não duplica.

### Endpoints

Ambos exigem sessão de **administrador** e são usados pela tela de importação:

- `POST /api/resultados/analisar` — corpo `{ arquivo: { nome, base64 } | { nome, texto }, opcoes }`.
  Devolve a grade lida, as linhas prontas e os avisos. **Não grava nada.**
- `POST /api/resultados/importar` — corpo `{ resultadoId | novo, modo, linhas, recalcularColocacao }`.
  Valida as linhas (nome, sexo, categoria de idade e de peso são obrigatórios), grava e revalida
  o site.

O código fica em `src/lib/importacao-resultados/`: `pdf.ts` (coordenadas), `planilha.ts`
(XLSX/CSV/texto), `colunas.ts` (reconhecimento de cabeçalho), `categorias.ts` (códigos de
categoria), `converter.ts` (grade → linhas) e `gravar.ts` (validação). O leitor de PDF usa o
`pdfjs-dist` e a planilha usa o `exceljs`; os dois ficam fora do bundle do servidor
(`serverExternalPackages`).

## Editais

Em **Competições › Editais**, o edital é cadastrado como conteúdo estruturado — não é preciso
produzir o PDF fora do painel. As abas cobrem:

- **Edital** — número/ano, título da convocação, data e horário, local, endereço, abertura e
  disposições preliminares.
- **Inscrições e taxas** — janela de inscrições, e-mail para comprovante, texto, tabela de
  taxas e regras posteriores à tabela.
- **Categorias** — categorias de idade e tabelas de peso (masculino/feminino).
- **Requisitos e textos finais** — requisitos, regras (IWF), direitos de imagem e disposições
  finais.

Os textos aceitam placeholders trocados na geração: `{ano}`, `{titulo}`, `{data}`, `{local}`,
`{cidade}`, `{inscricoesDe}`, `{inscricoesAte}` e `{emailInscricao}`. Ao salvar com
**Publicado no site** marcado, o sistema gera um PDF A4 no padrão da federação (cabeçalho,
tabelas e assinatura, **sem a marca d'água central**) e cria/atualiza automaticamente um
documento em **Documentos › Editais e notas oficiais**. O botão **Baixar PDF** no topo da
edição abre a versão atual mesmo antes de publicar.

O PDF é gerado em `src/lib/editais/pdf.ts` (PDFKit) e o conteúdo padrão fica em
`src/lib/editais/padrao.ts`. Para mudar o texto de um edital específico, edite os campos; para
mudar o padrão de todos os novos, ajuste `padrao.ts`.

### E-mail transacional (Resend)

O site usa o adaptador oficial `@payloadcms/email-resend` (`src/lib/email.ts`). Com ele saem:

- o **link de ativação** da conta de atleta (cadastro);
- a **recuperação de senha** da área do atleta;
- a **confirmação de inscrição**, com evento, protocolo, respostas, link da inscrição e o
  **comprovante de inscrição em PDF anexo** (se o PDF falhar ou o Resend recusar o anexo, o
  e-mail é reenviado sem ele e sem anunciá-lo — o comprovante continua disponível na área do
  atleta);
- a **cópia operacional da federação** de cada inscrição recebida e de cada comprovante de
  pagamento enviado depois, com os arquivos em anexo e `Reply-To` do atleta.

Configure `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` e `EMAIL_FROM_NAME` no `.env` (e no ambiente
de produção). O domínio do remetente precisa estar verificado no Resend com os registros SPF e
DKIM. A chave começa com `re_` e é criada em **API Keys**.

A caixa da federação é definida por `EMAIL_FEDERACAO`; sem a variável, o padrão é
`lpomaranhao@gmail.com`. Se o Resend recusar o envio com anexo, o sistema tenta de novo sem
anexo para a federação ao menos ser avisada — o original continua no painel.

O formulário de **Contato** (`/contato`) grava a mensagem em **Mensagens de contato** e manda
um aviso para `EMAIL_CONTATO` (padrão `contato@felpma.com.br`), com `Reply-To` do visitante —
basta responder no cliente de e-mail para falar com ele. O envio é best-effort: se o Resend
falhar, a mensagem continua no painel e o visitante vê o sucesso normal.

**Responder pelo painel:** abra a mensagem, escreva em *Resposta ao visitante*, marque *Enviar
esta resposta por e-mail ao visitante* e salve. O e-mail sai com o texto e a mensagem original
citada, com `Reply-To` da caixa de contato (a resposta do visitante volta para a federação); a
caixa é desmarcada sozinha, *Respondida em* é preenchido e a situação vira **Respondida**. Se o
envio falhar, aparece o erro e nada é marcado como respondido — salvar de novo tenta outra vez.

- **Sem as credenciais em produção:** o cadastro de atleta é bloqueado com uma mensagem clara
  (melhor do que criar uma conta que nunca poderá ser ativada); a recuperação de senha fica
  oculta. A confirmação de inscrição e a cópia da federação apenas registram o erro no log — a
  inscrição já foi feita.
- **Sem as credenciais em desenvolvimento:** nada quebra. O link de ativação/recuperação é
  impresso no terminal (`[e-mail simulado] … link=…`) e o destinatário/assunto dos avisos da
  federação também.

### Chaves de LGPD (obrigatórias em produção)

- `LGPD_CHAVE_CAMPOS` — 32 bytes em base64 (`openssl rand -base64 32`). **Perder a chave é
  perder os dados cifrados.** Guarde uma cópia fora do servidor.
- `LGPD_HASH_SALT` — sal do índice cego (`openssl rand -hex 32`).

Sem `LGPD_CHAVE_CAMPOS`, o app falha ao gravar dado pessoal em produção (de propósito).

### Verificação rápida do módulo

```bash
pnpm verificar:inscricoes
pnpm verificar:dependentes
```

`verificar:inscricoes` cria evento/formulário de teste, confere a cifra do CPF, a retenção e o
isolamento de acesso (token de atleta não cria competição, não lista usuários do painel etc.).
Precisa do site rodando.

`verificar:dependentes` usa a API local (não precisa do site) e confere o modelo de terceiros:
cadastro de menor, recusa de adulto, isolamento entre contas, nome/idade congelados na inscrição,
consulta por pessoa, CSV e bloqueio de exclusão de dependente com histórico.

## Estrutura do código

```
src/
  app/(frontend)/     páginas públicas
  app/(payload)/      painel e API do Payload (gerado; não editar)
  collections/        coleções do CMS (notícias, competições, resultados, filiação…)
  globals/            páginas fixas (home, filiação, federação, configurações) + ConfigFiliacao
  components/         componentes do site (cabeçalho, cartões, mapa, QR Pix…)
  lib/                consultas, formatação de datas, constantes
  lib/filiacao/       regras da filiação: categoria, Pix, número, pessoas, consultas
  migrations/         migrations do banco (produção)
  seed/               conteúdo de exemplo
```

## Mudando o modelo de dados

Em desenvolvimento, o Payload sincroniza o banco sozinho quando você altera uma coleção. Antes de publicar, gere uma migration:

```bash
pnpm migrate:create nome-da-mudanca
pnpm generate:types
```

Em produção, as migrations pendentes rodam automaticamente quando o servidor inicia.

## Publicando

O build não precisa de banco: as páginas são renderizadas a cada visita, então o que muda no painel aparece no site na hora.
### Em um servidor com Docker (VPS)

A VPS (187.41.102.127) tem um Caddy compartilhado (`ingress-caddy`, em
`/srv/apps/ingress`) que segura as portas 80/443 e serve também outros projetos.
Este projeto **não** sobe um proxy próprio: ele entra na network Docker `ingress`
e o domínio é publicado pelo snippet `deploy/caddy/felpma.caddy`, que
`sh deploy/reload-caddy.sh` instala em `/srv/apps/ingress/caddy/conf.d/`, valida
e recarrega. O Caddy faz o TLS (Let's Encrypt) e o reverse proxy até o container
`felpma-site:3000`.

Uma vez na máquina:

```bash
git clone git@github.com:mandrecorrea5/felpma.git /srv/apps/felpma
cd /srv/apps/felpma
docker network create ingress          # idempotente, só na primeira vez
cp .env.example .env                   # PAYLOAD_SECRET, POSTGRES_PASSWORD,
                                       # NEXT_PUBLIC_SERVER_URL=https://felpma.com.br
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile producao up -d --build
```

O overlay de produção não publica porta nenhuma no host (nem o 5432) e trava os
limites de CPU/memória.

**Deploy automático** (`.github/workflows/ci.yml`): o CI entra por SSH como o
usuário `deploy` (compartilhado com os outros sites da VPS, grupo `docker`), com
uma chave **travada em `/usr/local/bin/felpma-deploy`** (`restrict,command=`):
ela só aceita `deploy <sha>`, não abre shell. O script é `deploy/remote-deploy.sh`
(reinstale em `/usr/local/bin` como root quando mudar): faz backup, posiciona o
repo no SHA, sobe a stack, espera o healthcheck, recarrega o Caddy e volta ao SHA
anterior se falhar. Secrets do GitHub: `VPS_HOST`, `VPS_USER` (`deploy`),
`VPS_SSH_KEY` (privada) e `VPS_KNOWN_HOSTS` (saída de `ssh-keyscan -t ed25519 <host>`).
O `git fetch` do `deploy` usa uma deploy key só de leitura deste repositório
(`~deploy/.ssh/github_felpma`, host `github-felpma`).

Outro site na mesma VPS segue o mesmo modelo: uma chave própria no
`~deploy/.ssh/authorized_keys` apontando para o seu `<site>-deploy`.

DNS: `felpma.com.br` e `www.felpma.com.br` apontando para o IP da VPS. O `www` é
redirecionado para a raiz.

### Em plataformas serverless (Vercel e similares)

Nessas plataformas o disco não é persistente. Antes de publicar, configure um armazenamento de arquivos do Payload (por exemplo `@payloadcms/storage-s3` ou `@payloadcms/storage-vercel-blob`) e um Postgres gerenciado.

### Antes de ir ao ar

- [ ] Trocar a senha do administrador e criar usuários *Editor* para quem publica conteúdo
- [ ] Preencher *Configurações do site*: logo, CNPJ, endereço, e-mail, redes sociais
- [ ] Substituir todos os placeholders `[...]` e os PDFs de exemplo
- [ ] Revisar a política de privacidade com a assessoria jurídica
- [ ] Nomear o encarregado (DPO) e publicar o canal de atendimento
- [ ] Gerar `LGPD_CHAVE_CAMPOS` e `LGPD_HASH_SALT` e guardar a chave fora do servidor
- [ ] Configurar o Resend (`RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`) e verificar o domínio no DNS
- [ ] Confirmar `EMAIL_FEDERACAO=lpomaranhao@gmail.com` e testar o recebimento dos avisos
- [ ] Testar ativação de conta, recuperação de senha, confirmação de inscrição e envio de
      comprovante (com anexo) em produção
- [ ] Preencher `R2_*` + `HEALTHCHECK_URL` no `.env` do servidor e rodar `bash deploy/backup/test-restore.sh`

## Backup

O serviço `backup` (só no overlay de produção) roda 03:00 todo dia e gera quatro
artefatos por execução em `deploy/backup/backups/`:

| Arquivo | Origem |
|---|---|
| `felpma-<data-hora>.dump` | `pg_dump -Fc` do banco |
| `felpma-media-<data-hora>.tar.gz` | volume `uploads-media` (imagens do painel) |
| `felpma-documentos-<data-hora>.tar.gz` | volume `uploads-documentos` (PDFs) |
| `felpma-arquivos-inscricao-<data-hora>.tar.gz` | volume `uploads-inscricoes` (arquivos privados das inscrições) |

Os uploads precisam do tar.gz: o banco guarda só o caminho do arquivo, então um
restore que trouxer apenas o dump devolve páginas com imagem quebrada.

Retenção: 14 dias no disco da VPS, 30 dias no Cloudflare R2 (se as envs `R2_*`
estiverem no `.env` — sem elas o upload é pulado e o backup fica mono-disco).
`HEALTHCHECK_URL` (healthchecks.io) é o alarme: silêncio no check = backup não
rodou.

```bash
# dispara um backup agora, sem esperar o cron
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec backup sh -c '. /etc/backup/env.sh && /backup.sh'

# agenda e últimos artefatos
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --tail=40 backup
ls -lh deploy/backup/backups/

# valida que o backup mais remoto restaura (Postgres efêmero, não toca em prod)
bash deploy/backup/test-restore.sh
```

O `test-restore.sh` exige as envs `R2_*` no `.env` e a porta 55434 livre.

## Observabilidade (Ndovu)

A observabilidade tem **duas metades**, e elas usam chaves diferentes:

| Metade | O que cobre | Env | Onde ver |
|---|---|---|---|
| Navegador | eventos, erros, web vitals, funis, replay | `NEXT_PUBLIC_NDOVU_*` | dashboard, sessões, issues |
| Servidor | `console.error/warn/info`, exceções, erro de requisição | `NDOVU_OTLP_API_KEY` + `OTEL_*` | aba **Logs** |

**Navegador.** `NEXT_PUBLIC_*` é congelado no bundle durante o build. Preencher a
chave no `.env` da VPS e dar `restart` **não muda nada** — a cadeia é
`.env` → `build.args` do `docker-compose.prod.yml` → `ARG`/`ENV` do `Dockerfile` →
`process.env` em [`client.ts`](src/lib/ndovu/client.ts). Sem a chave o SDK fica
no-op e, em dev, imprime `[ndovu] desativado`.

**Servidor.** O processo Node exporta OTLP/HTTP para
`https://otlp.ndovu.solutions/v1/logs`
([`otlp.ts`](src/lib/observabilidade/otlp.ts), ligado em
[`instrumentation.ts`](src/instrumentation.ts)). É runtime: muda com restart, sem
rebuild. Antes de sair, o corpo passa por sanitização (e-mail, CPF, chave) e o
caminho da requisição é reduzido ao padrão da rota — o protocolo de uma inscrição
nunca vai para lá.

> **App de servidor.** O Ndovu recusa OTLP de app cadastrado como frontend:
> `403 "o app ... não aceita OTLP — marque-o como app de servidor"`. Isso não é
> chave errada nem env faltando. Cadastre um app de servidor (ex.: `felpma-servidor`)
> e use a chave dele em `NDOVU_OTLP_API_KEY` — a chave pública do navegador não serve.

### Lista de verificação

```bash
pnpm verificar:ndovu          # confere env + faz probe real; não envia dado nenhum
pnpm verificar:ndovu --teste  # manda UM log de prova e confirma a chegada
```

O comando sai com código 1 quando algo está faltando e imprime a correção de
cada item. Checklist manual equivalente:

- [ ] `NEXT_PUBLIC_NDOVU_ENDPOINT` é **HTTPS** e alcançável do navegador do visitante
      (localhost/IP interno = bloqueio silencioso por mixed content)
- [ ] `NEXT_PUBLIC_NDOVU_API_KEY` existe (começa com `ndk_`) e a imagem foi **rebuildada**
- [ ] `NEXT_PUBLIC_NDOVU_APP` é exatamente o *Nome* do app no Ndovu (`felpma`)
- [ ] existe um **app de servidor** no Ndovu e a chave dele está em `NDOVU_OTLP_API_KEY`
- [ ] `POST https://otlp.ndovu.solutions/v1/logs` responde 2xx com essa chave
- [ ] depois do deploy, a aba **Logs** mostra a linha de boot
      `observabilidade do servidor ativa (felpma-site …)`
- [ ] `docker compose ... logs site` continua mostrando os mesmos logs (a
      interceptação do `console` preserva a saída original)

Se a aba Logs ficar vazia, a ordem de investigação é: chave presente no container
(`docker compose exec site printenv | grep -i otel`) → resposta do
`pnpm verificar:ndovu --teste` → `stderr` do container, onde o exportador avisa
falha de envio com rate-limit de 5 minutos.

## Fora deste projeto (por enquanto)

- **Área do filiado — Nível 2 e 3** (perfil esportivo, documentos pessoais, anuidade,
  pagamento, carteirinha). O Nível 1 (login, inscrições, consentimentos, privacidade) está
  em `/area`.
- **Área da diretoria** (gestão interna)
- **Ranking estadual** (pode ser calculado a partir dos resultados já cadastrados)

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm dev` | Servidor de desenvolvimento |
| `pnpm build` / `pnpm start` | Build e servidor de produção |
| `pnpm seed` | Recria o conteúdo de exemplo |
| `pnpm migrate:create <nome>` | Gera migration a partir das mudanças nas coleções |
| `pnpm migrate` | Aplica migrations pendentes manualmente |
| `pnpm generate:types` | Atualiza `src/payload-types.ts` |
| `pnpm testar:importacao <arquivo>` | Lê uma súmula (PDF/XLSX/CSV) e mostra as linhas e avisos, sem gravar |
| `pnpm verificar:filiacao` | Verifica o módulo de filiação pela API local (apaga os dados de teste) |
| `pnpm e2e:filiacao` | Fluxo de filiação no navegador (precisa do site rodando) |
| `pnpm verificar:permissoes` | Matriz de permissões admin x editor x secretaria (apaga os dados de teste) |
| `pnpm e2e:secretaria` | Painel com usuário secretaria no navegador (precisa do site rodando) |
| `pnpm e2e:carteirinha` | Carteirinha virtual, PDF, QR e verificação (precisa do site rodando) |
| `pnpm lint` / `pnpm typecheck` | Verificações de código |
