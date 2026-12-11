# AV-ICL-01 — Banco das Nuvens (IBM Cloud)

**TI7A – Infraestrutura Cloud · ESPM**

Jornada completa de **abertura de conta** em um banco fictício, o *Banco das Nuvens*, com um
**chatbot (watsonx Assistant)** e os serviços da IBM Cloud: **Cloudant, IBM MQ, Db2 e Cloud Object Storage (COS)**.

---

## 1. Arquitetura

```
 ┌────────────┐      ┌──────────────────────┐      ┌───────────┐
 │ Site Banco │◄────►│ Chatbot              │◄────►│ Cloudant  │  tipos de conta
 │ (template) │      │ (watsonx Assistant)  │      └───────────┘  (lidos pela extensão do chatbot)
 └────────────┘      └──────────┬───────────┘
                                │ fim da conversa: dados + foto do documento
                                ▼
                     ┌──────────────────────┐      ┌───────────┐
                     │ App Node.js (local)  │─────►│ COS       │  imagem do documento
                     │ server.js            │      └───────────┘
                     │                      │      ┌───────────┐
                     │                      │─────►│ IBM MQ    │  dados do cliente (fila)
                     └──────────────────────┘      └─────┬─────┘
                     ┌──────────────────────┐            │
                     │ consumidor.js        │◄───────────┘
                     │ (processo Node.js)   │      ┌───────────┐
                     │                      │─────►│ Db2       │  tabela CLIENTES
                     └──────────────────────┘      └───────────┘
                     ┌──────────────────────┐
                     │ relatorio.js /       │──► lê o Db2 e lista os arquivos do COS
                     │ painel.html          │    (programa da avaliação)
                     └──────────────────────┘
```

**Como a jornada acontece**

