# AV-ICL-01 — Banco das Nuvens (IBM Cloud)

**TI7A – Infraestrutura Cloud · ESPM**

Jornada completa de **abertura de conta** em um banco fictício, o *Banco das Nuvens*, com um
**chatbot (watsonx Orchestrate, o antigo watsonx Assistant)** e os serviços da IBM Cloud: **Cloudant, IBM MQ, Db2 e Cloud Object Storage (COS)**.

---

## 1. Arquitetura

```
 ┌────────────┐      ┌──────────────────────┐      ┌───────────┐
 │ Site Banco │◄────►│ Chatbot              │◄────►│ Cloudant  │  tipos de conta
 │ (template) │      │ (watsonx Orchestrate)│      └───────────┘  (lidos pela ferramenta do chatbot)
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

1. O cliente abre o site (`npm start` → http://localhost:3000) e clica em **Abra sua conta**. O chat abre; cada mensagem passa pelo app local (`POST /api/chat`) e vai para o agente do watsonx Orchestrate.
2. O chatbot pergunta **nome completo, CPF, telefone e endereço**.
3. O chatbot chama a **ferramenta `listar_tipos_conta`** (conexão com o Cloudant) e mostra os **tipos de conta** (id, descrição, valor mensal) que estão gravados no Cloudant. O cliente digita o **id do tipo de conta**.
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
| Chatbot que pergunta nome, CPF, telefone, endereço e id do tipo de conta | Agente do watsonx Orchestrate criado por [`lib/chatbot.js`](lib/chatbot.js) com as instruções de [`watsonx/instrucoes-agente.md`](watsonx/instrucoes-agente.md) |
| Tipos de conta (id, descrição, valor mensal) no Cloudant, lidos dinamicamente | [`lib/cloudant.js`](lib/cloudant.js) (cadastro + view) e ferramenta `listar_tipos_conta` do chatbot ([`lib/chatbot.js`](lib/chatbot.js)), que lê a view `_design/banco/_view/tipos` |
| App Node.js local (ligado ao chatbot) | [`server.js`](server.js) (`/api/chat` e `/api/abertura`) |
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
├── lib/                   chatbot.js · orchestrate.js · cloudant.js · cos.js · db2.js · mq.js · config.js
├── public/                site (template) + chat.js + painel.html
├── scripts/               setup.js · verificar.js · credenciais.js · teste-jornada.js · gerar-documento.js
├── watsonx/               instruções do agente (chatbot)
├── exemplos/              documento-ficticio.png (imagem de teste)
├── credenciais/           (ignorada pelo git) JSONs de credenciais colados do console
└── .env.example           modelo do arquivo .env (o .env real NÃO vai para o GitHub)
```

> **Como cada serviço é acessado:** Cloudant e COS pelos SDKs da IBM; MQ pela *messaging REST API*
> (não precisa instalar o cliente MQ); Db2 pelo driver `ibm_db` (baixado sozinho no `npm install`);
> watsonx Orchestrate pela API REST da instância.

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
> **Windows com "UTF-8 (beta)" ligado:** o driver do Db2 falhava com `CLI0600E` / *Failed to alloc
> env handle*. O projeto já resolve isso sozinho fixando `DB2CODEPAGE=1208` em [`lib/db2.js`](lib/db2.js).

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
   Deve aparecer **OK** em Cloudant, Db2 e COS. (O passo do chatbot só funciona depois da seção 5.7.)
3. Confira todas as conexões:
   ```powershell
   npm run verificar
   ```

### 5.7 watsonx Orchestrate (chatbot)

> A IBM renomeou o **watsonx Assistant** para **watsonx Orchestrate**. O plano **Lite** (gratuito) não
> existe em Dallas: use **Frankfurt (eu-de)**. O chatbot inteiro (conexão com o Cloudant, ferramenta e
> agente) é criado **pelo script**, sem montar nada na tela.

1. **Crie o serviço** pela CLI (ou pelo site: Catálogo → **watsonx Orchestrate** → Frankfurt → Lite → Criar):
   ```powershell
   & "$env:USERPROFILE\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe" resource service-instance-create assistant-banco-nuvens watsonx-orchestrate lite eu-de
   ```
2. **Descubra o GUID** da instância (linha `GUID:` da saída):
   ```powershell
   & "$env:USERPROFILE\ibmcloud-cli\IBM_Cloud_CLI\ibmcloud.exe" resource service-instance assistant-banco-nuvens
   ```
