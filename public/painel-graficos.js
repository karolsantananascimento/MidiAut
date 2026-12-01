// MidIAut: gráficos do dashboard, sem biblioteca (SVG + HTML, Web Animations API na entrada).
// Carregado antes de assinante.js; usa esc/brl/nPt/pct/brlOuTraco de lá só na hora de desenhar.
// Todos os blocos recebem dados opcionais: sem dado, o bloco não é desenhado (ver o contrato em viewDashboard).

const G = {};
G.reduz = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
G.EASE = 'cubic-bezier(.23, 1, .32, 1)';
G.DIA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
G.DIA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
G.UF_NOME = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
G.FAIXAS = ['18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
G.faixaTxt = (f) => (f === '65+' ? '65 ou mais' : f.replace('-', ' a '));

// topo do eixo = 4 passos redondos (0, 6, 12, 18, 24 · 0, 50, 100, 150, 200)
G.teto = (v) => { if (!(v > 0)) return 4; const q = v / 4; const p = 10 ** Math.floor(Math.log10(q)); for (const k of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p >= q - 1e-9 && (p >= 1 || k * p >= 1)) return k * p * 4; return 40 * p; };
G.compacto = (n) => (n >= 1e6 ? `${nPt(n / 1e6, 1)} mi` : n >= 1e4 ? `${nPt(n / 1e3)} mil` : n >= 1e3 ? `${nPt(n / 1e3, 1)} mil` : nPt(n));
G.dataCurta = (iso) => { const [, m, d] = String(iso).split('-'); return `${d}/${m}`; };
G.diaLongo = (iso) => { const d = new Date(`${iso}T12:00:00`); return `${G.DIA[d.getDay()]}, ${G.dataCurta(iso)}`; };
G.cpa = (x) => (x && x.conversoes ? x.gasto / x.conversoes : null);
G.soma = (lista, k) => lista.reduce((a, x) => a + (Number(x[k]) || 0), 0);

// ---------- Variação contra o período anterior ----------
// sentido: 'mais' (subir é bom), 'menos' (cair é bom), 'neutro' (investimento: nem bom nem ruim)
G.variacao = (atual, ant, sentido = 'mais') => {
  if (atual === null || atual === undefined || !ant) return '';
  const p = ((atual - ant) / ant) * 100; if (!Number.isFinite(p)) return '';
  const sobe = p >= 0.05; const desce = p <= -0.05;
  const bom = sentido === 'neutro' ? false : sentido === 'menos' ? desce : sobe;
  const ruim = sentido === 'neutro' ? false : sentido === 'menos' ? sobe : desce;
  const seta = sobe ? '↑' : desce ? '↓' : '→';
  const dir = sobe ? 'subiu' : desce ? 'caiu' : 'ficou estável';
  return `<span class="db-var${bom ? ' bom' : ruim ? ' ruim' : ''}"><span aria-hidden="true">${seta}</span> ${nPt(Math.abs(p), 1)}%<span class="sr"> (${dir})</span></span>`;
};

// ---------- Minigráfico (KPIs) ----------
G.spark = (vals) => {
  const v = vals.filter((x) => x !== null && x !== undefined); if (v.length < 2) return '';
  const max = Math.max(...v); const min = Math.min(...v); const r = max - min || 1;
  const pts = vals.map((x, i) => (x === null || x === undefined ? null : `${((i / (vals.length - 1)) * 100).toFixed(2)},${(25 - ((x - min) / r) * 22).toFixed(2)}`)).filter(Boolean).join(' ');
  return `<svg class="db-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
};

// ---------- Evolução diária (linha interativa) ----------
G.METRICAS = {
  gasto: { nome: 'Investimento', fmt: (v) => brl(v), eixo: (v) => `R$ ${G.compacto(v)}` },
  conversoes: { nome: 'Conversões', fmt: (v) => nPt(v), eixo: (v) => G.compacto(v) },
  cliques: { nome: 'Cliques', fmt: (v) => nPt(v), eixo: (v) => G.compacto(v) },
  custo: { nome: 'Custo por conversão', valor: G.cpa, fmt: (v) => brlOuTraco(v), eixo: (v) => `R$ ${nPt(v, Number.isInteger(v) ? 0 : 2)}` },
};
// cfg (opcional): { metricas, resumoDia(x) } para usar fora dos anúncios (Analytics)
G.linha = (el, serie, chave, animar, cfg = {}) => {
  const M = (cfg.metricas || G.METRICAS)[chave]; const val = (x) => (M.valor ? M.valor(x) : x[chave]);
  const n = serie.length; const ys = serie.map(val);
  const max = G.teto(Math.max(0, ...ys.filter((v) => v !== null)));
  const X = (i) => (n === 1 ? 50 : (i / (n - 1)) * 100); const Y = (v) => 100 - (v / max) * 100;
  let d = ''; let area = ''; let seg = [];
  const fecha = () => { if (seg.length) { const s = seg.map((p) => p.join(',')).join('L'); d += `M${s}`; area += `M${seg[0][0]},100L${s}L${seg[seg.length - 1][0]},100Z`; } seg = []; };
  ys.forEach((v, i) => (v === null ? fecha() : seg.push([X(i).toFixed(2), Y(v).toFixed(2)]))); fecha();
  const grades = [0, 0.25, 0.5, 0.75, 1];
  const cabem = Math.max(3, Math.floor(((el.clientWidth || 600) - 64) / 58)); // ~58px por data
  const passo = Math.max(1, Math.ceil(n / cabem));
  const rotX = serie.map((x, i) => ((i % passo === 0 || i === n - 1) && !(i !== n - 1 && n - 1 - i < passo / 2) ? `<span style="left:${X(i)}%">${G.dataCurta(x.data)}</span>` : '')).join('');
  const validos = ys.filter((v) => v !== null);
  const resumo = validos.length ? `${M.nome} por dia, de ${G.dataCurta(serie[0].data)} a ${G.dataCurta(serie[n - 1].data)}. Maior valor ${M.fmt(Math.max(...validos))}, menor ${M.fmt(Math.min(...validos))}. Use as setas para ver cada dia.` : 'Sem dados no período.';
  el.innerHTML = `<div class="gl">
    <div class="gl-y" aria-hidden="true">${grades.map((g) => `<span style="bottom:${g * 100}%">${M.eixo(max * g)}</span>`).join('')}</div>
    <div class="gl-area" tabindex="0" role="img" aria-label="${esc(resumo)}">
      <div class="gl-grade" aria-hidden="true">${grades.map((g) => `<i style="bottom:${g * 100}%"></i>`).join('')}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="gl-preench" d="${area}"/><path class="gl-traco" d="${d}" vector-effect="non-scaling-stroke"/></svg>
      <i class="gl-mira" hidden></i><i class="gl-ponto" hidden></i>
      <div class="gl-dica" hidden></div>
    </div>
    <div class="gl-x" aria-hidden="true">${rotX}</div>
  </div><p class="sr" aria-live="polite" data-gl-fala></p>`;
  const a = el.querySelector('.gl-area'); const mira = a.querySelector('.gl-mira'); const ponto = a.querySelector('.gl-ponto'); const dica = a.querySelector('.gl-dica'); const fala = el.querySelector('[data-gl-fala]');
  let atual = -1;
  const mostrar = (i, teclado) => {
    i = Math.max(0, Math.min(n - 1, i)); if (i === atual && !teclado) return; atual = i;
    const x = serie[i]; const v = ys[i];
    mira.hidden = false; mira.style.left = `${X(i)}%`;
    ponto.hidden = v === null; if (v !== null) { ponto.style.left = `${X(i)}%`; ponto.style.top = `${Y(v)}%`; }
    dica.hidden = false;
    dica.innerHTML = `<span class="ph-olho">${G.diaLongo(x.data)}</span><b>${M.fmt(v)}</b><small>${cfg.resumoDia ? cfg.resumoDia(x) : `${brl(x.gasto)} · ${nPt(x.cliques)} cliques · ${nPt(x.conversoes)} conv.`}</small>`;
    const dir = X(i) > 62; dica.style.left = dir ? '' : `calc(${X(i)}% + 14px)`; dica.style.right = dir ? `calc(${100 - X(i)}% + 14px)` : '';
    if (teclado) fala.textContent = `${G.diaLongo(x.data)}: ${M.nome} ${M.fmt(v)}`;
  };
  const esconde = () => { mira.hidden = true; ponto.hidden = true; dica.hidden = true; atual = -1; };
  const peloPonteiro = (e) => { const r = a.getBoundingClientRect(); mostrar(Math.round(((e.clientX - r.left) / r.width) * (n - 1))); };
  a.addEventListener('pointermove', peloPonteiro);
  a.addEventListener('pointerdown', peloPonteiro);
  a.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') esconde(); });
  a.addEventListener('blur', esconde);
  a.addEventListener('keydown', (e) => {
    const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (k) { e.preventDefault(); mostrar(atual < 0 ? n - 1 : atual + k, true); } else if (e.key === 'Home') { e.preventDefault(); mostrar(0, true); } else if (e.key === 'End') { e.preventDefault(); mostrar(n - 1, true); } else if (e.key === 'Escape') esconde();
  });
  const svg = a.querySelector('svg');
  if (animar && !G.reduz()) svg.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 900, easing: G.EASE });
  else if (!animar) svg.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
};

// ---------- Funil ----------
G.funil = (k) => {
  const W = [100, 68, 40];
  const etapas = [
    { nome: 'Impressões', v: nPt(k.impressoes), custo: `CPM ${brlOuTraco(k.cpm)}`, dica: 'custo por mil impressões' },
    { nome: 'Cliques', v: nPt(k.cliques), custo: `CPC ${brlOuTraco(k.cpc)}`, dica: 'custo por clique', taxa: `${pct(k.ctr)} de quem viu clicou` },
    { nome: 'Conversões', v: nPt(k.conversoes), custo: `${brlOuTraco(k.custo_conversao)} cada`, dica: 'custo por conversão', taxa: `${pct(k.taxa_conversao)} de quem clicou converteu` },
  ];
  return G.funilEtapas(etapas);
};
// etapas: [{ nome, v (texto), custo (texto à direita), dica, taxa (texto entre etapas) }]
G.funilEtapas = (etapas) => {
  const W = [100, 68, 40];
  return `<ol class="fu">${etapas.map((e, i) => `<li class="fu-etapa" style="--w:${W[i]}%">
      ${e.taxa ? `<p class="fu-taxa"><span aria-hidden="true">↓</span> ${e.taxa}</p>` : ''}
      <div class="fu-barra" data-i="${i}"><b>${e.v}</b></div>
      <p class="fu-rot"><span>${e.nome}</span><span${e.dica ? ` title="${e.dica}"` : ''}>${e.custo || ''}</span></p></li>`).join('')}</ol>`;
};
G.entrarFunil = (el) => {
  if (G.reduz()) return;
  el.querySelectorAll('.fu-barra').forEach((b, i) => b.animate([{ transform: 'scaleX(.2)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 600, delay: 80 + i * 90, easing: G.EASE, fill: 'backwards' }));
};

// ---------- Mapa por estado (contorno real dos estados; malha do IBGE simplificada em /brasil-uf.json) ----------
G.MAPA_MET = {
  gasto: { nome: 'Investimento', val: (r) => r.gasto, fmt: (v) => brl(v) },
  conversoes: { nome: 'Conversões', val: (r) => r.conversoes, fmt: (v) => nPt(v) },
};
G._centros = {};
G.centro = (malha, uf) => {
  if (G._centros[uf]) return G._centros[uf];
  let melhor = null;
  for (const anel of malha.uf[uf].split('M').filter(Boolean)) {
    const pts = anel.replace('Z', '').split('L').map((q) => q.split(',').map(Number));
    let a = 0; let x = 0; let y = 0;
    pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; const k = x0 * y1 - x1 * y0; a += k; x += (x0 + x1) * k; y += (y0 + y1) * k; });
    if (a && (!melhor || Math.abs(a) > melhor[2])) melhor = [x / (3 * a), y / (3 * a), Math.abs(a)];
  }
  return (G._centros[uf] = melhor ? [Math.round(melhor[0]), Math.round(melhor[1])] : null);
};
G.carregarMalha = () => (G._malha ||= fetch('/brasil-uf.json').then((r) => { if (!r.ok) throw new Error('mapa'); return r.json(); }));
// Desenha o mapa em "box". Começa aproximado da área com veiculação (o Nordeste some no Brasil inteiro); um botão alterna.
G.mapaBR = (box, malha, regioes, opc) => {
  // opc: { met, sel, aoEscolher, animar, metricas (padrão: anúncios), base ('gasto' ou 'sessoes'), vazio, textoPerto }
  const MET = opc.metricas || G.MAPA_MET; const base = opc.base || 'gasto';
  let met = opc.met; let sel = opc.sel; let perto = true; let vb = null; let raf = 0;
  const por = Object.fromEntries(regioes.map((r) => [r.uf, r]));
  box.innerHTML = `<div class="ufm"><svg class="ufm-svg" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Mapa do Brasil por estado"></svg><div class="ufm-dica" hidden></div><button type="button" class="btn ghost small ufm-zoom"></button></div>`;
  const svg = box.querySelector('svg'); const dica = box.querySelector('.ufm-dica'); const bz = box.querySelector('.ufm-zoom');
  const inteiro = [0, 0, malha.w, malha.h];
  const alvo = () => {
    // aproxima dos estados que somam 90% do investimento; a cauda (1%, 2%) não estica o quadro até o Brasil inteiro
    const ord = regioes.filter((r) => r[base] > 0 && malha.caixa[r.uf]).sort((x, y) => y[base] - x[base]); const tg = G.soma(ord, base);
    const nucleo = []; let ac = 0; for (const r of ord) { if (ac >= tg * 0.9 && nucleo.length) break; nucleo.push(r); ac += r[base]; }
    const cx = nucleo.map((r) => malha.caixa[r.uf]); if (sel && malha.caixa[sel] && !nucleo.some((r) => r.uf === sel)) cx.push(malha.caixa[sel]); // o escolhido sempre cabe no quadro
    if (!perto || !cx.length) return inteiro;
    let x0 = Math.min(...cx.map((c) => c[0])); let y0 = Math.min(...cx.map((c) => c[1])); let x1 = Math.max(...cx.map((c) => c[2])); let y1 = Math.max(...cx.map((c) => c[3]));
    const pad = Math.max(x1 - x0, y1 - y0) * 0.12 + 36; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    let w = Math.max(x1 - x0, 240); let h = Math.max(y1 - y0, 240); const cxm = (x0 + x1) / 2; const cym = (y0 + y1) / 2;
    if (w > h) h = w; else w = h; // quadro quadrado
    if (w >= malha.w * 0.8) return inteiro;
    // encosta o quadro na borda do mapa (sem faixa de oceano vazio de um lado e corte do outro)
    const x = Math.min(Math.max(cxm - w / 2, 0), malha.w - w); const y = Math.min(Math.max(cym - h / 2, 0), malha.h - h);
    return [x, y, w, h];
  };
  const pintar = () => {
    const M = MET[met]; const max = Math.max(0, ...regioes.map(M.val)); const tot = G.soma(regioes, met) || 1;
    const ordem = Object.keys(malha.uf).sort((x, y) => (x === sel) - (y === sel)); // o escolhido por cima (contorno inteiro visível)
    const pint = (uf) => { const r = por[uf]; const v = r ? M.val(r) : 0; return v > 0 && max ? Math.round(16 + 84 * Math.sqrt(v / max)) : 0; };
    const formas = ordem.map((uf) => {
      const r = por[uf]; const p = pint(uf);
      const rot = `${G.UF_NOME[uf]}: ${r ? `${M.fmt(M.val(r))}, ${nPt((M.val(r) / tot) * 100, 1)}% do total` : (opc.vazio || 'sem anúncios').toLowerCase()}`;
      return `<path class="ufp${p ? '' : ' nada'}${uf === sel ? ' sel' : ''}" data-uf="${uf}" d="${malha.uf[uf]}" style="--p:${p}%"${r ? ` tabindex="0" role="button" aria-pressed="${uf === sel}" aria-label="${rot}"` : ' aria-hidden="true"'}/>`;
    }).join('');
    // estado escolhido: marcador no centro (sem contorno), tamanho fixo na tela em qualquer zoom
    const c = sel && G.centro(malha, sel); const u = vb[2] / (svg.clientWidth || 400);
    const marca = c ? `<g class="ufm-marca" aria-hidden="true"><circle cx="${c[0]}" cy="${c[1]}" r="${(14 * u).toFixed(2)}" class="ufm-halo"/><circle cx="${c[0]}" cy="${c[1]}" r="${(5.5 * u).toFixed(2)}" stroke-width="${(2 * u).toFixed(2)}" class="ufm-ponto"/></g>` : '';
    svg.innerHTML = formas + marca;
    const mudou = alvo().join() !== inteiro.join() || perto === false;
    bz.hidden = !mudou; bz.textContent = perto ? 'Ver o Brasil inteiro' : (opc.textoPerto || 'Aproximar da área com anúncios');
  };
  const irPara = (fim, animar) => {
    cancelAnimationFrame(raf);
    if (!vb || !animar || G.reduz()) { vb = fim; svg.setAttribute('viewBox', vb.join(' ')); pintar(); return; }
    const ini = vb.slice(); const t0 = performance.now(); const D = 560;
    const passo = (t) => {
      const k = Math.min(1, (t - t0) / D); const e = 1 - (1 - k) ** 4;
      vb = ini.map((v, i) => v + (fim[i] - v) * e); svg.setAttribute('viewBox', vb.join(' '));
      if (k < 1) raf = requestAnimationFrame(passo); else pintar();
    };
    raf = requestAnimationFrame(passo);
  };
  const escolher = (uf, focar) => {
    if (!por[uf]) return; const mudou = uf !== sel; sel = uf;
    const novo = alvo(); if (perto && novo.join() !== vb.join()) { irPara(novo, true); opc.aoEscolher(uf); return; } // desliza até o estado
    pintar(); if (mudou && !G.reduz()) svg.querySelector('.ufm-marca')?.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: G.EASE }); opc.aoEscolher(uf); if (focar) svg.querySelector(`[data-uf="${uf}"]`)?.focus(); };
  svg.addEventListener('click', (e) => { const pth = e.target.closest('[data-uf]'); if (pth) escolher(pth.dataset.uf, false); });
  svg.addEventListener('keydown', (e) => { const pth = e.target.closest('[data-uf]'); if (pth && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); escolher(pth.dataset.uf, true); } });
  svg.addEventListener('pointermove', (e) => {
    const pth = e.target.closest('[data-uf]'); if (!pth || e.pointerType !== 'mouse') { dica.hidden = true; return; }
    const r = por[pth.dataset.uf]; const M = MET[met];
    dica.innerHTML = `<span class="ph-olho">${G.UF_NOME[pth.dataset.uf]}</span><b>${r ? M.fmt(M.val(r)) : (opc.vazio || 'Sem anúncios')}</b>`;
    const c = box.getBoundingClientRect(); const x = e.clientX - c.left; const dir = x > c.width * 0.6;
    dica.style.left = dir ? '' : `${x + 14}px`; dica.style.right = dir ? `${c.width - x + 14}px` : ''; dica.style.top = `${e.clientY - c.top + 14}px`; dica.hidden = false;
  });
  svg.addEventListener('pointerleave', () => { dica.hidden = true; });
  bz.addEventListener('click', () => { perto = !perto; irPara(alvo(), true); });
  irPara(alvo(), false);
  if (opc.animar && !G.reduz()) svg.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: G.EASE });
  return { metrica: (m) => { met = m; pintar(); }, escolher: (uf) => escolher(uf, false) };
};
// cfg (opcional): { metricas, fonte (ex.: 'no Meta'), detalhe(r) -> [[rótulo, valor], ...] }
G.mapaLado = (regioes, met, sel, cfg = {}) => {
  const M = (cfg.metricas || G.MAPA_MET)[met]; const r = regioes.find((x) => x.uf === sel);
  const det = cfg.detalhe || ((x) => [['Investimento', brl(x.gasto)], ['Conversões', nPt(x.conversoes)], ['Custo/conv.', brlOuTraco(G.cpa(x))], ['Cliques', nPt(x.cliques)]]);
  const tot = G.soma(regioes, met) || 1;
  const rank = [...regioes].sort((a, b) => M.val(b) - M.val(a)).slice(0, 5);
  const topo = rank.length ? M.val(rank[0]) || 1 : 1;
  return `${r ? `<div class="uf-det"><span class="ph-olho">${esc(G.UF_NOME[r.uf] || r.uf)}</span>
      <b>${M.fmt(M.val(r))}</b><small>${nPt((M.val(r) / tot) * 100, 1)}% do total ${cfg.fonte || 'no Meta'}</small>
      <dl>${det(r).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>` : ''}
    <ol class="uf-rank">${rank.map((x) => `<li${x.uf === sel ? ' class="sel"' : ''}><button type="button" data-uf="${x.uf}"><span>${esc(G.UF_NOME[x.uf] || x.uf)}</span><b>${nPt((M.val(x) / tot) * 100)}%</b><i style="transform:scaleX(${M.val(x) / topo})"></i></button></li>`).join('')}</ol>`;
};

// ---------- Melhores horários (dia × hora) ----------
G.ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro
G.melhorFaixa = (horarios, largura = 3) => {
  const m = {}; horarios.forEach((h) => { m[`${h.dia}-${h.hora}`] = h; });
  const totConv = G.soma(horarios, 'conversoes'); const minimo = Math.max(3, totConv * 0.04);
  let melhor = null;
  for (const dia of G.ORDEM_DIAS) for (let h = 0; h <= 24 - largura; h++) {
    let gasto = 0; let conv = 0; for (let k = 0; k < largura; k++) { const c = m[`${dia}-${h + k}`]; if (c) { gasto += c.gasto; conv += c.conversoes; } }
    if (conv >= minimo && gasto > 0) { const cpa = gasto / conv; if (!melhor || cpa < melhor.cpa) melhor = { dia, de: h, ate: h + largura, cpa, conv, gasto }; }
  }
  return melhor;
};
G.calor = (horarios, met) => {
  const m = {}; horarios.forEach((h) => { m[`${h.dia}-${h.hora}`] = h; });
  const val = (c) => (!c ? null : met === 'custo' ? (c.conversoes ? c.gasto / c.conversoes : null) : c.conversoes || null);
  const vals = horarios.map(val).filter((v) => v !== null);
  const max = Math.max(0, ...vals); const min = Math.min(...vals);
  const inten = (v) => { if (v === null) return 0; if (met === 'custo') { const r = max - min || 1; return Math.round(18 + 82 * ((max - v) / r)); } return Math.round(14 + 86 * Math.sqrt(v / (max || 1))); };
  const cab = `<span></span>${Array.from({ length: 24 }, (_, h) => `<span>${h % 3 === 0 ? `${h}h` : ''}</span>`).join('')}`;
  const linhas = G.ORDEM_DIAS.map((dia) => `<span class="hc-dia">${G.DIA_CURTO[dia]}</span>${Array.from({ length: 24 }, (_, h) => { const p = inten(val(m[`${dia}-${h}`])); return `<i data-d="${dia}" data-h="${h}" style="--p:${p}%"${p ? (p > 62 ? ' class="forte"' : '') : ' class="nada"'}></i>`; }).join('')}`).join('');
  return `<div class="hc-grade" role="img" aria-label="Conversões do Meta por dia da semana e hora">${cab}${linhas}<div class="hc-dica" hidden></div></div>`;
};
G.ligarCalor = (el, horarios) => {
  const grade = el.querySelector('.hc-grade'); const dica = grade.querySelector('.hc-dica');
  const m = {}; horarios.forEach((h) => { m[`${h.dia}-${h.hora}`] = h; });
  const mostra = (alvo) => {
    if (!alvo || alvo.tagName !== 'I') { dica.hidden = true; return; }
    const c = m[`${alvo.dataset.d}-${alvo.dataset.h}`]; const h = Number(alvo.dataset.h);
    dica.innerHTML = `<span class="ph-olho">${G.DIA[alvo.dataset.d]}, ${h}h às ${h + 1}h</span><b>${nPt(c ? c.conversoes : 0)} ${c && c.conversoes === 1 ? 'conversão' : 'conversões'}</b><small>${c ? `${brl(c.gasto)} investidos · ${c.conversoes ? `${brl(c.gasto / c.conversoes)} cada` : 'sem conversão'}` : 'sem veiculação'}</small>`;
    dica.hidden = false;
    const g = grade.getBoundingClientRect(); const r = alvo.getBoundingClientRect();
    const x = r.left - g.left + grade.scrollLeft + r.width / 2; const dir = x > g.width * 0.6;
    dica.style.left = dir ? '' : `${x + 10}px`; dica.style.right = dir ? `${g.width - x + 10}px` : '';
    dica.style.top = `${r.top - g.top + r.height + 6}px`;
  };
  grade.addEventListener('pointerover', (e) => mostra(e.target));
  grade.addEventListener('pointerdown', (e) => mostra(e.target));
  grade.addEventListener('pointerleave', () => { dica.hidden = true; });
};
G.entrarCalor = (el) => {
  if (G.reduz()) return;
  el.querySelectorAll('.hc-grade i').forEach((c) => c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: Number(c.dataset.h) * 14, easing: 'ease-out', fill: 'backwards' }));
};

