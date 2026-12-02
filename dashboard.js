// Dashboard de KPIs (pacote BI + relatórios): junta o desempenho do Meta e do Google numa visão só.
// Funções puras: recebem as linhas já lidas das plataformas e devolvem totais, KPIs por plataforma e por campanha.

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const arred = (v, c = 2) => (v === null ? null : Math.round(v * 10 ** c) / 10 ** c);

// Eventos do Meta que contam como conversão. Os tipos de um mesmo grupo se sobrepõem (a mesma compra aparece em mais de um),
// então dentro do grupo vale o maior valor e os grupos são somados.
const GRUPOS_META = [
  ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'],
  ['lead', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead_grouped'],
  ['onsite_conversion.messaging_conversation_started_7d'],
  ['complete_registration', 'offsite_conversion.fb_pixel_complete_registration'],
];
function conversoesMeta(actions) {
  const por = new Map((Array.isArray(actions) ? actions : []).map((a) => [a.action_type, num(a.value)]));
  return GRUPOS_META.reduce((t, g) => t + Math.max(0, ...g.map((k) => por.get(k) || 0)), 0);
}

const deMeta = (rows) => (rows || []).map((r) => ({
  plataforma: 'meta', id: String(r.campaign_id || r.ad_id || ''), nome: r.campaign_name || r.ad_name || 'Sem nome',
  gasto: num(r.spend), impressoes: num(r.impressions), cliques: num(r.clicks), conversoes: conversoesMeta(r.actions),
}));
const deGoogle = (rows) => (rows || []).map((r) => ({
  plataforma: 'google', id: String(r.id || ''), nome: r.nome || 'Sem nome',
  gasto: num(r.gasto_brl), impressoes: num(r.impressoes), cliques: num(r.cliques), conversoes: num(r.conversoes),
}));

function kpis(lista) {
  const t = lista.reduce((a, x) => ({ gasto: a.gasto + x.gasto, impressoes: a.impressoes + x.impressoes, cliques: a.cliques + x.cliques, conversoes: a.conversoes + x.conversoes }), { gasto: 0, impressoes: 0, cliques: 0, conversoes: 0 });
  return {
    gasto: arred(t.gasto), impressoes: t.impressoes, cliques: t.cliques, conversoes: arred(t.conversoes, 1),
    ctr: t.impressoes ? arred((t.cliques / t.impressoes) * 100) : null,           // % de quem viu e clicou
    cpc: t.cliques ? arred(t.gasto / t.cliques) : null,                            // custo por clique
    cpm: t.impressoes ? arred((t.gasto / t.impressoes) * 1000) : null,             // custo por mil impressões
    taxa_conversao: t.cliques ? arred((t.conversoes / t.cliques) * 100) : null,   // % dos cliques que viram conversão
    custo_conversao: t.conversoes ? arred(t.gasto / t.conversoes) : null,          // custo por conversão
  };
}

function montar({ meta = [], google = [] } = {}) {
  const m = deMeta(meta); const g = deGoogle(google); const todas = [...m, ...g];
  return {
    total: kpis(todas),
    plataformas: { meta: kpis(m), google: kpis(g) },
    campanhas: todas.map((x) => ({ plataforma: x.plataforma, id: x.id, nome: x.nome, ...kpis([x]) })).sort((a, b) => b.gasto - a.gasto).slice(0, 50),
  };
}

// período aceito no painel -> nome em cada plataforma
const PERIODOS = {
  last_7d: { meta: 'last_7d', google: 'LAST_7_DAYS', nome: 'Últimos 7 dias' },
  last_14d: { meta: 'last_14d', google: 'LAST_14_DAYS', nome: 'Últimos 14 dias' },
  last_30d: { meta: 'last_30d', google: 'LAST_30_DAYS', nome: 'Últimos 30 dias' },
  this_month: { meta: 'this_month', google: 'THIS_MONTH', nome: 'Este mês' },
  last_month: { meta: 'last_month', google: 'LAST_MONTH', nome: 'Mês passado' },
};

module.exports = { montar, kpis, conversoesMeta, PERIODOS };

// ---------- Extras do dashboard v2 (série diária, período anterior, estado, horário, público) ----------
// Tudo opcional: o que não vier (ou vier de só uma das plataformas ativas) fica de fora e o bloco some no painel.
const FUSO = 'America/Sao_Paulo';
const iso = (d) => d.toISOString().slice(0, 10);
const somaDias = (s, n) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const hojeSP = (agora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

// Datas do período (como as plataformas entendem o preset) e do período anterior de mesmo tamanho.
// Aproximação: usa o fuso de São Paulo; a conta de anúncios pode estar em outro fuso (diferença de horas, não de dias inteiros).
function intervalo(periodo, hoje = hojeSP()) {
  const ontem = somaDias(hoje, -1); let ini; let fim;
  if (periodo === 'last_14d') { fim = ontem; ini = somaDias(fim, -13); }
  else if (periodo === 'last_30d') { fim = ontem; ini = somaDias(fim, -29); }
  else if (periodo === 'this_month') { fim = hoje; ini = `${hoje.slice(0, 8)}01`; }
  else if (periodo === 'last_month') { fim = somaDias(`${hoje.slice(0, 8)}01`, -1); ini = `${fim.slice(0, 8)}01`; }
  else { fim = ontem; ini = somaDias(fim, -6); } // last_7d
  const dias = Math.round((Date.parse(fim) - Date.parse(ini)) / 864e5) + 1;
  return { ini, fim, dias, anterior: { ini: somaDias(ini, -dias), fim: somaDias(ini, -1) } };
}
const listaDias = (ini, fim) => { const out = []; for (let d = ini; d <= fim && out.length < 400; d = somaDias(d, 1)) out.push(d); return out; };

// Nome de estado como o Meta devolve no breakdown "region" (às vezes em inglês, com "(state)") -> sigla
const UF_POR_NOME = { acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE', 'distrito federal': 'DF', 'federal district': 'DF',
  'espirito santo': 'ES', goias: 'GO', maranhao: 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'minas gerais': 'MG', para: 'PA', paraiba: 'PB',
  parana: 'PR', pernambuco: 'PE', piaui: 'PI', 'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO' };
function ufDeRegiao(nome) {
  const n = String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\((state|estado)\)/g, '').replace(/^(state of|estado d[eoa]s?)\s+/, '').replace(/\s+/g, ' ').trim();
  return UF_POR_NOME[n] || null;
}

const linhaMeta = (r) => ({ gasto: num(r.spend), impressoes: num(r.impressions), cliques: num(r.clicks), conversoes: conversoesMeta(r.actions) });
const somar = (a, b) => ({ gasto: a.gasto + b.gasto, impressoes: a.impressoes + b.impressoes, cliques: a.cliques + b.cliques, conversoes: a.conversoes + b.conversoes });
const ZERO = { gasto: 0, impressoes: 0, cliques: 0, conversoes: 0 };
const arredLinha = (x) => ({ ...x, gasto: arred(x.gasto), conversoes: arred(x.conversoes, 1) });

const regioesMeta = (rows) => {
  const por = new Map();
  for (const r of rows || []) { const uf = ufDeRegiao(r.region); if (uf) por.set(uf, somar(por.get(uf) || ZERO, linhaMeta(r))); }
  return [...por].map(([uf, x]) => ({ uf, ...arredLinha(x) })).sort((a, b) => b.gasto - a.gasto);
};
const FAIXAS = ['18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
const publicoMeta = (rows) => (rows || []).filter((r) => FAIXAS.includes(r.age) && ['female', 'male'].includes(r.gender))
  .map((r) => ({ idade: r.age, genero: r.gender, ...arredLinha(linhaMeta(r)) }));
// linhas por dia + hora (fuso da conta) -> 7 × 24 células por dia da semana
function horariosMeta(rows) {
  const cel = new Map();
  for (const r of rows || []) {
    const h = parseInt(String(r.hourly_stats_aggregated_by_advertiser_time_zone || '').slice(0, 2), 10);
    if (!DATA_OK.test(String(r.date_start)) || !(h >= 0 && h <= 23)) continue;
    const dia = new Date(`${r.date_start}T12:00:00Z`).getUTCDay(); const k = `${dia}-${h}`;
    cel.set(k, somar(cel.get(k) || ZERO, linhaMeta(r)));
  }
  return [...cel].map(([k, x]) => { const [dia, hora] = k.split('-').map(Number); return { dia, hora, gasto: arred(x.gasto), cliques: x.cliques, conversoes: arred(x.conversoes, 1) }; })
    .sort((a, b) => a.dia - b.dia || a.hora - b.hora);
}

// ativas: plataformas que entraram no total do período (leitura principal deu certo).
// meta/google: { serie: [{ data, gasto, impressoes, cliques, conversoes }], anterior: { gasto, ... }, regioes, publico, horarios } (já convertidos)
function montarExtras({ intervalo: iv, ativas = [], meta = {}, google = {} }) {
  const por = { meta, google }; const out = {};
  const todas = (campo) => ativas.length > 0 && ativas.every((p) => por[p] && por[p][campo]);
  if (todas('anterior')) out.anterior = { total: kpis(ativas.map((p) => por[p].anterior)) };
  if (todas('serie')) {
    const dia = new Map(listaDias(iv.ini, iv.fim).map((d) => [d, { ...ZERO }]));
    for (const p of ativas) for (const x of por[p].serie) if (dia.has(x.data)) dia.set(x.data, somar(dia.get(x.data), x));
    out.serie = [...dia].map(([data, x]) => ({ data, ...arredLinha(x) }));
  }
  if (ativas.includes('meta')) for (const k of ['regioes', 'publico', 'horarios']) if (meta[k] && meta[k].length) out[k] = meta[k];
  return out;
}

module.exports.extras = { intervalo, hojeSP, listaDias, ufDeRegiao, linhaMeta, regioesMeta, publicoMeta, horariosMeta, montarExtras, DATA_OK };