3. Preencha no `.env` (a chave de API é a mesma da seção 5.5):
   ```
   WXO_URL=https://api.eu-de.watson-orchestrate.cloud.ibm.com/instances/<GUID>
   WXO_APIKEY=<campo "apikey" de credenciais\ibmcloud-apikey.json>
   ```
4. **Crie o chatbot**:
   ```powershell
   npm run setup chatbot
   ```
   Deve aparecer `OK - agente ... pronto. Resposta de teste: "Olá! ..."`. O script cria:
   - a conexão `cloudant_banco` (usuário e senha do Cloudant, *basic auth*);
   - a ferramenta `listar_tipos_conta`, que faz `GET /tipos_conta/_design/banco/_view/tipos` no Cloudant;
   - o agente **Banco das Nuvens**, com as instruções de [`watsonx/instrucoes-agente.md`](watsonx/instrucoes-agente.md).

   Para mudar o comportamento do chatbot, edite esse arquivo e rode o comando de novo.
5. (Opcional) Para ver o agente na tela da IBM: https://eu-de.watson-orchestrate.cloud.ibm.com → menu ☰ →
   **Build** → agente **Banco das Nuvens**.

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

**Navegador** — abra http://localhost:3000, clique em **Abra sua conta** e converse com o chatbot
(nome, CPF, telefone, endereço, tipo de conta e confirmação com "sim"). No final, escolha a imagem `exemplos\documento-ficticio.png` (ou uma foto qualquer) e clique em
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

---

## 7. Arquivo `.env`

Todas as credenciais ficam **somente** no `.env` e na pasta `credenciais/`, que estão no `.gitignore`
e **não vão para o GitHub**. O modelo com todos os campos está em [`.env.example`](.env.example).

| Variável | De onde vem |
|---|---|
| `CLOUDANT_URL`, `CLOUDANT_APIKEY`, `CLOUDANT_USERNAME`, `CLOUDANT_PASSWORD` | `credenciais/cloudant.json` (via `npm run credenciais`) |
| `DB2_HOSTNAME`, `DB2_PORT`, `DB2_DATABASE`, `DB2_USERNAME`, `DB2_PASSWORD`, `DB2_CRN` | `credenciais/db2.json` (via `npm run credenciais`) |
| `COS_APIKEY`, `COS_INSTANCE_ID` | `credenciais/cos.json` (via `npm run credenciais`) |
| `COS_BUCKET`, `COS_ENDPOINT` | seção 5.4 |
| `MQ_REST_URL`, `MQ_QMGR`, `MQ_QUEUE`, `MQ_APP_USER`, `MQ_APP_APIKEY` | seção 5.5 |
| `WXO_URL`, `WXO_APIKEY` | seção 5.7 |

## 8. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `A variável X não está preenchida no arquivo .env` | Preencha a variável indicada (seção 7). |
| `npm` não roda no PowerShell ("execução de scripts foi desabilitada") | Use `npm.cmd` no lugar de `npm` (ex.: `npm.cmd start`). |
| MQ: `HTTP 401` (`MQWB0105E`) | Use o usuário administrador da aba *Credenciais do usuário* (ex.: `henrique`) + chave de API da conta (seção 5.5). |
| MQ: `HTTP 404` ao enviar | `MQ_QMGR` ou `MQ_QUEUE` com nome errado, ou queue manager ainda não está *Running*. |
| Db2: `falha no login` | Confira `DB2_USERNAME`, `DB2_PASSWORD` e `DB2_CRN`; rode `npm run credenciais` de novo. |
| COS: `The specified bucket does not exist` | `COS_BUCKET` errado ou `COS_ENDPOINT` de outra região. |
| Chat responde `agente não encontrado` | Rode `npm run setup chatbot` (seção 5.7). |
| Chat responde `O assistente não respondeu` | Confira `WXO_URL` e `WXO_APIKEY` no `.env` e reinicie o `npm start`. |
| O chat não mostra os tipos de conta | Cloudant criado só com "IAM": recrie a credencial com *IAM and legacy credentials*, rode `npm run credenciais` e `npm run setup chatbot`. |
| O cartão de envio do documento não aparece | Confirme o resumo com "sim": o agente só manda os dados depois da confirmação. |
| Db2: `CLI0600E` / `Failed to alloc env handle` | Já tratado em `lib/db2.js` (`DB2CODEPAGE=1208`). Se voltar, rode `npm install` de novo. |
| Serviço sumiu da conta | Planos Lite são apagados após 30 dias sem uso: crie de novo e rode `npm run credenciais` e `npm run setup`. |