1. O cliente abre o site (`npm start` → http://localhost:3000) e clica em **Abra sua conta**. O chat do watsonx Assistant abre.
2. O chatbot pergunta **nome completo, CPF, telefone e endereço**.
3. O chatbot chama a **extensão do Cloudant** e mostra os **tipos de conta** (id, descrição, valor mensal) que estão gravados no Cloudant. O cliente digita o **id do tipo de conta**.
4. No último passo, o chatbot mostra dentro do chat um campo para enviar a **foto do documento de identidade**.
5. O site envia dados + imagem para o **app Node.js local** (`POST /api/abertura`), que:
   - grava a imagem no **COS** (`documentos/<cpf>_<protocolo>.png`);
   - coloca os dados do cliente na **fila MQ** (`DEV.QUEUE.1`).
6. O **consumidor** (`npm run consumidor`, outro terminal) retira a mensagem da fila e grava o cliente no **Db2**.
7. O **relatório** (`npm run relatorio`) ou o **painel** (http://localhost:3000/painel.html) exibem os clientes do Db2 e os arquivos do COS.

## 2. Onde está cada requisito

| Requisito do enunciado | Onde está |
|---|---|
| Frontend a partir do modelo `banco-nuvens` | [`public/index.html`](public/index.html), [`public/style.css`](public/style.css) (template original) + [`public/chat.js`](public/chat.js), [`public/chat.css`](public/chat.css) |
| Chatbot que pergunta nome, CPF, telefone, endereço e id do tipo de conta | watsonx Assistant (seção 5.6) + resposta final [`watsonx/resposta-final.json`](watsonx/resposta-final.json) |
| Tipos de conta (id, descrição, valor mensal) no Cloudant, lidos dinamicamente | [`lib/cloudant.js`](lib/cloudant.js) (cadastro + view) e extensão [`watsonx/cloudant-openapi.template.json`](watsonx/cloudant-openapi.template.json) |
| App Node.js local | [`server.js`](server.js) |
| Dados do cliente enviados para a fila MQ | [`lib/mq.js`](lib/mq.js) (`enviarMensagem`), chamado em `server.js` |
| Imagem do documento enviada ao COS | [`lib/cos.js`](lib/cos.js) (`enviarArquivo`), chamado em `server.js` |
| Processo Node.js que consome a fila e grava no Db2 | [`consumidor.js`](consumidor.js) + [`lib/db2.js`](lib/db2.js) |
| Programa que exibe os clientes e lista os arquivos do COS | [`relatorio.js`](relatorio.js) (terminal) e [`public/painel.html`](public/painel.html) (navegador) |

## 3. Estrutura do projeto

```
banco-nuvens/
├── server.js              site + API local (COS e MQ)
├── consumidor.js          fila MQ → Db2
├── relatorio.js           programa da avaliação (Db2 + COS)
├── lib/                   cloudant.js · cos.js · db2.js · mq.js · config.js
├── public/                site (template) + chat.js + painel.html
├── scripts/               setup.js · verificar.js · credenciais.js · teste-jornada.js · gerar-documento.js
├── watsonx/               OpenAPI da extensão do Cloudant + JSON da resposta final do chatbot
├── exemplos/              documento-ficticio.png (imagem de teste)
├── credenciais/           (ignorada pelo git) JSONs de credenciais colados do console
└── .env.example           modelo do arquivo .env (o .env real NÃO vai para o GitHub)
```

> **Por que REST e não drivers nativos?** O MQ é acessado pela *messaging REST API* e o Db2 pela
> *API REST do Db2* (`/dbapi/v4`). Assim não é preciso instalar o cliente MQ nem o driver Db2
> (`ibm_db`) no Windows — tudo funciona só com `npm install`.

---

## 4. Antes de começar (uma vez só)

1. Instale o **Node.js 20 ou mais novo** (https://nodejs.org). Confira no **PowerShell**:
   ```powershell
   node --version
   ```
2. Abra o **PowerShell** na pasta do projeto e instale as dependências:
   ```powershell
   cd C:\Users\Henrique\Desktop\Estudos\Faculdade\banco-nuvens
   ```
   ```powershell
   npm install
   ```
3. Crie o arquivo `.env` a partir do modelo:
   ```powershell
   Copy-Item .env.example .env
   ```

---

## 5. Criando os serviços na IBM Cloud (passo a passo)

> Todos os serviços abaixo têm **plano Lite (gratuito)**. Os planos Lite não geram cobrança, mas
> são **apagados após 30 dias sem uso** — por isso crie tudo perto da data da apresentação.
> Use **a mesma região para tudo: Dallas (us-south)**. Se algum serviço não oferecer Lite em
> Dallas, escolha a região que aparecer com Lite e anote qual foi.

### 5.1 Conta IBM Cloud (com código acadêmico, sem cartão)

Segue o roteiro do material da disciplina ([01-ibm-cloud.md](https://github.com/esensato/icl-2026-02/blob/main/01-ibm-cloud.md)):

1. **Cadastro no IBM SkillsBuild Technology Access (Academic Initiative):** acesse https://ibm.com/academic,
   clique em **IBM SkillsBuild Technology Access**, informe o **e-mail da ESPM**, escolha **Student**,
   preencha os dados, aceite o acordo e clique em **Register**.
2. **Pedir o código (Feature Code):** em https://ibm.com/academic, faça login com o e-mail da ESPM →
   **Access software downloads** → tópico **IBM Cloud** → **IBM Cloud Feature Code** → **Request Feature Code**.
   O código de 32 caracteres aparece na tela e chega por e-mail.
3. **Criar/ativar a conta:** em https://cloud.ibm.com → **Create an account** → e-mail, senha, código de
   verificação, nome e país. Na tela **Verificar identidade / Concluir a configuração de sua conta**, clique em
   **Registrar-se com um código** (*Register with a code*), cole o Feature Code e clique em **Create account**.
   **Não informe cartão de crédito**: com cartão a conta vira Pay-As-You-Go (paga) e isso não pode ser desfeito.

> Em todos os serviços abaixo o caminho começa igual: menu **Catalog** (topo da página) → busque o
> nome do serviço → clique no card → escolha **Location = Dallas (us-south)** → **Plan = Lite** →
> dê um nome → marque a caixa dos termos → **Create**.

### 5.2 Cloudant (tipos de conta)

1. **Catalog** → busque **Cloudant** → clique em **Cloudant**.
2. *Location*: **Dallas (us-south)** · *Plan*: **Lite** · *Instance name*: `cloudant-banco-nuvens`.
3. **Authentication method**: escolha **IAM and legacy credentials** (importante: a extensão do chatbot usa usuário e senha).
4. Marque os termos e clique em **Create**. Espere o status ficar **Active** (1–2 minutos).
5. No menu à esquerda do serviço, clique em **Service credentials** → **New credential** → nome `banco` → *Role* **Manager** → **Add**.
6. Clique na setinha da credencial para abrir, depois no **ícone de copiar** (dois quadradinhos).
7. No VS Code (ou Bloco de Notas), crie o arquivo `credenciais\cloudant.json` dentro do projeto e **cole** o conteúdo. Salve.

### 5.3 Db2 (clientes)

1. **Catalog** → busque **Db2** → clique em **Db2** (o serviço chamado *Db2* / *Db2 SaaS*, não "Db2 Warehouse").
2. *Location*: **Dallas (us-south)** · *Plan*: **Lite** · nome `db2-banco-nuvens` → **Create**. A criação pode levar alguns minutos.
3. Menu **Service credentials** → **New credential** → nome `banco` → **Add**.
4. Abra a credencial, copie e cole em `credenciais\db2.json`. Salve.
5. **Host da API REST do Db2** (o projeto usa a API REST, não o driver): na página do serviço clique em
   **Go to UI / Abrir console** → menu **Administration** (ícone de chave inglesa) → **Connections** →
   copie o **REST API host name** e coloque no `.env`:
   ```
   DB2_REST_URL=https://<REST API host name>/dbapi/v4
   ```

### 5.4 Cloud Object Storage (imagens dos documentos)

> Em contas acadêmicas o site só oferece os planos pagos do COS (Standard/One-Rate) e recusa com
> *"This plan requires a paid account"*. O plano **Lite** existe, mas só é criado pela **IBM Cloud CLI**,
> como no material da aula.

1. **Instale a IBM Cloud CLI**: baixe o zip do material da aula
   ([Windows](https://download.clis.cloud.ibm.com/ibm-cloud-cli-dn/2.47.0/binaries/IBM_Cloud_CLI_2.47.0_windows_amd64.zip))
   e extraia em `C:\Users\<você>\ibmcloud-cli`. O programa fica em `...\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe`.
2. **Login** (PowerShell; abre o navegador e pede um código de uso único):
   ```powershell
   & "$env:USERPROFILE\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe" login --sso -r us-south -g Default
   ```
3. **Crie o COS Lite** (quando perguntar a implementação, digite `2` = `lite-global-deployment-iam`):
   ```powershell
   & "$env:USERPROFILE\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe" resource service-instance-create cos-banco-nuvens cloud-object-storage lite global
   ```
4. **Crie a credencial** (função *Writer*) e copie o bloco `"credentials"` da saída para `credenciais\cos.json`:
   ```powershell
   & "$env:USERPROFILE\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe" resource service-key-create banco Writer --instance-name cos-banco-nuvens --output json
   ```
   (Também dá para criar a credencial pelo site: serviço COS → **Service credentials** → **New credential** → *Writer*.)
5. Escolha um nome único para o bucket e preencha no `.env`:
   ```
   COS_BUCKET=banco-nuvens-docs-<suas-iniciais>-2026
   COS_ENDPOINT=s3.us-south.cloud-object-storage.appdomain.cloud
   ```
6. Rode `npm run credenciais` e depois `npm run setup cos`: se o bucket ainda não existir, o setup **cria o
   bucket** (us-south, classe Standard) e testa o acesso.

### 5.5 IBM MQ (fila)

1. **Catálogo** → busque **MQ** → clique em **MQ**. *Plano*: **Lite** (só existe na região **Frankfurt / eu-de**) → nome `mq-banco-nuvens` → **Criar**.
2. Dentro do serviço, aba **Gerenciadores de filas** → **Criar +** → *Nome de exibição* `QMBANCO` · *Tamanho* **Lite** → **Criar**.
   Espere o status ficar **Running** (5–15 minutos).
3. Clique em `QMBANCO` → botão do **MQ Console**. A URL do console tem o formato
   `https://web-qmbanco-xxxx.qm.eu-de.mq.appdomain.cloud/ibmmq/console/...`. A URL REST é a mesma, trocando
   `/ibmmq/console/...` por `/ibmmq/rest/v1` (formato do material da aula).
4. **Usuário para a API REST**: aba **Credenciais do usuário**. A IBM já cria um usuário administrador com o seu
   nome (ex.: `henrique`) — é **ele** que a API REST aceita. (Usuários criados depois e as *Credenciais do
   aplicativo* foram recusados pela API REST com `MQWB0105E`.)
5. **Senha = chave de API da conta IBM Cloud**: https://cloud.ibm.com/iam/apikeys → **Criar** → nome
   `banco-nuvens-mq` → **Fazer download** → salve como `credenciais\ibmcloud-apikey.json`.
   ⚠️ Essa chave dá acesso à conta inteira: nunca publique. Apague-a depois da entrega.
6. Preencha no `.env`:
   ```
   MQ_REST_URL=https://web-qmbanco-xxxx.qm.eu-de.mq.appdomain.cloud/ibmmq/rest/v1
   MQ_QMGR=QMBANCO
   MQ_QUEUE=DEV.QUEUE.1
   MQ_APP_USER=<usuário da aba Credenciais do usuário, ex.: henrique>
   MQ_APP_APIKEY=<campo "apikey" de credenciais\ibmcloud-apikey.json>
   ```
   A fila `DEV.QUEUE.1` já vem criada em todo queue manager.

> **Atenção à cota do MQ Lite:** o plano gratuito tem limite mensal de mensagens (a IBM indica
> cerca de 1.000/mês). Para o trabalho isso é mais que suficiente.

### 5.6 Gerar o `.env` e preparar os serviços

1. No **PowerShell**, dentro da pasta do projeto:
   ```powershell
   npm run credenciais
   ```
   Isso lê `credenciais\cloudant.json`, `db2.json` e `cos.json` e preenche o `.env` sozinho.
2. Crie a base de tipos de conta no Cloudant, a tabela no Db2 e teste o bucket:
   ```powershell
   npm run setup
   ```
   Deve aparecer **OK** em Cloudant, Db2 e COS. O setup também gera o arquivo
   `watsonx\cloudant-openapi.json` (já com o endereço do **seu** Cloudant), usado no próximo passo.
3. Confira todas as conexões:
   ```powershell
   npm run verificar
   ```

### 5.7 watsonx Assistant (chatbot)

**a) Criar o serviço e o assistente**

1. **Catalog** → busque **watsonx Assistant** → *Location* **Dallas** · *Plan* **Lite** → **Create**.
2. Clique em **Launch watsonx Assistant**.
3. Crie um assistente: *Assistant name* `Banco das Nuvens`, idioma **Portuguese (Brazilian)** → siga as telas de personalização (pode pular) → **Create**.

**b) Criar as variáveis de sessão**

1. Menu esquerdo **Actions** → aba **Variables** → **Created by you** → **New variable**.
2. Crie 5 variáveis do tipo **Free text** com estes nomes exatos: `nome`, `cpf`, `telefone`, `endereco`, `tipo_conta_id`.

**c) Criar a extensão do Cloudant (leitura dinâmica dos tipos de conta)**

1. Menu esquerdo **Integrations** → role até **Extensions** → **Build custom extension** → **Next**.
2. *Extension name*: `Cloudant - tipos de conta` → **Next**.
3. Arraste o arquivo **`watsonx\cloudant-openapi.json`** (gerado pelo `npm run setup`) → **Next** → **Finish**.
4. No card da extensão, clique em **Add** → **Add** → **Next**.
5. *Authentication type*: **Basic auth**. *Username* e *Password*: os campos `username` e `password`
   do arquivo `credenciais\cloudant.json` (também copiados para `CLOUDANT_USERNAME` e `CLOUDANT_PASSWORD` no `.env`).
6. **Next** → **Finish**.

**d) Criar a ação "Abrir conta"**

1. Menu **Actions** → **New action** → **Start from scratch**.
2. Em *"What does your customer say to start this interaction?"* escreva `Quero abrir uma conta` → **Save**.
   Depois, em **Customer starts with**, adicione mais exemplos: `abrir conta`, `criar uma conta`, `quero ser cliente`, `abertura de conta`.
3. **Passo 1** — *Assistant says*: `Que ótimo! Vou te ajudar a abrir sua conta no Banco das Nuvens. Qual é o seu nome completo?`
   → *Define customer response* → **Free text**.
   → Em **And then**, deixe *Continue to next step*. Clique em **Set variable values** → **Set new value** → `nome` **To** → *Passo 1* (a resposta do cliente).
4. **Passo 2** (**New step**) — `Qual é o seu CPF?` → **Free text** → *Set variable values*: `cpf` = resposta do passo 2.
5. **Passo 3** — `Qual é o seu telefone com DDD?` → **Free text** → `telefone` = resposta do passo 3.
6. **Passo 4** — `Qual é o seu endereço completo?` → **Free text** → `endereco` = resposta do passo 4.
7. **Passo 5** — sem mensagem. Em **And then** escolha **Use an extension** → *Extension*: `Cloudant - tipos de conta`
   → *Operation*: **Listar tipos de conta** → **Apply**.
8. **Passo 6** — *Assistant says*: escreva `Temos estes tipos de conta:` e, logo depois, insira a lista:
   clique no ícone **$** (inserir variável) → **Expression** e cole:
   ```
   ${step_XXX_result_1.body.rows}.joinToArray("%e.value.rotulo%").join(" | ")
   ```
   Troque `step_XXX` pelo id do Passo 5: ao digitar `${` o editor mostra a lista de variáveis — escolha
   *Passo 5 → body → rows* que ele completa o nome certo, e então acrescente o resto da expressão.
   Em uma nova linha escreva `Digite o id do tipo de conta desejado.`
   → *Define customer response* → **Number** → *Set variable values*: `tipo_conta_id` = resposta do passo 6.
9. **Passo 7** — clique nos três pontinhos do editor de mensagem (**⋮**) → **JSON editor** (ícone `</>`) e
   substitua todo o conteúdo pelo de [`watsonx/resposta-final.json`](watsonx/resposta-final.json).
   Em **And then** escolha **End the action**.
10. Clique em **Save** e teste no **Preview** (canto inferior direito): escreva `quero abrir uma conta` e
    confira se a lista de tipos de conta vem do Cloudant. (No Preview o campo de envio do documento não
    aparece — ele só aparece no site, que é quem trata a resposta `user_defined`.)

**e) Publicar e ligar ao site**

1. Menu esquerdo **Environments** (ou **Publish**) → **Publish** → **Publish** (cria a versão 1) e
   associe-a ao ambiente **Live** (aba *Live* → *Edit* → selecione a versão → *Save*). Para o Lite, também
   pode usar o ambiente **Draft**.
2. Menu **Integrations** → card **Web chat** → **Open** → escolha o ambiente (Draft ou Live) → **Confirm**.
3. Aba **Embed**: você verá um trecho de código com três valores. Copie para o `.env`:
   ```
   WA_INTEGRATION_ID=<integrationID>
   WA_REGION=<region>          (ex.: us-south)
   WA_SERVICE_INSTANCE_ID=<serviceInstanceID>
   ```
4. Ainda no Web chat, aba **Security**: deixe a segurança **desligada** (padrão) para a demonstração local.

---

## 6. Rodando a jornada (apresentação em sala)

Abra **três janelas do PowerShell**, todas na pasta do projeto (`cd C:\Users\Henrique\Desktop\Estudos\Faculdade\banco-nuvens`).

**PowerShell 1 — site + app local**
```powershell
npm start
```

**PowerShell 2 — consumidor da fila (MQ → Db2)**
```powershell
npm run consumidor
```

**Navegador** — abra http://localhost:3000, clique em **Abra sua conta** e converse com o chatbot.
No final, escolha a imagem `exemplos\documento-ficticio.png` (ou uma foto qualquer) e clique em
**Enviar documento e abrir conta**. Vai aparecer o **protocolo**.

Observe:
- no PowerShell 1: `[COS] imagem enviada...` e `[MQ ] mensagem colocada na fila...`;
- no PowerShell 2: `[DB2] cliente gravado: ...`.

**PowerShell 3 — programa da avaliação (clientes do Db2 + arquivos do COS)**
```powershell
npm run relatorio
```
Ou, no navegador, o painel com miniaturas das imagens: http://localhost:3000/painel.html

### Teste rápido sem o chatbot

Com o servidor rodando (PowerShell 1), simula o final da conversa enviando um cliente fictício + imagem:
```powershell
npm run teste:jornada
```
Se o chatbot ainda não estiver configurado (`WA_INTEGRATION_ID` vazio), o botão **Abra sua conta**
do site abre um **formulário de teste** que faz o mesmo envio.

---

## 7. Arquivo `.env`

Todas as credenciais ficam **somente** no `.env` e na pasta `credenciais/`, que estão no `.gitignore`
e **não vão para o GitHub**. O modelo com todos os campos está em [`.env.example`](.env.example).

| Variável | De onde vem |
|---|---|
| `CLOUDANT_URL`, `CLOUDANT_APIKEY`, `CLOUDANT_USERNAME`, `CLOUDANT_PASSWORD` | `credenciais/cloudant.json` (via `npm run credenciais`) |
| `DB2_HOSTNAME`, `DB2_PORT`, `DB2_DATABASE`, `DB2_USERNAME`, `DB2_PASSWORD`, `DB2_CRN` | `credenciais/db2.json` (via `npm run credenciais`) |
| `DB2_REST_URL` | console do Db2 → Administration → Connections (seção 5.3, passo 5) |
| `COS_APIKEY`, `COS_INSTANCE_ID` | `credenciais/cos.json` (via `npm run credenciais`) |
| `COS_BUCKET`, `COS_ENDPOINT` | seção 5.4 |
| `MQ_REST_URL`, `MQ_QMGR`, `MQ_QUEUE`, `MQ_APP_USER`, `MQ_APP_APIKEY` | seção 5.5 |
| `WA_INTEGRATION_ID`, `WA_REGION`, `WA_SERVICE_INSTANCE_ID` | seção 5.7 e) |

## 8. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `A variável X não está preenchida no arquivo .env` | Preencha a variável indicada (seção 7). |
| `npm` não roda no PowerShell ("execução de scripts foi desabilitada") | Use `npm.cmd` no lugar de `npm` (ex.: `npm.cmd start`). |
| MQ: `HTTP 401` (`MQWB0105E`) | Use o usuário administrador da aba *Credenciais do usuário* (ex.: `henrique`) + chave de API da conta (seção 5.5). |
| MQ: `HTTP 404` ao enviar | `MQ_QMGR` ou `MQ_QUEUE` com nome errado, ou queue manager ainda não está *Running*. |
| Db2: `falha no login` | Confira `DB2_USERNAME`, `DB2_PASSWORD` e `DB2_CRN`; rode `npm run credenciais` de novo. |
| COS: `The specified bucket does not exist` | `COS_BUCKET` errado ou `COS_ENDPOINT` de outra região. |
| O chat não aparece no site | Confira os 3 valores `WA_*` no `.env` e reinicie o `npm start`. |
| O chat não mostra os tipos de conta | Extensão com usuário/senha errados, ou Cloudant criado só com "IAM" (recrie a credencial com *IAM and legacy credentials*). |
| O cartão de envio do documento não aparece | O passo 7 da ação precisa estar com o JSON de `watsonx/resposta-final.json`. Teste no site, não no Preview. |
| Serviço sumiu da conta | Planos Lite são apagados após 30 dias sem uso: crie de novo e rode `npm run credenciais` e `npm run setup`. |
