// Simula o final da conversa do chatbot: envia dados de um cliente fictício e a imagem
// exemplos/documento-ficticio.png para o servidor (que precisa estar rodando).
//   npm run teste:jornada
const fs = require("fs");
const path = require("path");
const { opcional } = require("../lib/config");

(async () => {
    const url = `http://localhost:${opcional("PORT", "3000")}/api/abertura`;
    const sufixo = String(Date.now()).slice(-4);
    const form = new FormData();
    form.append("nome", `Cliente Teste ${sufixo} da Silva`);
    form.append("cpf", `123.456.78${sufixo.slice(0, 1)}-${sufixo.slice(1, 3)}`);
    form.append("telefone", "(11) 98765-4321");
    form.append("endereco", "Rua das Nuvens, 100 - São Paulo/SP");
    form.append("tipoContaId", "2");
    const imagem = fs.readFileSync(path.join(__dirname, "..", "exemplos", "documento-ficticio.png"));
    form.append("documento", new Blob([imagem], { type: "image/png" }), "documento-ficticio.png");

    try {
        const r = await fetch(url, { method: "POST", body: form });
        const corpo = await r.json();
        console.log(`HTTP ${r.status}`, corpo);
        if (corpo.ok) console.log("\nAgora veja o terminal do consumidor e rode: npm run relatorio");
        process.exit(corpo.ok ? 0 : 1);
    } catch (e) {
        console.error(`Não consegui falar com ${url}. O servidor está rodando (npm start)?\n${e.message}`);
        process.exit(1);
    }
})();
