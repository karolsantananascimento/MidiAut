// Teste do dashboard v2 (série diária, período anterior, estado, horário, público) com Meta e Google simulados.
// Rodar: node test/dashboard.js
const D = require('../dashboard');
const C = require('../campanhas');
const G = require('../googleads');
const X = D.extras;

let falhas = 0; let n = 0;
const ok = (cond, nome) => { n++; if (cond) console.log('  ✓', nome); else { falhas++; console.log('  ✗', nome); } };
const igual = (a, b, nome) => ok(JSON.stringify(a) === JSON.stringify(b), `${nome}${JSON.stringify(a) === JSON.stringify(b) ? '' : ` (veio ${JSON.stringify(a)}, esperado ${JSON.stringify(b)})`}`);

// ---------- Funções puras ----------
console.log('Intervalos');
igual(X.intervalo('last_7d', '2026-12-01'), { ini: '2026-11-24', fim: '2026-11-30', dias: 7, anterior: { ini: '2026-11-17', fim: '2026-11-23' } }, '7 dias termina ontem; anterior são os 7 antes');
igual(X.intervalo('last_30d', '2026-03-01'), { ini: '2026-01-30', fim: '2026-02-28', dias: 30, anterior: { ini: '2025-12-31', fim: '2026-01-29' } }, '30 dias atravessando fevereiro');
igual(X.intervalo('this_month', '2026-12-15'), { ini: '2026-12-01', fim: '2026-12-15', dias: 15, anterior: { ini: '2026-11-16', fim: '2026-11-30' } }, 'este mês inclui hoje; anterior de mesmo tamanho');
igual(X.intervalo('last_month', '2026-03-10'), { ini: '2026-02-01', fim: '2026-02-28', dias: 28, anterior: { ini: '2026-01-04', fim: '2026-01-31' } }, 'mês passado (fevereiro)');
igual(X.intervalo('last_7d', '2026-01-01').anterior, { ini: '2025-12-18', fim: '2025-12-24' }, 'virada de ano');
ok(X.hojeSP(new Date('2026-12-01T02:30:00Z')) === '2026-11-30', '23h30 em São Paulo ainda é o dia anterior');

console.log('Estados');
igual(['Pernambuco', 'São Paulo (state)', 'Sao Paulo', 'Federal District', 'Distrito Federal', 'Ceara', 'State of Paraíba', 'Mato Grosso', 'Mato Grosso do Sul', 'Lisboa', '', null].map(X.ufDeRegiao),
  ['PE', 'SP', 'SP', 'DF', 'DF', 'CE', 'PB', 'MT', 'MS', null, null, null], 'nomes do Meta viram sigla; fora do Brasil fica de fora');

console.log('Montagem');
const iv = X.intervalo('last_7d', '2026-12-01');
const sm = [{ data: '2026-11-24', gasto: 10, impressoes: 100, cliques: 5, conversoes: 1 }, { data: '2026-11-26', gasto: 20, impressoes: 200, cliques: 8, conversoes: 2 }];
const sg = [{ data: '2026-11-24', gasto: 5, impressoes: 50, cliques: 2, conversoes: 0.5 }];
const m = D.extras.montarExtras({ intervalo: iv, ativas: ['meta', 'google'], meta: { serie: sm, anterior: { gasto: 30, impressoes: 300, cliques: 10, conversoes: 2 } }, google: { serie: sg, anterior: { gasto: 10, impressoes: 100, cliques: 5, conversoes: 2 } } });
ok(m.serie.length === 7, 'série tem todos os 7 dias (dias sem dado viram zero)');
igual(m.serie[0], { data: '2026-11-24', gasto: 15, impressoes: 150, cliques: 7, conversoes: 1.5 }, 'Meta + Google somados no mesmo dia');
igual(m.serie[1], { data: '2026-11-25', gasto: 0, impressoes: 0, cliques: 0, conversoes: 0 }, 'dia sem veiculação = zero');
igual([m.anterior.total.gasto, m.anterior.total.conversoes, m.anterior.total.custo_conversao], [40, 4, 10], 'anterior soma as duas plataformas');
const so = D.extras.montarExtras({ intervalo: iv, ativas: ['meta', 'google'], meta: { serie: sm, anterior: { gasto: 1, impressoes: 1, cliques: 1, conversoes: 1 } }, google: {} });
ok(!so.serie && !so.anterior, 'se o Google está no total mas não mandou série/anterior, nada de comparação pela metade');
const soMeta = D.extras.montarExtras({ intervalo: iv, ativas: ['meta'], meta: { serie: sm, regioes: [{ uf: 'PE' }] }, google: {} });
ok(soMeta.serie && soMeta.regioes && !soMeta.anterior, 'só Meta ativo: série e estados entram; anterior ausente fica de fora');
const semMeta = D.extras.montarExtras({ intervalo: iv, ativas: ['google'], meta: { regioes: [{ uf: 'PE' }] }, google: { serie: sg } });
ok(!semMeta.regioes && semMeta.serie, 'Meta fora do total: estados/horários/público do Meta não entram');

