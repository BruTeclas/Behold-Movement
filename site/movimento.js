/* Behold Movement: movimento da página (GSAP + ScrollTrigger + SplitText).
 *
 * Sem este arquivo (ou sem o GSAP) a página continua inteira e legível: todo o
 * conteúdo nasce visível no HTML/CSS, e as cenas de rolagem mostram o estado final.
 *
 * Tese do movimento:
 *   - Momento de abertura: as letras de BEHOLD sobem uma a uma e o ponto cai no fim, como um ponto final.
 *   - Duas cenas presas à rolagem, porque a rolagem é o que conta a história:
 *     o "Não é..." riscado frase a frase e a onda que acende o Brasil a partir de Taboão.
 *   - O resto só aparece: títulos sobem por trás de uma máscara, linhas se desenham,
 *     listas entram em sequência curta. A cor do fundo viaja entre as seções.
 *   - Movimento reduzido (sistema ou ?reduced=1): sem cenas presas e sem deslocamento,
 *     só esmaecimentos curtos; as cores de cada seção ficam fixas.
 */
(function () {
  "use strict";
  var raiz = document.documentElement;
  if (!raiz.classList.contains("js")) return; // a página já desistiu do movimento (rede lenta): fica estática
  if (!window.gsap || !window.ScrollTrigger || !window.SplitText) {
    raiz.classList.remove("js", "mov", "reduz");
    return;
  }
  window.__beholdMov = true;

  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  var SplitText = window.SplitText;
  gsap.registerPlugin(ScrollTrigger, SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });

  var reduzido = raiz.classList.contains("reduz");
  var SAIDA = "expo.out";
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  var fontes = Promise.race([
    document.fonts ? document.fonts.ready : Promise.resolve(),
    new Promise(function (ok) { setTimeout(ok, 1200); })
  ]);

  /* ---------- abertura: o momento da página ---------- */
  function abrir() {
    var l1 = document.querySelector(".abertura .l1");
    var palavra = document.querySelector(".abertura .l2 .palavra");
    var ponto = document.querySelector(".abertura .ancora");
    var resto = $$(".abertura [data-abre]");
    var tl = gsap.timeline({ defaults: { ease: SAIDA } });

    if (reduzido) {
      tl.to([l1, palavra, ponto].concat(resto), { opacity: 1, duration: 0.5, stagger: 0.08 });
      return;
    }
    var letras = SplitText.create(palavra, { type: "chars", charsClass: "letra" });
    gsap.set(palavra, { opacity: 1 });
    tl.fromTo(l1, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8 }, 0)
      .fromTo(letras.chars, { opacity: 0, yPercent: 45 }, { opacity: 1, yPercent: 0, duration: 1, stagger: 0.06 }, 0.1)
      .fromTo(ponto, { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: 0.7, ease: "expo.out" }, ">-0.5")
      .fromTo(resto, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.12 }, "<0.1");
  }

  /* ---------- cenas presas à rolagem: --p vai de 0 a 1 ---------- */
  function cenas() {
    if (reduzido) return;
    $$("[data-cena]").forEach(function (sec) {
      var curta = window.innerWidth < 700;
      var altura = sec.dataset.cena === "mapa" ? (curta ? 150 : 180) : (curta ? 140 : 160);
      gsap.fromTo(sec, { "--p": 0 }, {
        "--p": 1,
        ease: "none",
        scrollTrigger: {
          trigger: sec,
          start: "top top",
          end: "+=" + altura + "%",
          pin: true,
          scrub: 0.6,
          invalidateOnRefresh: true
        }
      });
    });
  }

  /* ---------- a cor do fundo viaja entre as seções ---------- */
  var CORES = {
    azul: { fundo: "#1F5BF2", tinta: "#EBE9E4" },
    preto: { fundo: "#16171C", tinta: "#EBE9E4" },
    papel: { fundo: "#EBE9E4", tinta: "#16171C" }
  };
  var meta = document.querySelector('meta[name="theme-color"]');
  var tomAtual = null;
  function tom(nome) {
    if (!CORES[nome] || nome === tomAtual) return;
    tomAtual = nome;
    gsap.to(raiz, { "--fundo": CORES[nome].fundo, "--tinta": CORES[nome].tinta, duration: 0.6, ease: "power2.out", overwrite: true });
    if (meta) meta.setAttribute("content", CORES[nome].fundo);
  }
  function tons() {
    if (reduzido) return;
    $$(".cena[data-tom]").forEach(function (sec) {
      ScrollTrigger.create({
        trigger: sec,
        start: "top 55%",
        end: "bottom 55%",
        onToggle: function (st) { if (st.isActive) tom(sec.dataset.tom); }
      });
    });
  }

  /* ---------- revelações ---------- */
  function revelar() {
    // blocos: sobem 24px e aparecem (no reduzido, só aparecem)
    ScrollTrigger.batch($$('[data-r="sobe"]'), {
      start: "top 88%",
      once: true,
      onEnter: function (els) {
        gsap.to(els, reduzido
          ? { opacity: 1, duration: 0.4, ease: SAIDA, stagger: 0.08, overwrite: true }
          : { opacity: 1, y: 0, duration: 0.8, ease: SAIDA, stagger: 0.08, overwrite: true });
      }
    });

    // listas: os itens entram em sequência curta (no máximo meio segundo de atraso no total)
    $$('[data-r="lista"]').forEach(function (lista) {
      var itens = $$(":scope > *", lista);
      ScrollTrigger.create({
        trigger: lista,
        start: "top 85%",
        once: true,
        onEnter: function () {
          var vars = { opacity: 1, duration: reduzido ? 0.4 : 0.7, ease: SAIDA, stagger: Math.min(0.08, 0.5 / Math.max(itens.length, 1)) };
          if (!reduzido) vars.y = 0;
          gsap.to(itens, vars);
        }
      });
    });

    // linhas que se desenham (réguas das listas e risco do "não é um grande evento")
    if (!reduzido) {
      ScrollTrigger.batch($$("[data-regua]"), {
        start: "top 90%",
        once: true,
        onEnter: function (els) {
          gsap.to(els, { "--regua": 1, duration: 1.1, ease: "expo.inOut", stagger: 0.06 });
        }
      });
      $$("[data-risco]").forEach(function (el) {
        var atraso = parseFloat(el.getAttribute("data-risco-atraso")) || 0.35;
        gsap.to(el, { "--risco": 1, duration: 0.9, delay: atraso, ease: "expo.inOut", scrollTrigger: { trigger: el, start: "top 80%", once: true } });
      });
    }
  }

  /* títulos: cada linha sobe por trás de uma máscara */
  function titulos() {
    $$('[data-r="linhas"]').forEach(function (el) {
      if (reduzido) {
        gsap.to(el, { opacity: 1, duration: 0.4, scrollTrigger: { trigger: el, start: "top 90%", once: true } });
        return;
      }
      SplitText.create(el, {
        type: "lines",
        mask: "lines",
        linesClass: "linha",
        autoSplit: true,
        onSplit: function (s) {
          gsap.set(el, { opacity: 1 });
          return gsap.from(s.lines, {
            yPercent: 130,
            duration: 1,
            ease: SAIDA,
            stagger: 0.09,
            scrollTrigger: { trigger: el, start: "top 88%", once: true }
          });
        }
      });
    });

    // verbos: uma palavra por vez, como quem aponta
    $$('[data-r="palavras"]').forEach(function (el) {
      if (reduzido) {
        gsap.to(el, { opacity: 1, duration: 0.4, scrollTrigger: { trigger: el, start: "top 90%", once: true } });
        return;
      }
      var s = SplitText.create(el, { type: "words", wordsClass: "palavra-v" });
      gsap.set(el, { opacity: 1 });
      gsap.from(s.words, {
        opacity: 0, yPercent: 40, duration: 0.8, ease: SAIDA, stagger: 0.14,
        scrollTrigger: { trigger: el, start: "top 85%", once: true }
      });
    });

    // o versículo final acende palavra a palavra conforme a leitura (rolagem)
    if (!reduzido) {
      $$("[data-leitura]").forEach(function (el) {
        var s = SplitText.create(el, { type: "words" });
        gsap.fromTo(s.words, { opacity: 0.18 }, {
          opacity: 1, ease: "none", stagger: 0.1,
          scrollTrigger: { trigger: el, start: "top 78%", end: "bottom 52%", scrub: 0.4 }
        });
      });
    }
  }

  /* ---------- barra do topo: some ao descer, volta ao subir ---------- */
  function barra() {
    var b = document.querySelector(".barra");
    if (!b || reduzido) return;
    ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: function (st) {
        b.classList.toggle("escondida", st.direction === 1 && st.scroll() > 160);
      }
    });
  }

  // As cenas presas vêm antes de tudo: as posições das outras dependem do espaço que elas ocupam.
  cenas();
  tons();
  barra();
  revelar();
  fontes.then(function () {
    abrir();
    titulos();
    ScrollTrigger.refresh();
  });
})();
