// Chatbot do Banco das Nuvens no watsonx Orchestrate (o antigo watsonx Assistant).
//
// configurar(): cria (ou atualiza) tudo que o chatbot precisa, sem clicar em nada:
//   1. uma conexão "cloudant_banco" com usuário/senha do Cloudant;
//   2. a ferramenta "listar_tipos_conta", que lê a view _design/banco/_view/tipos do Cloudant;
//   3. o agente "banco_das_nuvens", com as instruções de watsonx/instrucoes-agente.md.
// conversar(): manda a mensagem do cliente ao agente e devolve a resposta. Quando o agente
// termina a coleta, a resposta traz a linha "DADOS_CLIENTE {...}" e devolvemos os dados.
const fs = require("fs");
const path = require("path");
const { obrigatoria } = require("./config");
const wxo = require("./orchestrate");

const APP_ID = "cloudant_banco";
const NOME_FERRAMENTA = "listar_tipos_conta";
const NOME_AGENTE = "banco_das_nuvens";
const LLM = "groq/openai/gpt-oss-120b";

async function tentar(fn) {
    try {
        return await fn();
    } catch (e) {
        if ([400, 409, 422].includes(e.status)) return null; // já existe
        throw e;
    }
}

async function configurarConexao() {
    const servidor = "https://" + new URL(obrigatoria("CLOUDANT_URL")).host;
    const credenciais = { username: obrigatoria("CLOUDANT_USERNAME"), password: obrigatoria("CLOUDANT_PASSWORD") };
    await tentar(() => wxo.api("POST", "/connections/applications", { app_id: APP_ID }));
    for (const env of ["draft", "live"]) {
        const config = { app_id: APP_ID, environment: env, preference: "team", security_scheme: "basic_auth", sso: false, server_url: servidor };
        const criou = await tentar(() => wxo.api("POST", `/connections/applications/${APP_ID}/configurations`, config));
        if (!criou) await wxo.api("PATCH", `/connections/applications/${APP_ID}/configurations/${env}`, config).catch(() => {});
        const corpo = { runtime_credentials: credenciais };
        const salvou = await tentar(() => wxo.api("POST", `/connections/applications/${APP_ID}/configs/${env}/runtime_credentials`, corpo));
        if (!salvou) await wxo.api("PATCH", `/connections/applications/${APP_ID}/configs/${env}/runtime_credentials`, corpo);
    }
    const app = await wxo.api("GET", `/connections/applications?app_id=${APP_ID}`);
    return { connectionId: app.connection_id, servidor };
}

async function configurarFerramenta({ connectionId, servidor }) {
    const db = require("./config").opcional("CLOUDANT_DB", "tipos_conta");
    const ferramenta = {
        name: NOME_FERRAMENTA,
        display_name: "Listar tipos de conta",
        description:
            "Lista os tipos de conta do Banco das Nuvens (id, descricao, valorMensal e rotulo) gravados no Cloudant. Use sempre que precisar mostrar ou validar os tipos de conta.",
        permission: "read_only",
        input_schema: { type: "object", properties: {}, required: [] },
        output_schema: {
            type: "object",
            description: "Tipos de conta",
            properties: {
                rows: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            value: {
                                type: "object",
                                properties: {
                                    id: { type: "string" },
                                    descricao: { type: "string" },
                                    valorMensal: { type: "number" },
                                    rotulo: { type: "string" },
                                },
                            },
                        },
                    },
                },
            },
            required: [],
        },
        binding: {
            openapi: {
                http_method: "GET",
                http_path: `/${db}/_design/banco/_view/tipos`,
                security: [{ type: "http", scheme: "basic" }],
                servers: [servidor],
                connection_id: connectionId,
            },
        },
    };
    const existentes = await wxo.api("GET", "/tools");
    const atual = (existentes || []).find((t) => t.name === NOME_FERRAMENTA);
    if (atual) {
        await wxo.api("PUT", `/tools/${atual.id}`, ferramenta);
        return atual.id;
    }
    return (await wxo.api("POST", "/tools", ferramenta)).id;
}

async function configurarAgente(ferramentaId) {
    const agente = {
        name: NOME_AGENTE,
        display_name: "Banco das Nuvens",
        description: "Assistente de abertura de conta do Banco das Nuvens (coleta nome, CPF, telefone, endereço e tipo de conta do Cloudant).",
        instructions: fs.readFileSync(path.join(__dirname, "..", "watsonx", "instrucoes-agente.md"), "utf8"),
        llm: LLM,
        style: "default",
        tools: [ferramentaId],
        collaborators: [],
        knowledge_base: [],
    };
    const atual = await buscarAgente();
    if (atual) {
        await wxo.api("PATCH", `/agents/${atual.id}`, agente);
        return atual.id;
    }
    return (await wxo.api("POST", "/agents", agente)).id;
}

async function buscarAgente() {
    const agentes = await wxo.api("GET", "/agents");
    return (agentes || []).find((a) => a.name === NOME_AGENTE) || null;
}

/** Cria/atualiza conexão, ferramenta e agente. Devolve o id do agente. */
async function configurar() {
    const conexao = await configurarConexao();
    const ferramentaId = await configurarFerramenta(conexao);
    return configurarAgente(ferramentaId);
}

let agenteId = null;

/**
 * Envia uma mensagem do cliente. Devolve { threadId, texto, dados }.
 * "dados" só vem preenchido quando o agente concluiu a coleta (linha DADOS_CLIENTE).
 */
async function conversar(mensagem, threadId) {
    if (!agenteId) {
        const a = await buscarAgente();
        if (!a) throw new Error("agente não encontrado: rode  npm run setup chatbot");
        agenteId = a.id;
    }
    const r = await wxo.conversar(agenteId, mensagem, threadId);
    let texto = r.texto || "";
    let dados = null;
    const m = texto.match(/DADOS_CLIENTE\s*(\{[\s\S]*?\})/);
    if (m) {
        try {
            dados = JSON.parse(m[1]);
        } catch {
            dados = null;
        }
        texto = texto.replace(m[0], "").trim();
    }
    return { threadId: r.threadId, texto, dados };
}

module.exports = { configurar, conversar, buscarAgente };
