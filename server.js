// Site do Banco das Nuvens + "App Node.js (local)" da arquitetura.
//
// O chatbot (agente do watsonx Orchestrate, via POST /api/chat) coleta os dados do cliente e, no
// final da conversa, pede a imagem do documento. O site envia tudo para cá:
//   POST /api/abertura  →  imagem vai para o COS  →  dados vão para a fila MQ
// Quem grava no Db2 é o processo separado "consumidor.js".
const express = require("express");
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const { opcional } = require("./lib/config");
const cos = require("./lib/cos");
const mq = require("./lib/mq");
const chatbot = require("./lib/chatbot");

const app = express();
const PORT = Number(opcional("PORT", "3000"));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Chat do site: repassa cada mensagem ao agente do watsonx Orchestrate.
// Quando o agente termina a coleta, a resposta traz "dados" e o site pede o documento.
app.post("/api/chat", async (req, res) => {
    const mensagem = String(req.body?.mensagem ?? "").trim();
    if (!mensagem) return res.status(400).json({ erro: "mensagem vazia" });
    try {
        res.json(await chatbot.conversar(mensagem, req.body.threadId || undefined));
    } catch (e) {
        console.error("[CHAT]", e.message);
        res.status(502).json({ erro: "O assistente não respondeu: " + e.message });
    }
});

const soDigitos = (s) => String(s ?? "").replace(/\D/g, "");

function validar(corpo) {
    const dados = {
        nome: String(corpo.nome ?? "").trim(),
        cpf: soDigitos(corpo.cpf),
        telefone: soDigitos(corpo.telefone),
        endereco: String(corpo.endereco ?? "").trim(),
        tipoContaId: String(corpo.tipoContaId ?? "").trim(),
    };
    const erros = [];
    if (dados.nome.split(/\s+/).length < 2) erros.push("informe o nome completo");
    if (dados.cpf.length !== 11) erros.push("o CPF deve ter 11 dígitos");
    if (dados.telefone.length < 10 || dados.telefone.length > 13) erros.push("telefone inválido");
    if (dados.endereco.length < 5) erros.push("informe o endereço");
    if (!dados.tipoContaId) erros.push("informe o id do tipo de conta");
    return { dados, erros };
}

app.post("/api/abertura", upload.single("documento"), async (req, res) => {
    const { dados, erros } = validar(req.body);
    if (!req.file) erros.push("envie a imagem do documento");
    else if (!/^image\//.test(req.file.mimetype)) erros.push("o documento precisa ser uma imagem");
    if (erros.length) return res.status(400).json({ ok: false, erro: erros.join("; ") });

    const protocolo = `BN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const extensao = (path.extname(req.file.originalname) || ".png").toLowerCase();
    const chaveCos = `documentos/${dados.cpf}_${protocolo}${extensao}`;

    try {
        await cos.enviarArquivo(chaveCos, req.file.buffer, req.file.mimetype);
        console.log(`[COS] imagem enviada: ${chaveCos}`);

        const mensagem = { protocolo, ...dados, documentoCos: chaveCos, enviadoEm: new Date().toISOString() };
        const idMsg = await mq.enviarMensagem(mensagem);
        console.log(`[MQ ] mensagem colocada na fila (protocolo ${protocolo}, id ${idMsg})`);

        res.json({ ok: true, protocolo, documentoCos: chaveCos });
    } catch (e) {
        console.error("[ERRO]", e.message);
        res.status(502).json({ ok: false, erro: "Falha ao registrar a abertura de conta: " + e.message });
    }
});

// ---- Painel de avaliação: clientes do Db2 + arquivos do COS -------------------
app.get("/api/painel", async (req, res) => {
    const resultado = { clientes: [], arquivos: [], erros: [] };
    await Promise.all([
        (async () => {
            try {
                resultado.clientes = await require("./lib/db2").listarClientes();
            } catch (e) {
                resultado.erros.push("Db2: " + e.message);
            }
        })(),
        (async () => {
            try {
                resultado.arquivos = await cos.listarArquivos();
            } catch (e) {
                resultado.erros.push("COS: " + e.message);
            }
        })(),
    ]);
    res.json(resultado);
});

app.get("/api/arquivo", async (req, res) => {
    const chave = String(req.query.chave || "");
    if (!chave.startsWith("documentos/")) return res.status(400).send("chave inválida");
    try {
        const { conteudo, contentType } = await cos.baixarArquivo(chave);
        res.type(contentType || "application/octet-stream").send(conteudo);
    } catch (e) {
        res.status(404).send("arquivo não encontrado");
    }
});

app.listen(PORT, () => {
    console.log(`Banco das Nuvens disponível em http://localhost:${PORT}`);
    console.log(`Painel (clientes no Db2 + arquivos no COS): http://localhost:${PORT}/painel.html`);
});
