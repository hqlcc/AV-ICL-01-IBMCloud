// Db2 (Db2 SaaS na IBM Cloud): tabela CLIENTES, gravação e consulta, com o driver ibm_db.
//
// Windows com "UTF-8 beta" ligado (página de código 65001) faz o driver falhar com
// "Failed to alloc env handle" / CLI0600E. Fixar DB2CODEPAGE=1208 (UTF-8) resolve.
if (!process.env.DB2CODEPAGE) process.env.DB2CODEPAGE = "1208";

const ibmdb = require("ibm_db");
const { obrigatoria, opcional } = require("./config");

function stringDeConexao() {
    return [
        `DATABASE=${opcional("DB2_DATABASE", "bludb")}`,
        `HOSTNAME=${obrigatoria("DB2_HOSTNAME")}`,
        `PORT=${obrigatoria("DB2_PORT")}`,
        "PROTOCOL=TCPIP",
        `UID=${obrigatoria("DB2_USERNAME")}`,
        `PWD=${obrigatoria("DB2_PASSWORD")}`,
        "Security=SSL",
    ].join(";") + ";";
}

async function comConexao(fn) {
    const conn = await ibmdb.open(stringDeConexao());
    try {
        return await fn(conn);
    } finally {
        await conn.close().catch(() => {});
    }
}

/** Executa um SQL (com parâmetros "?") e devolve as linhas. */
function sql(comando, parametros = []) {
    return comConexao((conn) => conn.query(comando, parametros));
}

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
    return comConexao(async (conn) => {
        const existe = await conn.query(
            "SELECT 1 AS OK FROM SYSCAT.TABLES WHERE TABNAME = 'CLIENTES' AND TABSCHEMA = CURRENT SCHEMA"
        );
        if (existe.length) return false;
        await conn.query(SQL_CRIAR_TABELA);
        return true;
    });
}

/** Insere um cliente. Ignora se o mesmo protocolo já foi gravado (mensagem repetida). */
async function inserirCliente(c) {
    return comConexao(async (conn) => {
        const ja = await conn.query("SELECT 1 AS OK FROM CLIENTES WHERE PROTOCOLO = ?", [c.protocolo]);
        if (ja.length) return false;
        await conn.query(
            `INSERT INTO CLIENTES (PROTOCOLO, NOME, CPF, TELEFONE, ENDERECO, TIPO_CONTA_ID, DOCUMENTO_COS)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [c.protocolo, c.nome, c.cpf, c.telefone, c.endereco, String(c.tipoContaId), c.documentoCos || null]
        );
        return true;
    });
}

function listarClientes() {
    return sql(
        `SELECT ID, PROTOCOLO, NOME, CPF, TELEFONE, ENDERECO, TIPO_CONTA_ID, DOCUMENTO_COS,
                VARCHAR_FORMAT(CRIADO_EM, 'DD/MM/YYYY HH24:MI:SS') AS CRIADO_EM
         FROM CLIENTES ORDER BY ID`
    );
}

module.exports = { criarTabela, inserirCliente, listarClientes, sql };
