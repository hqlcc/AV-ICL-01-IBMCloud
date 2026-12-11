// IBM MQ: envia e consome mensagens usando a "messaging REST API" do MQ.
// Não precisa instalar o cliente MQ no Windows: é só HTTPS com usuário + API key.
const { obrigatoria, opcional } = require("./config");

function urlDaFila() {
    // Aceita tanto a URL base (https://xxx.mq.appdomain.cloud) quanto uma URL que já
    // contenha /ibmmq/rest/... (o console às vezes mostra assim).
    // Se a URL já trouxer a versão (ex.: .../ibmmq/rest/v1, como no material da aula), ela é mantida.
    let base = obrigatoria("MQ_REST_URL").replace(/\/+$/, "");
    const versao = (base.match(/\/ibmmq\/rest\/(v\d+)/) || [])[1] || "v1";
    base = base.replace(/\/ibmmq\/.*$/, "");
    const qmgr = encodeURIComponent(obrigatoria("MQ_QMGR"));
    const fila = encodeURIComponent(opcional("MQ_QUEUE", "DEV.QUEUE.1"));
    return `${base}/ibmmq/rest/${versao}/messaging/qmgr/${qmgr}/queue/${fila}/message`;
}

function cabecalhos(extra = {}) {
    const usuario = obrigatoria("MQ_APP_USER");
    const apikey = obrigatoria("MQ_APP_APIKEY");
    return {
        Authorization: "Basic " + Buffer.from(`${usuario}:${apikey}`).toString("base64"),
        "ibm-mq-rest-csrf-token": "banco-nuvens",
        ...extra,
    };
}

async function erroHttp(resposta, acao) {
    const corpo = await resposta.text().catch(() => "");
    return new Error(`MQ: falha ao ${acao} (HTTP ${resposta.status}) ${corpo.slice(0, 300)}`);
}

/** Coloca um objeto (como JSON) na fila. Devolve o id da mensagem. */
async function enviarMensagem(objeto) {
    const resposta = await fetch(urlDaFila(), {
        method: "POST",
        headers: cabecalhos({ "Content-Type": "text/plain;charset=utf-8" }),
        body: JSON.stringify(objeto),
    });
    if (resposta.status !== 201) throw await erroHttp(resposta, "enviar a mensagem");
    return resposta.headers.get("ibm-mq-md-messageId");
}

/**
 * Retira (consome) a próxima mensagem da fila, esperando até `esperaMs`.
 * Devolve o objeto, ou null se a fila estiver vazia.
 */
async function receberMensagem(esperaMs = 10000) {
    const resposta = await fetch(`${urlDaFila()}?wait=${esperaMs}`, {
        method: "DELETE",
        headers: cabecalhos(),
    });
    if (resposta.status === 204) return null;
    if (resposta.status !== 200) throw await erroHttp(resposta, "ler a fila");
    const texto = await resposta.text();
    return { texto, id: resposta.headers.get("ibm-mq-md-messageId") };
}

module.exports = { enviarMensagem, receberMensagem };
