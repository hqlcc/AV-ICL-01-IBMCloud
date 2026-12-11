// Processo consumidor: lê as solicitações da fila MQ e grava os clientes no Db2.
// Deixe rodando em um terminal separado:  npm run consumidor
const mq = require("./lib/mq");
const db2 = require("./lib/db2");

let rodando = true;
process.on("SIGINT", () => {
    console.log("\nEncerrando o consumidor...");
    rodando = false;
});

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function processar(msg) {
    let dados;
    try {
        dados = JSON.parse(msg.texto);
    } catch {
        console.error(`[MQ ] mensagem ignorada (não é JSON): ${msg.texto.slice(0, 100)}`);
        return;
    }
    try {
        const gravou = await db2.inserirCliente(dados);
        console.log(
            gravou
                ? `[DB2] cliente gravado: ${dados.nome} (CPF ${dados.cpf}, protocolo ${dados.protocolo})`
                : `[DB2] protocolo ${dados.protocolo} já estava gravado - ignorado`
        );
    } catch (e) {
        // A leitura da fila já retirou a mensagem: devolvemos para não perder o cliente.
        console.error(`[DB2] falha ao gravar (${e.message}). Devolvendo a mensagem para a fila.`);
        await mq.enviarMensagem(dados);
        await esperar(5000);
    }
}

async function main() {
    const criou = await db2.criarTabela();
    if (criou) console.log("[DB2] tabela CLIENTES criada.");
    console.log("Consumidor aguardando mensagens na fila MQ... (Ctrl+C para sair)");
    while (rodando) {
        try {
            const msg = await mq.receberMensagem(10000);
            if (msg) await processar(msg);
        } catch (e) {
            console.error("[ERRO]", e.message);
            await esperar(5000);
        }
    }
}

main().catch((e) => {
    console.error("[ERRO]", e.message);
    process.exit(1);
});
