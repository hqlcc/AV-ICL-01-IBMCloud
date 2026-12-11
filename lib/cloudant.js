// Cloudant: base "tipos_conta" com os tipos de conta (id, descrição, valor mensal).
const { CloudantV1 } = require("@ibm-cloud/cloudant");
const { IamAuthenticator } = require("ibm-cloud-sdk-core");
const { obrigatoria, opcional } = require("./config");

const NOME_BASE = () => opcional("CLOUDANT_DB", "tipos_conta");

// Tipos de conta cadastrados pelo "npm run setup". Altere à vontade e rode o setup de novo.
const TIPOS_CONTA = [
    { id: "1", descricao: "Conta Básica", valorMensal: 0 },
    { id: "2", descricao: "Conta Plus", valorMensal: 19.9 },
    { id: "3", descricao: "Conta Premium", valorMensal: 49.9 },
];

// View usada pelo chatbot: devolve cada tipo já com um rótulo pronto para exibir.
const DESIGN_DOC = {
    _id: "_design/banco",
    views: {
        tipos: {
            map: `function (doc) {
  if (doc.tipo === 'tipo_conta') {
    var valor = 'R$ ' + doc.valorMensal.toFixed(2).replace('.', ',');
    emit(doc.id, { id: doc.id, descricao: doc.descricao, valorMensal: doc.valorMensal,
                   rotulo: doc.id + ' - ' + doc.descricao + ' (' + valor + '/mês)' });
  }
}`,
        },
    },
};

let cliente;
function cloudant() {
    if (!cliente) {
        cliente = new CloudantV1({ authenticator: new IamAuthenticator({ apikey: obrigatoria("CLOUDANT_APIKEY") }) });
        cliente.setServiceUrl(obrigatoria("CLOUDANT_URL"));
    }
    return cliente;
}

async function salvar(db, doc) {
    // Atualiza se já existir (precisa do _rev), senão cria.
    const ddoc = doc._id.startsWith("_design/") ? doc._id.slice(8) : null;
    try {
        const atual = ddoc
            ? await cloudant().getDesignDocument({ db, ddoc })
            : await cloudant().getDocument({ db, docId: doc._id });
        doc._rev = atual.result._rev;
    } catch (e) {
        if (e.status !== 404) throw e;
    }
    if (ddoc) {
        await cloudant().putDesignDocument({ db, ddoc, designDocument: doc });
    } else {
        await cloudant().putDocument({ db, docId: doc._id, document: doc });
    }
}

/** Cria a base, os tipos de conta e a view. Pode ser rodado várias vezes. */
async function configurar() {
    const db = NOME_BASE();
    try {
        await cloudant().putDatabase({ db });
    } catch (e) {
        if (e.status !== 412) throw e; // 412 = base já existe
    }
    for (const t of TIPOS_CONTA) {
        await salvar(db, { _id: `tipo_${t.id}`, tipo: "tipo_conta", ...t });
    }
    await salvar(db, structuredClone(DESIGN_DOC));
    return db;
}

async function listarTipos() {
    const r = await cloudant().postView({ db: NOME_BASE(), ddoc: "banco", view: "tipos" });
    return r.result.rows.map((row) => row.value);
}

module.exports = { configurar, listarTipos, TIPOS_CONTA };
