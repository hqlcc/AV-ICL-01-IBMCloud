// Programa de avaliação: exibe os clientes cadastrados no Db2 e lista os arquivos do COS.
//   npm run relatorio
const db2 = require("./lib/db2");
const cos = require("./lib/cos");

async function main() {
    console.log("\n=== Banco das Nuvens - clientes cadastrados (Db2) ===\n");
    try {
        const clientes = await db2.listarClientes();
        if (clientes.length) console.table(clientes);
        else console.log("(nenhum cliente cadastrado ainda)");
    } catch (e) {
        console.error("Erro ao consultar o Db2:", e.message);
    }

    console.log("\n=== Arquivos armazenados no Cloud Object Storage (COS) ===\n");
    try {
        const arquivos = await cos.listarArquivos();
        if (arquivos.length) console.table(arquivos);
        else console.log("(nenhum arquivo no bucket ainda)");
    } catch (e) {
        console.error("Erro ao listar o COS:", e.message);
    }
    console.log();
}

main();
