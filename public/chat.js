// Integração do site com o chatbot (watsonx Assistant web chat).
//
// Fluxo: o chatbot pergunta nome, CPF, telefone, endereço e o tipo de conta (lista vinda
// do Cloudant). No final, a ação responde com um "user_defined" do tipo "abertura_conta".
// Este script desenha, dentro do chat, o campo para enviar a imagem do documento e manda
// tudo para o app Node local (POST /api/abertura), que grava no COS e na fila MQ.
(function () {
    const cfg = window.BANCO_CONFIG || {};
    let chat = null;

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

    // ---------- cartão de envio do documento (usado no chat e no modo de teste) ----
    function cartaoDocumento(container, dados) {
        container.innerHTML = `
          <div class="bn-card">
            <strong>Último passo: envie a foto do seu documento de identidade</strong>
            <div class="bn-resumo"></div>
            <input type="file" accept="image/*" class="bn-arquivo">
            <button type="button" class="bn-enviar">Enviar documento e abrir conta</button>
            <div class="bn-status"></div>
          </div>`;
        const resumo = container.querySelector(".bn-resumo");
        resumo.textContent =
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

    // ---------- web chat do watsonx Assistant ----------------------------------
    function dadosDaMensagem(event) {
        const ud = event.data.message.user_defined || {};
        // Plano B: se a ação não passou os valores no JSON, usa as variáveis de sessão.
        const ctx = event.data.fullMessage?.context?.skills?.["actions skill"]?.skill_variables || {};
        const pega = (...nomes) => {
            for (const n of nomes) {
                const v = ud[n] ?? ctx[n];
                if (v !== undefined && v !== null && String(v).trim() !== "" && !String(v).includes("${")) return String(v);
            }
            return "";
        };
        return {
            nome: pega("nome", "nome_completo"),
            cpf: pega("cpf"),
            telefone: pega("telefone"),
            endereco: pega("endereco"),
            tipoContaId: pega("tipoContaId", "tipo_conta_id", "tipo_conta"),
        };
    }

    function iniciarWebChat() {
        window.watsonAssistantChatOptions = {
            integrationID: cfg.integrationID,
            region: cfg.region,
            serviceInstanceID: cfg.serviceInstanceID,
            onLoad: async (instance) => {
                chat = instance;
                instance.on({
                    type: "customResponse",
                    handler: (event) => {
                        const ud = event.data.message.user_defined || {};
                        if (ud.tipo !== "abertura_conta") return;
                        cartaoDocumento(event.data.element, dadosDaMensagem(event));
                    },
                });
                await instance.render();
            },
        };
        const s = document.createElement("script");
        s.src = "https://web-chat.global.assistant.watson.appdomain.cloud/versions/latest/WatsonAssistantChatEntry.js";
        document.head.appendChild(s);
    }

    // ---------- modo de teste (sem chatbot configurado) -----------------------
    function abrirModoTeste() {
        let modal = document.getElementById("bn-modal");
        if (!modal) {
            modal = document.createElement("div");
            modal.id = "bn-modal";
            modal.innerHTML = `
              <div class="bn-modal-caixa">
                <button type="button" class="bn-fechar" aria-label="Fechar">×</button>
                <h3>Abertura de conta (modo de teste)</h3>
                <p class="bn-aviso">O chatbot ainda não foi configurado (WA_INTEGRATION_ID vazio no .env).
                   Este formulário faz o mesmo envio que o chatbot faz no final da conversa.</p>
                <form class="bn-form">
                  <input name="nome" placeholder="Nome completo" required>
                  <input name="cpf" placeholder="CPF" required>
                  <input name="telefone" placeholder="Telefone" required>
                  <input name="endereco" placeholder="Endereço" required>
                  <input name="tipoContaId" placeholder="Id do tipo de conta (1, 2 ou 3)" required>
                  <button type="submit">Continuar</button>
                </form>
                <div class="bn-passo2"></div>
              </div>`;
            document.body.appendChild(modal);
            modal.querySelector(".bn-fechar").onclick = () => (modal.style.display = "none");
            modal.querySelector(".bn-form").addEventListener("submit", (e) => {
                e.preventDefault();
                const dados = Object.fromEntries(new FormData(e.target));
                cartaoDocumento(modal.querySelector(".bn-passo2"), dados);
            });
        }
        modal.style.display = "flex";
    }

    // ---------- botões "Abra sua conta" do site --------------------------------
    function abrirConta() {
        if (chat) {
            chat.openWindow();
            chat.send({ input: { text: "Quero abrir uma conta" } });
        } else if (!cfg.integrationID) {
            abrirModoTeste();
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.querySelectorAll(".abrir-conta").forEach((b) => b.addEventListener("click", abrirConta));
    });

    if (cfg.integrationID) iniciarWebChat();
})();
