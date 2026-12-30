(function () {
  "use strict";

  var form = document.getElementById("conteudo-form");
  var feedback = document.getElementById("feedback");
  var salvarBtn = document.getElementById("salvar-btn");
  var logoutBtn = document.getElementById("logout-btn");
  var conteudoAtual = {};

  var QTD_SERVICOS = 4;
  var QTD_GALERIA = 10;
  var QTD_FAQ = 5;

  var MENU_ATIVO = ["bg-primary", "text-on-primary"];
  var MENU_INATIVO = ["text-on-surface-variant", "hover:bg-surface-container-low"];

  function mostrar(msg, erro) {
    feedback.textContent = msg;
    feedback.className = "font-label text-label-lg " + (erro ? "text-error" : "text-success");
  }

  // ---------- Troca de seção (menu fixo, o meio muda) ----------
  function mostrarSecao(nome) {
    document.querySelectorAll("[data-secao-painel]").forEach(function (s) {
      s.hidden = s.getAttribute("data-secao-painel") !== nome;
    });
    document.querySelectorAll("[data-secao]").forEach(function (b) {
      var ativo = b.getAttribute("data-secao") === nome;
      MENU_ATIVO.forEach(function (c) { b.classList.toggle(c, ativo); });
      MENU_INATIVO.forEach(function (c) { b.classList.toggle(c, !ativo); });
      b.setAttribute("aria-current", ativo ? "page" : "false");
    });
    window.scrollTo({ top: 0 });
  }

  document.querySelectorAll("[data-secao]").forEach(function (b) {
    b.addEventListener("click", function () { mostrarSecao(b.getAttribute("data-secao")); });
  });

  // ---------- Caminhos tipo "negocio.nome" ----------
  function pegar(obj, caminho) {
    return caminho.split(".").reduce(function (o, k) {
      return o && o[k] !== undefined ? o[k] : undefined;
    }, obj);
  }

  function gravar(obj, caminho, valor) {
    var partes = caminho.split(".");
    var atual = obj;
    for (var i = 0; i < partes.length - 1; i++) {
      var k = partes[i];
      if (typeof atual[k] !== "object" || atual[k] === null) atual[k] = /^\d+$/.test(partes[i + 1]) ? [] : {};
      atual = atual[k];
    }
    atual[partes[partes.length - 1]] = valor;
  }

  // ---------- Construtores de campos ----------
  function campo(caminho, rotulo, multi) {
    var label = document.createElement("label");
    label.className = "flex flex-col gap-1.5";
    var span = document.createElement("span");
    span.className = "font-label text-label-lg";
    span.textContent = rotulo;
    var input = document.createElement(multi ? "textarea" : "input");
    input.className = "campo";
    if (multi) input.rows = 3;
    input.setAttribute("data-path", caminho);
    label.appendChild(span);
    label.appendChild(input);
    return label;
  }

  function bloco(titulo) {
    var div = document.createElement("div");
    div.className = "flex flex-col gap-3 rounded border border-outline-variant p-4 bg-surface-container-lowest";
    var h = document.createElement("h3");
    h.className = "font-headline text-title-md";
    h.textContent = titulo;
    div.appendChild(h);
    return div;
  }

  // Campo de foto: prévia, escolher arquivo e um valor oculto com o endereço salvo no Blob
  function campoFoto(caminho, slot, rotulo) {
    var box = document.createElement("div");
    box.className = "flex flex-col gap-2 items-stretch";
    var img = document.createElement("img");
    img.alt = rotulo;
    img.className = "w-full aspect-square object-cover rounded-sm bg-surface-container";
    img.setAttribute("data-prev", caminho);
    var hidden = document.createElement("input");
    hidden.type = "hidden";
    hidden.setAttribute("data-path", caminho);
    var file = document.createElement("input");
    file.type = "file";
    file.accept = "image/jpeg,image/png,image/webp";
    file.className = "text-body-sm";
    file.setAttribute("aria-label", "Enviar " + rotulo);
    var status = document.createElement("span");
    status.className = "font-body text-body-sm text-on-surface-variant";
    status.textContent = rotulo;

    file.addEventListener("change", function () {
      if (!file.files || !file.files[0]) return;
      enviarFoto(slot, file.files[0], img, hidden, status);
    });

    box.appendChild(img);
    box.appendChild(hidden);
    box.appendChild(file);
    box.appendChild(status);
    return box;
  }

  async function enviarFoto(slot, arquivo, img, hidden, status) {
    if (arquivo.size > 2 * 1024 * 1024) {
      status.textContent = "Foto muito grande (máx. 2 MB)";
      return;
    }
    status.textContent = "Enviando...";
    var dados = new FormData();
    dados.append("slot", slot);
    dados.append("file", arquivo);
    if (hidden.value) dados.append("oldUrl", hidden.value);
    try {
      var res = await fetch("/api/upload", { method: "POST", body: dados });
      var resposta = await res.json().catch(function () { return {}; });
      if (res.ok && resposta.url) {
        hidden.value = resposta.url;
        img.src = resposta.url;
        status.textContent = "Foto enviada. Clique em Salvar para publicar.";
      } else {
        status.textContent = resposta.error || "Não foi possível enviar a foto";
      }
    } catch (err) {
      status.textContent = "Erro de conexão ao enviar a foto";
    }
  }

  // ---------- Montagem das seções ----------
  function montarCampos() {
    var servicos = document.getElementById("servicos-campos");
    for (var i = 0; i < QTD_SERVICOS; i++) {
      var b = bloco("Serviço " + (i + 1));
      b.appendChild(campo("servicos." + i + ".nome", "Nome"));
      b.appendChild(campo("servicos." + i + ".valor", "Valor (ex.: R$ 40,00)"));
      b.appendChild(campo("servicos." + i + ".duracao", "Duração (ex.: ~30 a 40 min)"));
      b.appendChild(campo("servicos." + i + ".descricao", "Descrição", true));
      servicos.appendChild(b);
    }


    var galeria = document.getElementById("galeria-campos");
    for (var g = 0; g < QTD_GALERIA; g++) {
      galeria.appendChild(campoFoto("galeria." + g, "galeria", "Foto " + (g + 1)));
    }


    var faq = document.getElementById("faq-campos");
    for (var f = 0; f < QTD_FAQ; f++) {
      var bf = bloco("Pergunta " + (f + 1));
      bf.appendChild(campo("faq." + f + ".pergunta", "Pergunta"));
      bf.appendChild(campo("faq." + f + ".resposta", "Resposta", true));
      faq.appendChild(bf);
    }

    document.getElementById("hero-imagem").appendChild(
      campoFoto("hero.imagem", "hero", "Foto da capa (imagem grande do topo)")
    );
  }

  // ---------- Carregar e salvar ----------
  function preencher(dados) {
    form.querySelectorAll("[data-path]").forEach(function (el) {
      var valor = pegar(dados, el.getAttribute("data-path"));
      el.value = typeof valor === "string" ? valor : "";
    });
    form.querySelectorAll("[data-prev]").forEach(function (img) {
      var url = pegar(dados, img.getAttribute("data-prev"));
      if (typeof url === "string" && url) img.src = url;
    });
  }

  function coletar() {
    var dados = JSON.parse(JSON.stringify(conteudoAtual || {}));
    form.querySelectorAll("[data-path]").forEach(function (el) {
      gravar(dados, el.getAttribute("data-path"), el.value.trim());
    });
    return dados;
  }

  montarCampos();
  mostrarSecao("dados");

  // Lê da própria página inicial o texto e as fotos que ela mostra hoje.
  // Usado só para preencher campos vazios, assim o admin não começa do zero.
  function lerPadraoDoSite() {
    return fetch("/", { cache: "no-store" })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var padrao = {};
        doc.querySelectorAll("[data-campo]").forEach(function (el) {
          var texto = el.textContent.trim();
          if (texto) gravar(padrao, el.getAttribute("data-campo"), texto);
        });
        doc.querySelectorAll("[data-campo-src]").forEach(function (img) {
          var src = img.getAttribute("src");
          if (src && !/^https?:/.test(src)) src = "/" + src.replace(/^\.?\//, "");
          if (src) gravar(padrao, img.getAttribute("data-campo-src"), src);
        });
        var wa = doc.querySelector('a[href*="wa.me/"]');
        if (wa) {
          var num = (wa.getAttribute("href").match(/wa\.me\/(\d+)/) || [])[1];
          if (num) gravar(padrao, "negocio.whatsapp", num);
        }
        var ig = doc.querySelector('a[href^="https://www.instagram.com/"]');
        if (ig) gravar(padrao, "negocio.instagram", ig.getAttribute("href"));
        return padrao;
      })
      .catch(function () { return {}; });
  }

  // Preenche só o que estiver vazio no Blob com o padrão do site
  function mesclarVazios(salvo, padrao) {
    var resultado = JSON.parse(JSON.stringify(padrao));
    function unir(origem, destino) {
      Object.keys(origem).forEach(function (k) {
        var v = origem[k];
        if (v && typeof v === "object") {
          if (!destino[k] || typeof destino[k] !== "object") destino[k] = Array.isArray(v) ? [] : {};
          unir(v, destino[k]);
        } else if (v !== undefined && v !== null && v !== "") {
          destino[k] = v;
        }
      });
    }
    unir(salvo || {}, resultado);
    return resultado;
  }

  Promise.all([
    fetch("/api/conteudo", { cache: "no-store" }).then(function (res) {
      if (res.status === 401) { window.location.href = "/login"; return null; }
      return res.ok ? res.json() : {};
    }),
    lerPadraoDoSite()
  ])
    .then(function (partes) {
      var salvo = partes[0];
      if (!salvo) return;
      var completo = mesclarVazios(salvo, partes[1]);
      var salvouAlgo = Object.keys(salvo).length > 0;
      conteudoAtual = salvo;
      preencher(completo);
      if (!salvouAlgo) {
        mostrar("Ainda não há conteúdo salvo. Os campos foram preenchidos com o texto atual do site. Revise e clique em Salvar.", false);
      } else {
        mostrar("", false);
      }
    })
    .catch(function () {
      mostrar("Não foi possível carregar o conteúdo. Recarregue a página.", true);
    });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    salvarBtn.disabled = true;
    mostrar("Salvando...", false);
    try {
      var dados = coletar();
      var res = await fetch("/api/conteudo", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados)
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 401) { window.location.href = "/login"; return; }
      if (res.ok && data.ok) {
        conteudoAtual = dados;
        mostrar("Alterações salvas. A página inicial já mostra o novo conteúdo.", false);
      } else {
        mostrar(data.error || "Não foi possível salvar.", true);
      }
    } catch (err) {
      mostrar("Erro de conexão. Tente de novo.", true);
    }
    salvarBtn.disabled = false;
  });

  logoutBtn.addEventListener("click", async function () {
    try {
      await fetch("/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  });
})();