// ---------- Meta e Google simulados (formato das APIs) ----------
const chamadas = [];
const j = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const acoes = (lead) => [{ action_type: 'lead', value: String(lead) }, { action_type: 'offsite_conversion.fb_pixel_lead', value: String(lead) }, { action_type: 'link_click', value: '99' }];
global.fetch = async (url, init = {}) => {
  const u = new URL(String(url)); chamadas.push(u);
  if (u.hostname === 'oauth2.googleapis.com') return j({ access_token: 'tk', expires_in: 3600 });
  if (u.hostname === 'googleads.googleapis.com') {
    const q = JSON.parse(init.body).query;
    if (/segments\.date,/.test(q)) return j({ results: [{ segments: { date: '2026-11-24' }, metrics: { costMicros: '12500000', impressions: '400', clicks: '30', conversions: 2.5 } }, { segments: { date: '2026-11-25' }, metrics: { costMicros: '7500000', impressions: '200', clicks: '10', conversions: 1 } }] });
    if (/BETWEEN '2026-11-17' AND '2026-11-23'/.test(q)) return j({ results: [{ metrics: { costMicros: '15000000', impressions: '500', clicks: '35', conversions: 3 } }] });
    return j({ error: { message: 'consulta inesperada' } }, 400);
  }
  const p = u.searchParams; const br = p.get('breakdowns');
  if (br === 'region') return j({ data: [{ region: 'Pernambuco', spend: '80.5', impressions: '9000', clicks: '300', actions: acoes(12) }, { region: 'Paraíba', spend: '10', impressions: '900', clicks: '20', actions: acoes(1) }, { region: 'Unknown', spend: '1', impressions: '10', clicks: '0' }] });
  if (br === 'age,gender') return j({ data: [{ age: '25-34', gender: 'female', spend: '40', impressions: '4000', clicks: '150', actions: acoes(8) }, { age: '25-34', gender: 'unknown', spend: '2', impressions: '100', clicks: '2' }, { age: '13-17', gender: 'male', spend: '1', impressions: '10', clicks: '0' }] });
  if (br === 'hourly_stats_aggregated_by_advertiser_time_zone') {
    return j({ data: [
      { date_start: '2026-11-24', hourly_stats_aggregated_by_advertiser_time_zone: '20:00:00 - 20:59:59', spend: '5', impressions: '400', clicks: '12', actions: acoes(3) },
      { date_start: '2026-12-01', hourly_stats_aggregated_by_advertiser_time_zone: '20:00:00 - 20:59:59', spend: '3', impressions: '200', clicks: '6', actions: acoes(1) },
      { date_start: '2026-11-25', hourly_stats_aggregated_by_advertiser_time_zone: '09:00:00 - 09:59:59', spend: '2', impressions: '100', clicks: '3' },
    ], paging: { next: 'https://graph.facebook.com/v21.0/act_1/insights?after=X' } });
  }
  if (p.get('time_range')) return j({ data: [{ spend: '70', impressions: '8000', clicks: '250', actions: acoes(9) }] });
  if (p.get('time_increment') === '1') return j({ data: [{ date_start: '2026-11-24', spend: '50', impressions: '5000', clicks: '180', actions: acoes(7) }, { date_start: '2026-11-25', spend: '41.5', impressions: '4910', clicks: '140', actions: acoes(6) }] });
  if (u.searchParams.get('after') === 'X') return j({ data: [] });
  return j({ error: { message: 'chamada inesperada' } }, 400);
};

