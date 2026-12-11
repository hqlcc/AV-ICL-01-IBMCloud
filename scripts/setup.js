// Prepara os serviços (pode rodar quantas vezes quiser):
//   - Cloudant: cria a base "tipos_conta", os 3 tipos de conta e a view lida pelo chatbot
//   - Db2: cria a tabela CLIENTES
//   - COS: confere se o bucket existe e aceita gravação
//   npm run setup            (tudo)
//   npm run setup cloudant   (só um serviço: cloudant | db2 | cos | chatbot)
const servicos = process.argv.slice(2);
const quer = (s) => !servicos.length || servicos.includes(s);

async function passo(nome, fn) {
    process.stdout.write(`${nome}... `);
    try {
        const msg = await fn();
        console.log(`OK${msg ? " - " + msg : ""}`);
        return true;
    } catch (e) {
        console.log(`FALHOU\n   ${e.message}`);
        return false;
    }
}

(async () => {
    let ok = true;
    if (quer("cloudant")) {
        const cloudant = require("../lib/cloudant");
        ok &= await passo("Cloudant: base, tipos de conta e view", async () => {
            const db = await cloudant.configurar();
            const tipos = await cloudant.listarTipos();
            return `base "${db}" com ${tipos.length} tipos: ${tipos.map((t) => t.rotulo).join(" | ")}`;
        });
    }
    if (quer("db2")) {
        const db2 = require("../lib/db2");
        ok &= await passo("Db2: tabela CLIENTES", async () =>
            (await db2.criarTabela()) ? "tabela criada" : "tabela já existia"
        );
    }
    if (quer("cos")) {
        const cos = require("../lib/cos");
        ok &= await passo("COS: bucket", async () => {
            const criou = await cos.criarBucketSeNaoExistir();
            const arquivos = await cos.listarArquivos();
            return `${criou ? "bucket criado e " : ""}bucket acessível (${arquivos.length} arquivo(s))`;
        });
    }
    if (quer("chatbot")) {
        const chatbot = require("../lib/chatbot");
        ok &= await passo("watsonx Orchestrate: agente do chatbot", async () => {
            const id = await chatbot.configurar();
            const r = await chatbot.conversar("Olá");
            return `agente ${id} pronto. Resposta de teste: "${r.texto.slice(0, 80)}"`;
        });
    }
    console.log(ok ? "\nSetup concluído." : "\nAlgum passo falhou: confira o .env e o README.");
    process.exit(ok ? 0 : 1);
})();
