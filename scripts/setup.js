// Prepara os serviços (pode rodar quantas vezes quiser):
//   - Cloudant: cria a base "tipos_conta", os 3 tipos de conta e a view usada pelo chatbot
//   - Db2: cria a tabela CLIENTES
//   - COS: confere se o bucket existe e aceita gravação
//   npm run setup            (tudo)
//   npm run setup cloudant   (só um serviço: cloudant | db2 | cos)
const servicos = process.argv.slice(2);
const quer = (s) => !servicos.length || servicos.includes(s);

// Gera o OpenAPI da extensão do watsonx Assistant com o host do SEU Cloudant.
function gerarOpenApi(db) {
    const fs = require("fs");
    const path = require("path");
    const host = new URL(require("../lib/config").obrigatoria("CLOUDANT_URL")).host;
    const pasta = path.join(__dirname, "..", "watsonx");
    const modelo = fs.readFileSync(path.join(pasta, "cloudant-openapi.template.json"), "utf8");
    const destino = path.join(pasta, "cloudant-openapi.json");
    fs.writeFileSync(destino, modelo.replace(/__CLOUDANT_HOST__/g, host).replace(/__CLOUDANT_DB__/g, db));
    return destino;
}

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
            const arq = gerarOpenApi(db);
            return `base "${db}" com ${tipos.length} tipos: ${tipos.map((t) => t.rotulo).join(" | ")}
   Arquivo para a extensão do chatbot: ${arq}`;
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
    console.log(ok ? "\nSetup concluído." : "\nAlgum passo falhou: confira o .env e o README.");
    process.exit(ok ? 0 : 1);
})();
