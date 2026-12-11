// Confere a conexão com cada serviço sem alterar nada (não consome mensagens da fila).
//   npm run verificar
const { opcional } = require("../lib/config");

async function testar(nome, fn) {
    process.stdout.write(`${nome.padEnd(22)} `);
    try {
        console.log("OK  " + ((await fn()) || ""));
    } catch (e) {
        console.log("ERRO " + e.message);
    }
}

(async () => {
    await testar("Cloudant (tipos)", async () => {
        const tipos = await require("../lib/cloudant").listarTipos();
        return `${tipos.length} tipos de conta`;
    });
    await testar("Db2 (CLIENTES)", async () => {
        const r = await require("../lib/db2").sql("SELECT COUNT(*) AS TOTAL FROM CLIENTES");
        return `${r[0].TOTAL} cliente(s)`;
    });
    await testar("COS (bucket)", async () => {
        const a = await require("../lib/cos").listarArquivos();
        return `${a.length} arquivo(s)`;
    });
    await testar("MQ (fila)", async () => {
        // Só testa a autenticação: GET em uma fila que não existe devolve 404 se o login funcionou.
        const base = require("../lib/config").obrigatoria("MQ_REST_URL").replace(/\/+$/, "").replace(/\/ibmmq\/.*$/, "");
        const qm = require("../lib/config").obrigatoria("MQ_QMGR");
        const auth = Buffer.from(`${process.env.MQ_APP_USER}:${process.env.MQ_APP_APIKEY}`).toString("base64");
        const r = await fetch(`${base}/ibmmq/rest/v1/messaging/qmgr/${qm}/queue/NAO.EXISTE.TESTE/message`, {
            method: "DELETE",
            headers: { Authorization: `Basic ${auth}`, "ibm-mq-rest-csrf-token": "x" },
        });
        if (r.status === 401 || r.status === 403) throw new Error(`login recusado (HTTP ${r.status}) - confira MQ_APP_USER/MQ_APP_APIKEY`);
        return `queue manager respondeu (HTTP ${r.status}); fila usada: ${opcional("MQ_QUEUE", "DEV.QUEUE.1")}`;
    });
    await testar("watsonx (chatbot)", async () => {
        const a = await require("../lib/chatbot").buscarAgente();
        if (!a) throw new Error("agente não encontrado: rode  npm run setup chatbot");
        return `agente "${a.display_name}" encontrado`;
    });
})();
