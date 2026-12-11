// Chat do site com o assistente do Banco das Nuvens (agente do watsonx Orchestrate).
//
// Fluxo: cada mensagem vai para o app Node local (POST /api/chat), que conversa com o
// agente. O agente pergunta nome, CPF, telefone, endereço e o tipo de conta (lista lida do
// Cloudant). Quando ele termina, a resposta traz "dados"; aí o chat mostra o campo para
// enviar a foto do documento e manda tudo para POST /api/abertura (COS + fila MQ).
(function () {
    let threadId = null;
    let janela, mensagens, campo, botaoEnviar;

    function criarJanela() {
        janela = document.createElement("div");
        janela.id = "bn-chat";
        janela.innerHTML = `
          <div class="bn-chat-topo">
            <span>☁️ Assistente Banco das Nuvens</span>
            <button type="button" class="bn-chat-fechar" aria-label="Fechar">×</button>
          </div>
          <div class="bn-chat-msgs"></div>
          <form class="bn-chat-form">
            <input type="text" placeholder="Digite sua mensagem..." autocomplete="off">
            <button type="submit">Enviar</button>
          </form>`;
        document.body.appendChild(janela);
        mensagens = janela.querySelector(".bn-chat-msgs");
        campo = janela.querySelector("input");
        botaoEnviar = janela.querySelector(".bn-chat-form button");
        janela.querySelector(".bn-chat-fechar").onclick = () => janela.classList.remove("aberto");
        janela.querySelector(".bn-chat-form").addEventListener("submit", (e) => {
            e.preventDefault();
            const texto = campo.value.trim();
            if (texto) enviar(texto);
        });

        const bolha = document.createElement("button");
        bolha.id = "bn-chat-bolha";
        bolha.type = "button";
        bolha.textContent = "💬";
        bolha.title = "Falar com o assistente";
        bolha.onclick = () => abrirConta();
        document.body.appendChild(bolha);
    }

    function adicionar(quem, texto) {
        const div = document.createElement("div");
        div.className = "bn-msg " + quem;
        div.textContent = texto;
        mensagens.appendChild(div);
        mensagens.scrollTop = mensagens.scrollHeight;
        return div;
    }

    async function enviar(texto) {
        adicionar("cliente", texto);
        campo.value = "";
        campo.disabled = botaoEnviar.disabled = true;
        const digitando = adicionar("bot digitando", "digitando...");
        try {
            const r = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mensagem: texto, threadId }),
            });
            const corpo = await r.json();
            digitando.remove();
            if (!r.ok) throw new Error(corpo.erro || `HTTP ${r.status}`);
            threadId = corpo.threadId;
            if (corpo.texto) adicionar("bot", corpo.texto.replace(/\*\*/g, ""));
            if (corpo.dados) {
                const caixa = document.createElement("div");
                caixa.className = "bn-msg bot";
                mensagens.appendChild(caixa);
                cartaoDocumento(caixa, corpo.dados);
                mensagens.scrollTop = mensagens.scrollHeight;
            }
        } catch (e) {
            digitando.remove();
            adicionar("bot erro", "❌ " + e.message);
        } finally {
            campo.disabled = botaoEnviar.disabled = false;
            campo.focus();
        }
    }

    // ---------- envio para o app local ---------------------------------------
    async function enviarAbertura(dados, arquivo) {
        const form = new FormData();
        for (const [k, v] of Object.entries(dados)) form.append(k, v ?? "");
        form.append("documento", arquivo);
        const r = await fetch("/api/abertura", { method: "POST", body: form });
        const corpo = await r.json().catch(() => ({ ok: false, erro: "resposta inválida do servidor" }));
        if (!corpo.ok) throw new Error(corpo.erro || `HTTP ${r.status}`);
        return corpo;
    }

    // ---------- cartão de envio do documento -----------------------------------
    function cartaoDocumento(container, dados) {
        container.innerHTML = `
          <div class="bn-card">
            <strong>Último passo: envie a foto do seu documento de identidade</strong>
            <div class="bn-resumo"></div>
            <input type="file" accept="image/*" class="bn-arquivo">
            <button type="button" class="bn-enviar">Enviar documento e abrir conta</button>
            <div class="bn-status"></div>
          </div>`;
        container.querySelector(".bn-resumo").textContent =
            `${dados.nome} · CPF ${dados.cpf} · Tel. ${dados.telefone} · ${dados.endereco} · Tipo de conta ${dados.tipoContaId}`;
        const botao = container.querySelector(".bn-enviar");
        const status = container.querySelector(".bn-status");
        botao.addEventListener("click", async () => {
            const arquivo = container.querySelector(".bn-arquivo").files[0];
            if (!arquivo) {
                status.textContent = "Escolha uma imagem primeiro.";
                return;
            }
            botao.disabled = true;
            status.textContent = "Enviando...";
            try {
                const r = await enviarAbertura(dados, arquivo);
                status.innerHTML = `✅ Solicitação recebida! Protocolo <b>${r.protocolo}</b>.<br>
                    Seus dados entraram na fila de processamento e o documento foi armazenado.`;
                container.querySelector(".bn-arquivo").disabled = true;
            } catch (e) {
                status.textContent = "❌ " + e.message;
                botao.disabled = false;
            }
        });
    }

    // ---------- botões "Abra sua conta" do site --------------------------------
    function abrirConta() {
        janela.classList.add("aberto");
        if (!mensagens.children.length) enviar("Quero abrir uma conta");
        else campo.focus();
    }

    document.addEventListener("DOMContentLoaded", () => {
        criarJanela();
        document.querySelectorAll(".abrir-conta").forEach((b) =>
            b.addEventListener("click", (e) => {
                e.preventDefault();
                abrirConta();
            })
        );
    });
})();
