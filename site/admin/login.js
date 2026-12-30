(function () {
  "use strict";

  var abaTotp = document.getElementById("tab-totp");
  var abaSenha = document.getElementById("tab-senha");
  var painelTotp = document.getElementById("painel-totp");
  var painelSenha = document.getElementById("painel-senha");
  var subtitulo = document.getElementById("login-subtitulo");
  var feedback = document.getElementById("login-feedback");
  var emailInput = document.getElementById("login-email");
  var passInput = document.getElementById("login-password");
  var toggleBtn = document.getElementById("toggle-pass-btn");
  var toggleIcon = document.getElementById("toggle-pass-icon");
  var caixasWrap = document.getElementById("caixas-totp");
  var totpSubmit = document.getElementById("totp-submit");
  var senhaSubmit = document.getElementById("login-submit");

  var ATIVA = ["bg-primary", "text-on-primary"];
  var INATIVA = ["text-on-surface-variant", "hover:text-on-surface"];

  function showFeedback(message) {
    feedback.textContent = message;
    feedback.hidden = false;
  }

  function hideFeedback() {
    feedback.hidden = true;
  }

  function marcarAba(ativa) {
    var totp = ativa === "totp";
    abaTotp.setAttribute("aria-selected", String(totp));
    abaSenha.setAttribute("aria-selected", String(!totp));
    ATIVA.forEach(function (c) { abaTotp.classList.toggle(c, totp); abaSenha.classList.toggle(c, !totp); });
    INATIVA.forEach(function (c) { abaTotp.classList.toggle(c, !totp); abaSenha.classList.toggle(c, totp); });
    painelTotp.classList.toggle("hidden", !totp);
    painelSenha.classList.toggle("hidden", totp);
    subtitulo.textContent = totp
      ? "Informe o código de 6 dígitos do seu autenticador."
      : "Entre com seu usuário e senha.";
    hideFeedback();
  }

  abaTotp.addEventListener("click", function () { marcarAba("totp"); });
  abaSenha.addEventListener("click", function () { marcarAba("senha"); });
  marcarAba("totp");

  // Seis caixinhas para o código TOTP
  var caixas = [];
  for (var i = 0; i < 6; i++) {
    var c = document.createElement("input");
    c.type = "text";
    c.inputMode = "numeric";
    c.autocomplete = i === 0 ? "one-time-code" : "off";
    c.maxLength = 1;
    c.setAttribute("aria-label", "Dígito " + (i + 1) + " do código");
    c.className = "w-12 h-14 text-center rounded-sm border border-outline-variant bg-surface-container-low text-on-surface font-headline text-headline-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30";
    caixasWrap.appendChild(c);
    caixas.push(c);
  }

  function codigoDigitado() {
    return caixas.map(function (c) { return c.value; }).join("");
  }

  caixas.forEach(function (c, idx) {
    c.addEventListener("input", function () {
      c.value = c.value.replace(/\D/g, "").slice(0, 1);
      if (c.value && idx < 5) caixas[idx + 1].focus();
    });
    c.addEventListener("keydown", function (e) {
      if (e.key === "Backspace" && !c.value && idx > 0) caixas[idx - 1].focus();
    });
    c.addEventListener("paste", function (e) {
      var texto = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "").slice(0, 6);
      if (!texto) return;
      e.preventDefault();
      texto.split("").forEach(function (d, k) { caixas[k].value = d; });
      caixas[Math.min(texto.length, 5)].focus();
    });
  });

  async function enviar(corpo, botao) {
    hideFeedback();
    botao.disabled = true;
    try {
      var res = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo)
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.ok && data.ok) {
        window.location.href = data.redirect || "/admin";
        return;
      }
      showFeedback(data.error || "Não foi possível entrar. Verifique os dados.");
    } catch (err) {
      showFeedback("Erro de conexão. Tente novamente.");
    }
    botao.disabled = false;
  }

  painelTotp.addEventListener("submit", function (e) {
    e.preventDefault();
    var codigo = codigoDigitado();
    if (!/^\d{6}$/.test(codigo)) {
      showFeedback("Digite os 6 dígitos do código.");
      return;
    }
    enviar({ metodo: "totp", code: codigo }, totpSubmit);
  });

  // Mostrar / ocultar senha
  toggleBtn.addEventListener("click", function () {
    var mostrar = passInput.type === "password";
    passInput.type = mostrar ? "text" : "password";
    toggleIcon.textContent = mostrar ? "visibility_off" : "visibility";
    toggleBtn.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
  });

  painelSenha.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = emailInput.value.trim();
    var password = passInput.value;
    if (!email || !password) {
      showFeedback("Informe usuário e senha.");
      return;
    }
    enviar({ metodo: "senha", email: email, password: password }, senhaSubmit);
  });
})();
