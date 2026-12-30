// Aplica o conteúdo salvo pelo painel (Vercel Blob, via /api/conteudo) na página.
// Se não houver conteúdo salvo ainda, a página mostra os textos padrão do HTML.
(function () {
  "use strict";

  function valorDoCampo(conteudo, caminho) {
    return caminho.split(".").reduce(function (obj, chave) {
      return obj && obj[chave] !== undefined ? obj[chave] : undefined;
    }, conteudo);
  }

  function somenteDigitos(texto) {
    return String(texto || "").replace(/\D/g, "");
  }

  function aplicar(conteudo) {
    if (!conteudo || typeof conteudo !== "object") return;

    document.querySelectorAll("[data-campo]").forEach(function (el) {
      var valor = valorDoCampo(conteudo, el.getAttribute("data-campo"));
      if (typeof valor === "string" && valor.trim() !== "") {
        el.textContent = valor;
      }
    });

    document.querySelectorAll("[data-campo-src]").forEach(function (img) {
      var url = valorDoCampo(conteudo, img.getAttribute("data-campo-src"));
      if (typeof url === "string" && /^(https:\/\/|\/)/.test(url)) {
        img.setAttribute("src", url);
        // Foto do painel: mostra a imagem e esconde o placeholder "em breve" do mesmo cartão
        if (img.classList.contains("hidden")) {
          img.classList.remove("hidden");
          var pai = img.parentElement;
          var ph = pai && pai.querySelector("[data-placeholder]");
          if (ph) ph.classList.add("hidden");
        }
      }
    });

    var numero = somenteDigitos(valorDoCampo(conteudo, "negocio.whatsapp"));
    if (numero.length >= 10) {
      window.SALAO_WHATSAPP = numero;
      document.querySelectorAll('a[href*="wa.me/"]').forEach(function (a) {
        a.setAttribute("href", a.getAttribute("href").replace(/wa\.me\/\d+/, "wa.me/" + numero));
      });
    }

    var instagram = valorDoCampo(conteudo, "negocio.instagram");
    if (typeof instagram === "string" && /^https:\/\/www\.instagram\.com\//.test(instagram)) {
      document.querySelectorAll('a[href*="instagram.com"]').forEach(function (a) {
        a.setAttribute("href", instagram);
      });
    }
  }

  fetch("/api/conteudo", { cache: "no-store" })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(aplicar)
    .catch(function () { /* sem conteúdo salvo: mantém o padrão do HTML */ });
})();
