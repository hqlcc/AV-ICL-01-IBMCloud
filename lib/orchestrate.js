// watsonx Orchestrate (o antigo watsonx Assistant): chamadas à API REST da instância.
const { obrigatoria } = require("./config");

let tokenCache = { valor: null, expira: 0 };

/** Token IAM gerado a partir da chave de API da conta IBM Cloud (WXO_APIKEY). */
async function tokenIam() {
    if (tokenCache.valor && Date.now() < tokenCache.expira) return tokenCache.valor;
    const r = await fetch("https://iam.cloud.ibm.com/identity/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${encodeURIComponent(obrigatoria("WXO_APIKEY"))}`,
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`IAM: ${j.errorMessage || r.status}`);
    tokenCache = { valor: j.access_token, expira: Date.now() + (j.expires_in - 300) * 1000 };
    return j.access_token;
}

function base() {
    return obrigatoria("WXO_URL").replace(/\/+$/, "") + "/v1/orchestrate";
}

/** Chamada genérica: devolve o JSON (ou null). Lança erro com a mensagem da API. */
async function api(metodo, caminho, corpo) {
    const r = await fetch(base() + caminho, {
        method: metodo,
        headers: {
            Authorization: `Bearer ${await tokenIam()}`,
            Accept: "application/json",
            "Accept-Language": "en-US",
            ...(corpo ? { "Content-Type": "application/json" } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await r.text();
    let json = null;
    try {
        json = texto ? JSON.parse(texto) : null;
    } catch {
        json = texto;
    }
    if (!r.ok) {
        const msg = (json && (json.detail || json.message || JSON.stringify(json))) || texto;
        const erro = new Error(`Orchestrate ${metodo} ${caminho}: HTTP ${r.status} ${String(typeof msg === "string" ? msg : JSON.stringify(msg)).slice(0, 400)}`);
        erro.status = r.status;
        throw erro;
    }
    return json;
}

const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

/** Extrai o texto de uma mensagem do assistente (o formato pode variar). */
function textoDaMensagem(m) {
    const c = m && m.content;
    if (typeof c === "string") return c;
    if (Array.isArray(c)) {
        return c
            .map((p) => (typeof p === "string" ? p : p.text || p.response_type === "text" && p.text || ""))
            .filter(Boolean)
            .join("\n");
    }
    return "";
}

/**
 * Envia uma mensagem ao agente e espera a resposta.
 * Devolve { threadId, texto }.
 */
async function conversar(agentId, mensagem, threadId) {
    const corpo = { message: { role: "user", content: mensagem }, agent_id: agentId };
    if (threadId) corpo.thread_id = threadId;
    const run = await api("POST", "/runs", corpo);
    const runId = run.run_id || run.id;
    const thread = run.thread_id || threadId;

    for (let i = 0; i < 90; i++) {
        const status = await api("GET", `/runs/${runId}`);
        const estado = String(status.status || "").toLowerCase();
        if (estado === "failed" || estado === "cancelled") {
            throw new Error(`o agente não conseguiu responder (${status.last_error?.message || estado})`);
        }
        if (estado === "completed") break;
        await esperar(1000);
    }

    const msgs = await api("GET", `/threads/${thread}/messages`);
    const lista = Array.isArray(msgs) ? msgs : msgs.data || msgs.messages || [];
    const ultima = [...lista].reverse().find((m) => m.role === "assistant");
    return { threadId: thread, texto: textoDaMensagem(ultima) };
}

module.exports = { api, conversar, tokenIam };
