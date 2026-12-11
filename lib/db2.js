// Db2 (Db2 SaaS na IBM Cloud): tabela CLIENTES, gravação e consulta.
//
// Usa a API REST do Db2 (/dbapi/v4) em vez do driver nativo ibm_db: é só HTTPS,
// não precisa instalar o cliente Db2 no Windows nem compilar nada.
const { obrigatoria, opcional } = require("./config");

function baseUrl() {
    const rest = opcional("DB2_REST_URL", "");
    if (rest) return rest.replace(/\/+$/, "");
    const host = obrigatoria("DB2_HOSTNAME").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    return `https://${host}/dbapi/v4`;
}

let tokenCache = { valor: null, expira: 0 };

async function token() {
    if (tokenCache.valor && Date.now() < tokenCache.expira) return tokenCache.valor;
    const r = await fetch(`${baseUrl()}/auth/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-deployment-id": obrigatoria("DB2_CRN") },
        body: JSON.stringify({ userid: obrigatoria("DB2_USERNAME"), password: obrigatoria("DB2_PASSWORD") }),
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok || !corpo.token) {
        throw new Error(`Db2: falha no login (HTTP ${r.status}) ${corpo.message || corpo.errors?.[0]?.message || ""}`);
    }
    tokenCache = { valor: corpo.token, expira: Date.now() + 50 * 60 * 1000 };
    return corpo.token;
}

async function chamar(metodo, caminho, corpo) {
    const r = await fetch(`${baseUrl()}${caminho}`, {
        method: metodo,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${await token()}`,
            "x-deployment-id": obrigatoria("DB2_CRN"),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Db2: HTTP ${r.status} ${json.message || json.errors?.[0]?.message || ""}`);
    return json;
}

const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

/** Executa um comando SQL e devolve as linhas como objetos { COLUNA: valor }. */
async function sql(comando) {
    const job = await chamar("POST", "/sql_jobs", {
        commands: comando,
        limit: 1000,
        separator: "~~",
        stop_on_error: "yes",
    });
    const resultados = [];
    for (let tentativa = 0; tentativa < 60; tentativa++) {
        const r = await chamar("GET", `/sql_jobs/${job.id}`);
        resultados.push(...(r.results || []));
        if (r.status === "completed" || r.status === "failed") break;
        await esperar(500);
    }
    const erro = resultados.find((x) => x.error);
    if (erro) throw new Error(`Db2: ${erro.error}`);
    const res = resultados[0] || {};
    return (res.rows || []).map((linha) => Object.fromEntries((res.columns || []).map((c, i) => [c, linha[i]])));
}

// Escapa texto para dentro de aspas simples no SQL.
const texto = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const SQL_CRIAR_TABELA = `
CREATE TABLE CLIENTES (
    ID            INTEGER NOT NULL GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    PROTOCOLO     VARCHAR(40)  NOT NULL,
    NOME          VARCHAR(150) NOT NULL,
    CPF           VARCHAR(14)  NOT NULL,
    TELEFONE      VARCHAR(20)  NOT NULL,
    ENDERECO      VARCHAR(300) NOT NULL,
    TIPO_CONTA_ID VARCHAR(20)  NOT NULL,
    DOCUMENTO_COS VARCHAR(300),
    CRIADO_EM     TIMESTAMP NOT NULL DEFAULT CURRENT TIMESTAMP
)`;

/** Cria a tabela CLIENTES se ela ainda não existir. Devolve true se criou. */
async function criarTabela() {
    const existe = await sql(
        "SELECT 1 AS OK FROM SYSCAT.TABLES WHERE TABNAME = 'CLIENTES' AND TABSCHEMA = CURRENT SCHEMA"
    );
    if (existe.length) return false;
    await sql(SQL_CRIAR_TABELA);
    return true;
}

/** Insere um cliente. Ignora se o mesmo protocolo já foi gravado (mensagem repetida). */
async function inserirCliente(c) {
    const ja = await sql(`SELECT 1 AS OK FROM CLIENTES WHERE PROTOCOLO = ${texto(c.protocolo)}`);
    if (ja.length) return false;
    await sql(
        `INSERT INTO CLIENTES (PROTOCOLO, NOME, CPF, TELEFONE, ENDERECO, TIPO_CONTA_ID, DOCUMENTO_COS)
         VALUES (${[c.protocolo, c.nome, c.cpf, c.telefone, c.endereco, c.tipoContaId, c.documentoCos || null].map(texto).join(", ")})`
    );
    return true;
}

async function listarClientes() {
    return sql(
        `SELECT ID, PROTOCOLO, NOME, CPF, TELEFONE, ENDERECO, TIPO_CONTA_ID, DOCUMENTO_COS,
                VARCHAR_FORMAT(CRIADO_EM, 'DD/MM/YYYY HH24:MI:SS') AS CRIADO_EM
         FROM CLIENTES ORDER BY ID`
    );
}

module.exports = { criarTabela, inserirCliente, listarClientes, sql };
