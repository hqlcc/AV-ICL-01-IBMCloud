// Lê os JSONs de credenciais colados na pasta credenciais/ e preenche o arquivo .env.
//   npm run credenciais
// Valores que já estão no .env e que não vêm dos JSONs (MQ, web chat) são mantidos.
const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const pastaCred = path.join(raiz, "credenciais");
const arqEnv = path.join(raiz, ".env");
const arqExemplo = path.join(raiz, ".env.example");

function lerJson(nome) {
    const arq = path.join(pastaCred, nome);
    if (!fs.existsSync(arq)) return null;
    try {
        return JSON.parse(fs.readFileSync(arq, "utf8").replace(/^﻿/, ""));
    } catch (e) {
        console.error(`  ✗ ${nome}: não é um JSON válido (${e.message}). Copie de novo pelo botão de copiar.`);
        return null;
    }
}

const novos = {};

const cloudant = lerJson("cloudant.json");
if (cloudant) {
    novos.CLOUDANT_URL = cloudant.url;
    novos.CLOUDANT_APIKEY = cloudant.apikey;
    if (cloudant.username) novos.CLOUDANT_USERNAME = cloudant.username;
    if (cloudant.password) novos.CLOUDANT_PASSWORD = cloudant.password;
    console.log("  ✓ cloudant.json lido");
}

const db2 = lerJson("db2.json");
if (db2) {
    const c = db2.connection?.db2 || {};
    novos.DB2_HOSTNAME = c.hosts?.[0]?.hostname;
    novos.DB2_PORT = c.hosts?.[0]?.port;
    novos.DB2_DATABASE = c.database;
    novos.DB2_USERNAME = c.authentication?.username;
    novos.DB2_PASSWORD = c.authentication?.password;
    novos.DB2_CRN = db2.instance_administration_api?.deployment_id;
    novos.DB2_REST_URL = db2.instance_administration_api?.root;
    if (!db2.instance_administration_api?.deployment_id) {
        console.log("  ! db2.json sem 'instance_administration_api.deployment_id': preencha DB2_CRN à mão (CRN da instância).");
        delete novos.DB2_CRN;
    }
    console.log("  ✓ db2.json lido");
}

const cos = lerJson("cos.json");
if (cos) {
    novos.COS_APIKEY = cos.apikey;
    novos.COS_INSTANCE_ID = cos.resource_instance_id;
    console.log("  ✓ cos.json lido");
}

if (!Object.keys(novos).length) {
    console.log("Nenhum JSON encontrado em credenciais/. Veja credenciais/LEIA-ME.md.");
    process.exit(1);
}

// Começa do .env atual (ou do exemplo) e troca só as chaves encontradas.
let conteudo = fs.existsSync(arqEnv) ? fs.readFileSync(arqEnv, "utf8") : fs.readFileSync(arqExemplo, "utf8");
for (const [chave, valor] of Object.entries(novos)) {
    if (valor === undefined || valor === null || valor === "") continue;
    const linha = `${chave}=${valor}`;
    const re = new RegExp(`^${chave}=.*$`, "m");
    conteudo = re.test(conteudo) ? conteudo.replace(re, linha) : `${conteudo.trimEnd()}\n${linha}\n`;
}
fs.writeFileSync(arqEnv, conteudo);
console.log("\nArquivo .env atualizado. Confira os campos que ainda faltam (MQ_*, COS_BUCKET, COS_ENDPOINT, WA_*).");
