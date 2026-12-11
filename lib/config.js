// Carrega o arquivo .env e oferece um ajudante para ler variáveis obrigatórias.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

function obrigatoria(nome) {
    const valor = process.env[nome];
    if (!valor || !valor.trim()) {
        throw new Error(
            `A variável ${nome} não está preenchida no arquivo .env. ` +
            `Veja o README (seção "Arquivo .env").`
        );
    }
    return valor.trim();
}

function opcional(nome, padrao) {
    const valor = process.env[nome];
    return valor && valor.trim() ? valor.trim() : padrao;
}

module.exports = { obrigatoria, opcional };