// ---------- Quem converte (idade × gênero) ----------
G.publico = (pub) => {
  const faixa = (f, g) => pub.find((x) => x.idade === f && x.genero === g) || { gasto: 0, cliques: 0, conversoes: 0 };
  const linhas = G.FAIXAS.map((f) => ({ f, m: faixa(f, 'female'), h: faixa(f, 'male') })).filter((l) => l.m.gasto || l.h.gasto || l.m.conversoes || l.h.conversoes);
  const max = Math.max(1, ...linhas.flatMap((l) => [l.m.conversoes, l.h.conversoes]));
  return `<div class="pb-leg"><span><i class="m"></i>Mulheres</span><span><i class="h"></i>Homens</span><span class="pb-leg-cpa">Custo/conv.</span></div>
    <ul class="pb">${linhas.map((l) => { const cpa = G.cpa({ gasto: l.m.gasto + l.h.gasto, conversoes: l.m.conversoes + l.h.conversoes });
      return `<li><span class="pb-faixa">${G.faixaTxt(l.f)}</span>
        <div class="pb-barras"><div><i class="m" style="transform:scaleX(${l.m.conversoes / max})"></i><b>${nPt(l.m.conversoes)}</b></div><div><i class="h" style="transform:scaleX(${l.h.conversoes / max})"></i><b>${nPt(l.h.conversoes)}</b></div></div>
        <span class="pb-cpa">${brlOuTraco(cpa)}</span></li>`; }).join('')}</ul>`;
};
G.entrarBarras = (el, sel) => {
  if (G.reduz()) return;
  el.querySelectorAll(sel).forEach((b, i) => { const fim = b.style.transform || 'scaleX(1)'; b.animate([{ transform: 'scaleX(0)' }, { transform: fim }], { duration: 620, delay: 60 + i * 30, easing: G.EASE, fill: 'backwards' }); });
};

