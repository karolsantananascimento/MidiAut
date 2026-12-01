// MidIAut: comportamento da landing (redesign). Sem dependências.
// Demo do herói coreografada conforme DESIGN.md > Motion > 1.
(() => {
/* ---------- Motor da demo ---------- */
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const EASE_OUT = 'cubic-bezier(.23, 1, .32, 1)';
const EASE_IN_OUT = 'cubic-bezier(.77, 0, .175, 1)';

// cubic-bezier(.23, 1, .32, 1) para a contagem dos números (mesma curva do --ease-out)
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) { const e = sx(t) - x; const d = dx(t); if (Math.abs(e) < 1e-5 || !d) break; t -= e / d; }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
const easeOut = bezier(.23, 1, .32, 1);

function fmt(v, tipo) {
  if (tipo === 'brl') return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  if (tipo === 'mil') return (v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';
  return Math.round(v).toLocaleString('pt-BR');
}

class Demo {
  constructor(root) {
    this.r = root;
    const q = (s) => root.querySelector(s);
    this.sw = q('[data-switch]');
    this.typed = q('[data-typed]');
    this.texto = this.typed.dataset.text;
    this.cursor = q('.cursor');
    this.campos = [...root.querySelectorAll('[data-campo]')];
    this.chip = q('[data-chip]');
    this.estado = q('[data-estado]');
    this.metricas = [...root.querySelectorAll('[data-metric]')];
    this.linha = q('[data-chart]');
    this.timers = []; this.anims = []; this.raf = 0; this.vez = 0; this.fase = 'parada';

    this.sw.addEventListener('click', () => this.noInterruptor());
    q('[data-replay]')?.addEventListener('click', () => this.tocar());
    this.io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { this.io.disconnect(); this.tocar(); }
    }, { threshold: 0.35 });
    this.zerar();
    this.io.observe(root);
  }

  destruir() { this.io.disconnect(); this.limpar(); this.vez++; }

  limpar() {
    this.timers.forEach(clearTimeout); this.timers = [];
    this.anims.forEach((a) => a.cancel()); this.anims = [];
    cancelAnimationFrame(this.raf);
  }

  esperar(ms, vez) {
    return new Promise((ok) => { this.timers.push(setTimeout(() => { if (vez === this.vez) ok(); }, ms)); });
  }

  setChip(texto, tom, animar) {
    this.chip.textContent = texto; this.chip.dataset.tom = tom;
    if (animar) this.anims.push(this.chip.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease' }));
  }

  setInterruptor(ligado, animar = true) {
    if (!animar) this.r.classList.add('sem-transicao');
    this.sw.setAttribute('aria-checked', String(ligado));
    this.estado.textContent = ligado ? 'Ativa' : 'Pausada';
    if (!animar) { void this.r.offsetWidth; this.r.classList.remove('sem-transicao'); }
  }

  zerar() {
    this.limpar();
    this.fase = 'parada';
    this.typed.textContent = '';
    this.cursor.classList.remove('on');
    this.campos.forEach((c) => { c.style.opacity = '0'; c.style.transform = ''; });
    this.setChip('Rascunho', 'rascunho');
    this.setInterruptor(false, false);
    this.sw.classList.remove('pulsa');
    this.r.removeAttribute('data-ativa');
    this.metricas.forEach((m) => { m.textContent = fmt(0, m.dataset.fmt); });
    this.linha.style.strokeDashoffset = '1';
  }

  async tocar() {
    if (RM.matches) return this.final();
    const vez = ++this.vez;
    this.zerar();
    this.fase = 'rodando';

    // 0ms: briefing digitado, ~25ms por caractere, cursor piscando
    await this.esperar(300, vez);
    this.cursor.classList.add('on');
    await this.digitar(vez);

    // +200ms: campos do rascunho em cascata (0 / 60 / 110 / 150 / 180ms), 300ms ease-out
    await this.esperar(200, vez);
    this.cursor.classList.remove('on');
    const atrasos = [0, 60, 110, 150, 180];
    this.campos.forEach((c, i) => {
      c.style.opacity = '';
      this.anims.push(c.animate(
        [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: atrasos[Math.min(i, atrasos.length - 1)], easing: EASE_OUT, fill: 'backwards' }
      ));
    });

    // +250ms depois do último campo começar: "Pronto para revisar" e o interruptor pulsa uma vez
    await this.esperar(atrasos[atrasos.length - 1] + 250, vez);
    this.setChip('Pronto para revisar', 'pronto', true);
    this.sw.classList.add('pulsa');
    this.fase = 'pronta';

    // Sem clique: liga sozinho depois de 1,2s
    await this.esperar(1200, vez);
    this.ligar(vez);
  }

  digitar(vez) {
    return new Promise((ok) => {
      const inicio = performance.now();
      const passo = (agora) => {
        if (vez !== this.vez) return;
        const n = Math.min(this.texto.length, Math.floor((agora - inicio) / 25));
        this.typed.textContent = this.texto.slice(0, n);
        if (n < this.texto.length) this.raf = requestAnimationFrame(passo);
        else ok();
      };
      this.raf = requestAnimationFrame(passo);
    });
  }

  // Bolinha 260ms ease-out, trilho verde 90ms depois (CSS). Depois métricas e gráfico.
  async ligar(vez) {
    this.fase = 'final';
    this.sw.classList.remove('pulsa');
    this.setInterruptor(true);
    this.setChip('Ativa', 'ativa', true);
    await this.esperar(200, vez);
    this.r.setAttribute('data-ativa', '');
    this.anims.push(this.linha.animate(
      [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      { duration: 900, easing: EASE_IN_OUT, fill: 'forwards' }
    ));
    const inicio = performance.now();
    const contar = (agora) => {
      if (vez !== this.vez) return;
      const t = Math.min(1, (agora - inicio) / 800);
      const k = easeOut(t);
      this.metricas.forEach((m) => { m.textContent = fmt(Number(m.dataset.to) * k, m.dataset.fmt); });
      if (t < 1) this.raf = requestAnimationFrame(contar);
    };
    this.raf = requestAnimationFrame(contar);
  }

  // Estado final direto (clique no meio da demo, ou movimento reduzido)
  final() {
    this.vez++;
    this.limpar();
    this.fase = 'final';
    this.typed.textContent = this.texto;
    this.cursor.classList.remove('on');
    this.campos.forEach((c) => { c.style.opacity = ''; c.style.transform = ''; });
    this.sw.classList.remove('pulsa');
    this.setInterruptor(true, !RM.matches);
    this.setChip('Ativa', 'ativa');
    this.r.setAttribute('data-ativa', '');
    this.metricas.forEach((m) => { m.textContent = fmt(Number(m.dataset.to), m.dataset.fmt); });
    this.linha.style.strokeDashoffset = '0';
  }

  noInterruptor() {
    if (this.fase === 'pronta') return this.ligar(++this.vez); // é o momento de ligar: anima normalmente
    if (this.fase !== 'final') return this.final();            // no meio da demo: pula para o fim
    const ligado = this.sw.getAttribute('aria-checked') !== 'true'; // depois do fim: interruptor de verdade
    this.setInterruptor(ligado);
    this.setChip(ligado ? 'Ativa' : 'Pausada', ligado ? 'ativa' : 'rascunho', true);
  }
}

document.querySelectorAll('[data-demo]').forEach((el) => new Demo(el));
/* ---------- Entrada das seções (uma vez por visita, um container por seção) ---------- */
(() => {
  const els = [...document.querySelectorAll('[data-revela], [data-cascata]')];
  if (!els.length || !('IntersectionObserver' in window)) return;
  // Só esconde o que ainda está abaixo da dobra: nada visível pisca no carregamento.
  const abaixo = els.filter((el) => el.getBoundingClientRect().top > innerHeight * 0.9);
  const visiveis = els.filter((el) => !abaixo.includes(el));
  visiveis.forEach((el) => el.classList.add('visivel'));
  if (!abaixo.length) return;
  document.documentElement.classList.add('js-revela');
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('visivel'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -12% 0px' });
  abaixo.forEach((el) => io.observe(el));
})();

/* ---------- 02 Como funciona: painel fixo que troca por etapa (DESIGN.md > Motion > 2) ---------- */
(() => {
  const sec = document.querySelector('[data-cf]');
  if (!sec || !('IntersectionObserver' in window)) return;
  const passos = [...sec.querySelectorAll('[data-passo]')];
  const palco = sec.querySelector('[data-cf-palco]');
  const n = sec.querySelector('[data-cf-n]');
  const segs = [...sec.querySelectorAll('.cf-prog i')];
  const desktop = matchMedia('(min-width: 900px)');
  // O painel usa cópias dos fragmentos de cada etapa (no celular os originais aparecem dentro das etapas).
  const vistas = passos.map((p) => {
    const v = p.querySelector('.cf-ui').cloneNode(true);
    v.removeAttribute('role'); v.removeAttribute('aria-label');
    palco.append(v);
    return v;
  });
  sec.classList.add('cf-js');
  let atual = -1; let anims = [];

  function ativar(i) {
    if (i === atual) return;
    const antes = atual; atual = i;
    passos.forEach((p, j) => p.toggleAttribute('data-ativo', j === i));
    segs.forEach((s, j) => s.toggleAttribute('data-on', j <= i));
    n.textContent = String(i + 1).padStart(2, '0');
    anims.forEach((a) => a.cancel()); anims = [];
    vistas.forEach((v, j) => v.toggleAttribute('data-on', j === i));
    if (antes < 0 || !desktop.matches) return;
    // Crossfade 220ms; blur de 2px no meio da troca (sem blur com movimento reduzido).
    const rm = RM.matches;
    const de = rm ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(2px)' }];
    const para = rm ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0)' }];
    anims.push(vistas[antes].animate(de, { duration: 220, easing: EASE_OUT }));
    anims.push(vistas[i].animate(para, { duration: 220, easing: EASE_OUT }));
  }

  ativar(0);
  // Etapa ativa = a que cruza a faixa central da tela (IntersectionObserver, não ligado ao scroll).
  const io = new IntersectionObserver((es) => {
    const dentro = es.filter((e) => e.isIntersecting);
    if (dentro.length) ativar(passos.indexOf(dentro[dentro.length - 1].target));
  }, { rootMargin: '-45% 0px -45% 0px' });
  passos.forEach((p) => io.observe(p));
})();
/* ---------- Números e gráficos: contam e desenham uma vez ao entrar na tela (DESIGN.md > Motion > 3) ---------- */
(() => {
  const grupos = [...new Set([...document.querySelectorAll('[data-conta], [data-desenha]')].map((el) => el.closest('.ui, section')))];
  if (!grupos.length || !('IntersectionObserver' in window) || RM.matches) return;
  grupos.forEach((g) => {
    if (g.getBoundingClientRect().top < innerHeight) return; // já visível: fica como está
    const nums = [...g.querySelectorAll('[data-conta]')];
    const linhas = [...g.querySelectorAll('[data-desenha]')];
    nums.forEach((m) => { m.textContent = fmt(0, m.dataset.fmt); });
    linhas.forEach((l) => { l.style.strokeDasharray = '1'; l.style.strokeDashoffset = '1'; });
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      linhas.forEach((l) => {
        l.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: EASE_IN_OUT, fill: 'forwards' })
          .finished.then(() => { l.style.strokeDashoffset = '0'; }).catch(() => {});
      });
      const inicio = performance.now();
      const passo = (agora) => {
        const t = Math.min(1, (agora - inicio) / 800);
        nums.forEach((m) => { m.textContent = fmt(Number(m.dataset.to) * easeOut(t), m.dataset.fmt); });
        if (t < 1) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }, { rootMargin: '0px 0px -20% 0px' });
    io.observe(g);
  });
})();
/* ---------- 09 Dúvidas: <details> com abertura suave (DESIGN.md > Motion > 5) ---------- */
(() => {
  document.querySelectorAll('.dv .faq details').forEach((dt) => {
    const sm = dt.querySelector('summary');
    // O HTML fica no formato que o servidor lê para o schema (<details><summary>…</summary><p>…</p></details>);
    // o invólucro da animação é criado aqui, no navegador.
    const p = dt.querySelector(':scope > p');
    if (p) { const r = document.createElement('div'); r.className = 'faq-r'; const i = document.createElement('div'); r.append(i); p.replaceWith(r); i.append(p); }
    let timer = 0; let nosso = false;
    dt.setAttribute('data-js', '');
    if (dt.open) dt.setAttribute('data-aberto', '');
    sm.addEventListener('click', (e) => {
      e.preventDefault();
      clearTimeout(timer);
      if (dt.hasAttribute('data-aberto')) {
        dt.removeAttribute('data-aberto'); // fecha: anima a altura e só então tira o open
        timer = setTimeout(() => { if (!dt.hasAttribute('data-aberto')) { nosso = true; dt.open = false; } }, RM.matches ? 0 : 200);
      } else {
        nosso = true; dt.open = true; // abre: mostra em 0fr e anima até 1fr no quadro seguinte
        requestAnimationFrame(() => requestAnimationFrame(() => dt.setAttribute('data-aberto', '')));
      }
    });
    // Aberto por fora (busca do navegador, link): sincroniza sem animar.
    dt.addEventListener('toggle', () => {
      if (nosso) { nosso = false; return; }
      dt.toggleAttribute('data-aberto', dt.open);
    });
  });
})();
})();