(async () => {
  console.log('Meta (Graph API simulado)');
  const mx = await C.extrasDashboard({ token: 't', conta: 'act_1' }, { periodo: 'last_7d', iv });
  igual(mx.serie, [{ data: '2026-11-24', gasto: 50, impressoes: 5000, cliques: 180, conversoes: 7 }, { data: '2026-11-25', gasto: 41.5, impressoes: 4910, cliques: 140, conversoes: 6 }], 'série diária (lead e lead do pixel não contam em dobro)');
  igual(mx.anterior, { gasto: 70, impressoes: 8000, cliques: 250, conversoes: 9 }, 'período anterior pelas datas');
  igual(mx.regioes.map((r) => [r.uf, r.gasto, r.conversoes]), [['PE', 80.5, 12], ['PB', 10, 1]], 'estados com sigla; "Unknown" fica de fora');
  igual(mx.publico, [{ idade: '25-34', genero: 'female', gasto: 40, impressoes: 4000, cliques: 150, conversoes: 8 }], 'público: só faixas 18+ e gênero informado');
  igual(mx.horarios, [{ dia: 2, hora: 20, gasto: 8, cliques: 18, conversoes: 4 }, { dia: 3, hora: 9, gasto: 2, cliques: 3, conversoes: 0 }], 'horários somados por dia da semana (24/11 e 01/12 são terças, às 20h)');
  const tr = chamadas.find((u) => u.searchParams.get('time_range'));
  igual(JSON.parse(tr.searchParams.get('time_range')), { since: '2026-11-17', until: '2026-11-23' }, 'time_range do anterior enviado certo');
  ok(chamadas.filter((u) => u.hostname === 'graph.facebook.com').every((u) => !u.searchParams.get('access_token')), 'token nunca vai na URL');
  ok(chamadas.filter((u) => u.hostname === 'graph.facebook.com').every((u) => !u.searchParams.get('level') || u.searchParams.get('level') === 'account'), 'tudo no nível da conta');

  console.log('Google Ads (API simulada)');
  const gctx = { devToken: 'd', clientId: 'c', clientSecret: 's', refresh: 'r', customer: '1234567890' };
  const gx = await G.extrasDashboard(gctx, { periodo: 'LAST_7_DAYS', iv });
  igual(gx.serie, [{ data: '2026-11-24', gasto: 12.5, impressoes: 400, cliques: 30, conversoes: 2.5 }, { data: '2026-11-25', gasto: 7.5, impressoes: 200, cliques: 10, conversoes: 1 }], 'série diária (micros viram reais)');
  igual(gx.anterior, { gasto: 15, impressoes: 500, cliques: 35, conversoes: 3 }, 'período anterior pelas datas');
  const ruim = await G.extrasDashboard(gctx, { periodo: 'LAST_7_DAYS', iv: { anterior: { ini: "2026-11-17' OR 1=1 --", fim: '2026-11-23' } } });
  ok(!ruim.anterior && ruim.serie, 'data malformada não chega na GAQL (anterior fica de fora, série segue)');

  console.log('Google Analytics (Data API simulada)');
  const GA = require('../ga4');
  const pedidos = [];
  const antesGa = global.fetch;
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com')) return j({ access_token: 'ga', expires_in: 3600 });
    if (!u.includes('analyticsdata.googleapis.com')) return antesGa(url, init);
    const c = JSON.parse(init.body); pedidos.push(c);
    const dim = (c.dimensions || []).map((x) => x.name).join(',');
    const lin = (dims, mets) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: mets.map((value) => ({ value: String(value) })) });
    if (!dim && c.dateRanges[0].startDate === '15daysAgo') return j({ rows: [lin([], [800, 600, 400, 20, 0.5, 80, 400])] });
    if (!dim) return j({ rows: [lin([], [1000, 700, 500, 40, 0.6, 90, 600])] });
    if (dim === 'date') return j({ rows: [lin(['20261124'], [140, 5]), lin(['20261125'], [160, 6])] });
    if (dim === 'sessionSourceMedium') return j({ rows: [lin(['google / organic'], [500, 20, 0.7])] });
    if (dim === 'pagePath') return j({ rows: [lin(['/'], [900, 600])] });
    if (dim === 'region') return j({ rows: [lin(['Pernambuco'], [800, 35]), lin(['State of Sao Paulo'], [50, 1]), lin(['(not set)'], [10, 0])] });
    if (dim === 'city,region') return j({ rows: [lin(['Recife', 'Pernambuco'], [600, 25]), lin(['(not set)', '(not set)'], [30, 0])] });
    if (dim === 'deviceCategory') return j({ rows: [lin(['mobile'], [700, 25]), lin(['desktop'], [300, 15])] });
    return j({ error: { message: 'inesperado' } }, 400);
  };
  const ga = await GA.resumo({ propriedade: '123', refresh: 'r', clientId: 'c', clientSecret: 's' }, 7);
  igual(ga.totais, { sessoes: 1000, usuarios: 700, novos: 500, conversoes: 40, engajamento: 0.6, duracao: 90, engajadas: 600 }, 'totais com sessões engajadas');
  igual(ga.anterior.sessoes, 800, 'anterior: 8 dias antes do período atual (15 a 8 dias atrás)');
  const pa = pedidos.find((c) => c.dateRanges[0].startDate === '15daysAgo');
  ok(pa && pa.dateRanges[0].endDate === '8daysAgo', 'intervalo do anterior tem o mesmo tamanho (8 dias)');
  igual(ga.regioes, [{ uf: 'PE', sessoes: 800, conversoes: 35 }, { uf: 'SP', sessoes: 50, conversoes: 1 }], 'estados viram sigla; "(not set)" sai');
  igual(ga.cidades, [{ cidade: 'Recife', uf: 'PE', sessoes: 600, conversoes: 25 }], 'cidades com UF; "(not set)" sai');
  igual(ga.dispositivos.map((x) => x.tipo), ['mobile', 'desktop'], 'dispositivos');
  ok(pedidos.filter((c) => ['region', 'city'].includes(c.dimensions?.[0]?.name)).every((c) => c.dimensionFilter?.filter?.stringFilter?.value === 'BR'), 'estado e cidade filtrados no Brasil');
  const gaSimulado = global.fetch; // falha parcial: dispositivos com erro de cota, o resto chega
  global.fetch = async (url, init = {}) => (String(url).includes('analyticsdata') && /deviceCategory/.test(init.body) ? j({ error: { message: 'cota' } }, 429) : gaSimulado(url, init));
  const gaParcial = await GA.resumo({ propriedade: '123', refresh: 'r', clientId: 'c', clientSecret: 's' }, 7);
  ok(!gaParcial.dispositivos && gaParcial.regioes && gaParcial.totais.sessoes === 1000, 'dispositivos falhou sozinho; o resto veio');
  global.fetch = antesGa;

  console.log('Falha parcial');
  const antes = global.fetch;
  global.fetch = async (url, init) => (/breakdowns=region/.test(String(url)) ? j({ error: { message: 'sem permissão' } }, 400) : antes(url, init));
  const parcial = await C.extrasDashboard({ token: 't', conta: 'act_1' }, { periodo: 'last_7d', iv });
  ok(!parcial.regioes && parcial.serie && parcial.publico, 'estado falhou sozinho; o resto veio');
  global.fetch = antes;

  console.log(`\n${n - falhas}/${n} ok`);
  process.exit(falhas ? 1 : 0);
})();