// ---------- Destaques: frases calculadas a partir dos números (sem nada inventado) ----------
G.ANTERIOR = { last_7d: 'nos 7 dias anteriores', last_14d: 'nos 14 dias anteriores', last_30d: 'nos 30 dias anteriores', this_month: 'no período anterior', last_month: 'no mês anterior a ele' };
G.destaques = (d) => {
  const out = []; const t = d.total;
  // 1. tendência das conversões
  const ant = d.anterior && d.anterior.total;
  if (ant && ant.conversoes && t.conversoes !== null) {
    const p = ((t.conversoes - ant.conversoes) / ant.conversoes) * 100;
    if (Math.abs(p) >= 1) out.push({ olho: 'Tendência', valor: `${p > 0 ? '+' : '−'}${nPt(Math.abs(p))}%`, bom: p > 0, texto: `${p > 0 ? 'mais' : 'menos'} conversões que ${G.ANTERIOR[d.periodo] || 'no período anterior'} (${nPt(t.conversoes)} contra ${nPt(ant.conversoes)}).` });
  }
  // 2. campanha mais eficiente
  const comConv = (d.campanhas || []).filter((c) => c.conversoes >= 3 && c.custo_conversao);
  if (comConv.length >= 2 && t.custo_conversao) {
    const b = comConv.reduce((a, c) => (c.custo_conversao < a.custo_conversao ? c : a));
    const p = ((t.custo_conversao - b.custo_conversao) / t.custo_conversao) * 100;
    if (p >= 5) out.push({ olho: 'Campanha', valor: brl(b.custo_conversao), texto: `por conversão em “${esc(b.nome)}”, ${nPt(p)}% abaixo da média da conta.` });
  }
  // 3. melhor faixa de horário
  const f = d.horarios && d.horarios.length ? G.melhorFaixa(d.horarios) : null;
  if (f) out.push({ olho: 'Horário', valor: brl(f.cpa), texto: `por conversão: ${G.DIA[f.dia].toLowerCase()}, das ${f.de}h às ${f.ate}h, é a faixa mais barata no Meta.` });
  // 4. público que mais converte
  if (d.publico && d.publico.length) {
    const totC = G.soma(d.publico, 'conversoes');
    const top = d.publico.reduce((a, x) => (x.conversoes > a.conversoes ? x : a));
    if (totC && top.conversoes) out.push({ olho: 'Público', valor: `${nPt((top.conversoes / totC) * 100)}%`, texto: `das conversões do Meta vêm de ${top.genero === 'female' ? 'mulheres' : 'homens'} de ${G.faixaTxt(top.idade)} anos, a ${brl(top.gasto / top.conversoes)} cada.` });
  }
  // 5. plataforma mais barata
  const m = d.plataformas.meta; const g = d.plataformas.google;
  if (m.custo_conversao && g.custo_conversao) {
    const [bar, car] = m.custo_conversao <= g.custo_conversao ? [['Meta', m], ['Google', g]] : [['Google', g], ['Meta', m]];
    const p = ((car[1].custo_conversao - bar[1].custo_conversao) / car[1].custo_conversao) * 100;
    if (p >= 5) out.push({ olho: 'Plataformas', valor: `${nPt(p)}%`, texto: `mais barato converter no ${bar[0]} do que no ${car[0]} (${brl(bar[1].custo_conversao)} contra ${brl(car[1].custo_conversao)}).` });
  }
  // 6. concentração por estado
  if (d.regioes && d.regioes.length) {
    const tot = G.soma(d.regioes, 'gasto'); const top = d.regioes.reduce((a, x) => (x.gasto > a.gasto ? x : a));
    if (tot) out.push({ olho: 'Região', valor: `${nPt((top.gasto / tot) * 100)}%`, texto: `do investimento no Meta ficou em ${G.UF_NOME[top.uf] || top.uf}.` });
  }
  return out.slice(0, 4);
};
