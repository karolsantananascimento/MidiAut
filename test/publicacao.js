// Teste de publicação: confere se a branch pode ir para o ar sem quebrar a página inicial, o cadastro e o painel.
// Não precisa de banco nem de chaves. Compara com a main (git) quando ela estiver disponível.
// Rodar: node test/publicacao.js   (ou: npm run test:publicacao)
// Falha (✗) = algo que quebra ou vaza para o ar. Aviso (!) = conferir antes de publicar, mas não bloqueia.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
const PUB = path.join(RAIZ, 'public');
let n = 0; let falhas = 0; const avisos = [];
const ok = (c, nome) => { n++; if (c) console.log('  ✓', nome); else { falhas++; console.log('  ✗', nome); } };
const aviso = (txt) => { avisos.push(txt); console.log('  !', txt); };
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const git = (...args) => { try { return execFileSync('git', args, { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const BASE_GIT = ['origin/main', 'main'].find((r) => git('rev-parse', '--verify', '--quiet', r) !== null);
const naMain = (rel) => (BASE_GIT ? git('show', `${BASE_GIT}:${rel}`) : null);

const PAGINAS = { landing: 'public/midiaut.html', cadastro: 'public/cadastro.html', assinante: 'public/assinante.html' };
const html = Object.fromEntries(Object.entries(PAGINAS).map(([k, f]) => [k, ler(f)]));
const server = ler('server.js');
// Rotas que o server.js atende sem arquivo em public/
const ROTAS = new Set(['/', '/cadastro', '/entrar', '/assinante', '/blog', '/llms.txt', '/.well-known/ard.json', '/health']);

// Tira comentários HTML para não contar o que está comentado
const semComentarios = (h) => h.replace(/<!--[\s\S]*?-->/g, '');

// ---------- 1. Sintaxe dos scripts ----------
console.log('Sintaxe dos scripts');
const scripts = [...fs.readdirSync(PUB).filter((f) => f.endsWith('.js')).map((f) => `public/${f}`),
  ...fs.readdirSync(RAIZ).filter((f) => f.endsWith('.js')), 'public/sw.js'];
for (const f of [...new Set(scripts)]) {
  let erro = null;
  try { execFileSync(process.execPath, ['--check', path.join(RAIZ, f)], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { erro = String(e.stderr || e.message).split('\n').find((l) => /Error/.test(l)); }
  if (erro) ok(false, `${f}: ${erro}`);
}
ok(true, `${[...new Set(scripts)].length} arquivos .js sem erro de sintaxe`);
for (const f of ['public/brasil-uf.json', 'public/manifest.webmanifest']) {
  let valido = true; try { JSON.parse(ler(f)); } catch { valido = false; }
  ok(valido, `${f} é JSON válido`);
}

// ---------- 2. Arquivos referenciados existem ----------
console.log('Arquivos referenciados');
const existeLocal = (url) => {
  const p = url.split(/[?#]/)[0];
  if (ROTAS.has(p) || p.startsWith('/blog/')) return true;
  // sem extensão e fora de /.well-known: o app.get('*') do server.js abre o painel (ex.: /sistema)
  if (!/\.[a-z0-9]{2,5}$/i.test(p) && !p.startsWith('/.well-known/')) return true;
  const arq = path.join(PUB, decodeURIComponent(p));
  return arq.startsWith(PUB) && fs.existsSync(arq) && fs.statSync(arq).isFile();
};
const refs = (texto) => [
  ...[...texto.matchAll(/\s(?:src|href|poster)="(\/[^"/][^"]*|\/)"/g)].map((m) => m[1].replace(/&amp;/g, '&')),
  ...[...texto.matchAll(/url\(\s*["']?(\/[^"')]+)["']?\s*\)/g)].map((m) => m[1]),
  ...[...texto.matchAll(/fetch\(\s*['"`](\/[^'"`$]+)['"`]/g)].map((m) => m[1]),
].filter((u) => !u.startsWith('//') && !u.startsWith('/api/'));
const fontes = { ...Object.fromEntries(Object.values(PAGINAS).map((f) => [f, ler(f)])) };
for (const f of fs.readdirSync(PUB).filter((x) => /\.(css|js)$/.test(x))) fontes[`public/${f}`] = ler(`public/${f}`);
let totalRefs = 0;
for (const [f, texto] of Object.entries(fontes)) {
  for (const u of new Set(refs(texto))) { totalRefs++; if (!existeLocal(u)) ok(false, `${f} aponta para ${u}, que não existe`); }
}
ok(true, `${totalRefs} referências locais conferidas (HTML, CSS e JS)`);
const sw = ler('public/sw.js');
const basico = JSON.parse((sw.match(/BASICO\s*=\s*(\[[^\]]*\])/) || [, '[]'])[1].replace(/'/g, '"'));
ok(basico.length > 0 && basico.every(existeLocal), 'arquivos que o service worker guarda na instalação existem (senão ele não instala)');

// ---------- 3. Âncoras ----------
console.log('Âncoras da página inicial');
const landing = semComentarios(html.landing);
const ids = new Set([...landing.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const ancoras = new Set([...landing.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]));
const quebradas = [...ancoras].filter((a) => !ids.has(a));
ok(quebradas.length === 0, `todos os links #âncora levam a uma seção${quebradas.length ? ` (quebrados: ${quebradas.join(', ')})` : ''}`);
const idsRepetidos = [...landing.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]).filter((id, i, a) => a.indexOf(id) !== i);
ok(idsRepetidos.length === 0, `nenhum id repetido${idsRepetidos.length ? ` (${[...new Set(idsRepetidos)].join(', ')})` : ''}`);
const hrefsMenu = (h) => [...(h.match(/<nav class="menu"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
const menuHoje = hrefsMenu(landing);

// ---------- 4. O que o PR diz que não mudou ----------
console.log('O que não podia mudar');
const links = new Set([...landing.matchAll(/href="(\/(?:cadastro|entrar)[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&')));
for (const l of ['/cadastro?plano=testar', '/cadastro?plano=gratis', '/entrar',
  ...['solo', 'agencia', 'escala'].flatMap((p) => [`/cadastro?plano=assinar&p=${p}`, `/cadastro?plano=testar&p=${p}`])]) ok(links.has(l), `link ${l} continua na página`);
for (const p of ['370', '760', '950']) ok(landing.includes(`R$ ${p}`), `preço R$ ${p} continua na página`);
ok(/\{\{BASE\}\}/.test(html.landing), 'marcador {{BASE}} continua (canonical e redes sociais)');
ok(html.landing.includes('<!--ARTIGOS-->'), 'marcador <!--ARTIGOS--> continua (seção do blog vinda do banco)');
ok(server.includes(`.replace('<!--ARTIGOS-->'`), 'server.js ainda troca o marcador <!--ARTIGOS-->');
for (const [nome, h] of Object.entries(html)) ok(/GTM-PZX4VV6R/.test(h) && /googletagmanager\.com\/ns\.html\?id=GTM-PZX4VV6R/.test(h), `Google Tag Manager (script + noscript) em ${nome}`);
for (const s of ['/origem.js', '/vendas.js', '/pwa.js']) ok(landing.includes(`src="${s}"`), `página inicial carrega ${s}`);
ok(html.cadastro.includes('src="/origem.js"') && html.cadastro.includes('src="/cadastro.js"'), 'cadastro carrega origem.js e cadastro.js');

const mainHtml = naMain(PAGINAS.landing);
if (mainHtml) {
  const linksMain = new Set([...semComentarios(mainHtml).matchAll(/href="(\/(?:cadastro|entrar)[^"]*|#[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')));
  const sumiram = [...linksMain].filter((l) => (l.startsWith('#') ? !ids.has(l.slice(1)) : !links.has(l)));
  ok(sumiram.length === 0, `todo link de cadastro/entrar/âncora da ${BASE_GIT} continua funcionando${sumiram.length ? ` (sumiram: ${sumiram.join(', ')})` : ''}`);
  const menuMain = hrefsMenu(semComentarios(mainHtml));
  ok(menuMain.every((h) => menuHoje.includes(h)), 'menu principal mantém as mesmas âncoras da main');
  const secoesMain = [...mainHtml.matchAll(/<section[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  const secoesSumidas = secoesMain.filter((id) => !ids.has(id));
  if (secoesSumidas.length) aviso(`seção que existia na main não existe mais: ${secoesSumidas.map((s) => `#${s}`).join(', ')} (links de fora para /${secoesSumidas.map((s) => `#${s}`).join(', /')} caem no topo)`);
} else aviso('main não encontrada no git: comparação com a versão no ar foi pulada');

// ---------- 5. SEO ----------
console.log('SEO');
const titulo = (html.landing.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
const descricao = (html.landing.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
ok(titulo.length >= 30 && titulo.length <= 65, `título com ${titulo.length} caracteres (30 a 65)`);
ok(descricao.length >= 70 && descricao.length <= 160, `descrição com ${descricao.length} caracteres (70 a 160)`);
const h1s = [...landing.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
ok(h1s.length === 1, `um único h1 (${h1s.length})`);
ok(/gestão de tráfego pago com IA/i.test(h1s[0] || ''), 'h1 continua com "gestão de tráfego pago com IA"');
ok(/<link rel="canonical" href="\{\{BASE\}\}\/">/.test(html.landing), 'canonical aponta para a home');
ok(/<html[^>]*lang="pt-BR"/.test(html.landing), 'idioma pt-BR declarado');

// ---------- 6. Antes de publicar: depoimentos e numeração ----------
console.log('Depoimentos e numeração das seções');
// cada <section> com o atributo hidden e o seu conteúdo
const secoes = [...landing.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)].map((m) => ({ attrs: m[1], corpo: m[2], escondida: /\shidden(\s|=|$)/.test(m[1]), id: (m[1].match(/\sid="([^"]+)"/) || [])[1] }));
const placeholdersVisiveis = secoes.filter((s) => !s.escondida && /\[PLACEHOLDER/i.test(s.corpo));
const foraDeSecao = semComentarios(landing.replace(/<section\b[^>]*\shidden[\s\S]*?<\/section>/g, '')).match(/\[PLACEHOLDER[^\]]*\]/gi) || [];
ok(placeholdersVisiveis.length === 0 && foraDeSecao.length === 0, `nenhum [PLACEHOLDER] visível no site${foraDeSecao.length ? ` (${foraDeSecao.length} achados)` : ''}`);
const dep = secoes.find((s) => s.id === 'depoimentos');
if (dep?.escondida) aviso('depoimentos seguem escondidos (aguardando 1 depoimento maior + 2 menores, com autorização)');
else if (dep) ok(!/Placeholder/i.test(dep.corpo), 'depoimentos visíveis sem o selo "Placeholder"');
// numeração "NN / Nome" das seções visíveis + o "NN / Blog" que o server.js injeta
const visiveis = secoes.filter((s) => !s.escondida).map((s) => (s.corpo.match(/rotulo-secao">(\d+) \/ ([^<]+)/) || []).slice(1)).filter((x) => x.length);
const blog = server.match(/rotulo-secao">(\d+) \/ (Blog)/);
if (blog) visiveis.push([blog[1], blog[2]]);
const nums = visiveis.map(([num]) => Number(num));
const emSequencia = nums.every((v, i) => i === 0 || v === nums[i - 1] + 1);
ok(emSequencia, `numeração das seções visíveis em sequência: ${visiveis.map(([a, b]) => `${a} ${b}`).join(' · ')}`);

// ---------- 7. Plano em destaque ----------
const planoDestaque = (landing.match(/<article class="plano-cartao destaque">[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1]?.replace(/<[^>]+>/g, '').trim();
ok(!!planoDestaque, `há um plano em destaque${planoDestaque ? `: ${planoDestaque}` : ''}`);
if (planoDestaque) aviso(`confirmar se "${planoDestaque}" é o plano que deve ficar em destaque`);

// ---------- 8. Vídeo ----------
console.log('Vídeo');
const duracaoMp4 = (arq) => { // lê a caixa mvhd do MP4: duração / escala de tempo
  const b = fs.readFileSync(arq); const i = b.indexOf('mvhd'); if (i < 0) return null;
  const v = b[i + 4]; return v === 1 ? Number(b.readBigUInt64BE(i + 28)) / b.readUInt32BE(i + 24) : b.readUInt32BE(i + 20) / b.readUInt32BE(i + 16);
};
const mp4 = path.join(PUB, 'video/demo-midiaut.mp4');
const vtt = ler('public/video/demo-midiaut.pt-BR.vtt').replace(/\r/g, '');
const seg = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
const cues = [...vtt.matchAll(/^((?:\d+:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d+:)?\d{2}:\d{2}\.\d{3})/gm)].map((m) => [seg(m[1]), seg(m[2])]);
const dur = duracaoMp4(mp4);
ok(vtt.startsWith('WEBVTT'), 'legenda começa com WEBVTT');
ok(cues.length > 0 && cues.every(([a, b], i) => b > a && (i === 0 || a >= cues[i - 1][0])), `${cues.length} legendas com tempos válidos e em ordem`);
ok(dur && dur > 30, `vídeo legível (${dur ? `${dur.toFixed(1)} s` : 'sem duração'})`);
ok(dur && cues.length && cues.at(-1)[1] <= dur + 0.5, `legendas terminam dentro do vídeo (última em ${cues.at(-1)?.[1].toFixed(1)} s)`);
const mb = fs.statSync(mp4).size / 1e6;
ok(mb < 15, `vídeo com ${mb.toFixed(1)} MB (limite 15 MB)`);
ok(/preload="(metadata|none)"/.test(landing.match(/<video[^>]*>/)?.[0] || ''), 'vídeo não baixa inteiro ao abrir a página (preload metadata/none)');

// ---------- 9. Cache: arquivos trocados com o mesmo nome ----------
console.log('Cache dos arquivos alterados');
if (BASE_GIT) {
  const alterados = (git('diff', '--name-only', '--diff-filter=M', `${BASE_GIT}...HEAD`, '--', 'public') || '').split('\n').filter(Boolean);
  const cache7d = alterados.filter((f) => /\.(png|jpe?g|webp|svg|ico|mp4|woff2?|ttf)$/i.test(f));
  ok(true, `${alterados.length} arquivos de public/ alterados em relação à ${BASE_GIT}`);
  // arquivo trocado com o mesmo nome só é problema se alguma página ainda o chama sem ?v= (cache de 7 dias no navegador)
  const semVersao = cache7d.filter((f) => {
    const url = f.replace(/^public/, ''); const re = new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\?)`);
    return Object.values(fontes).some((t) => re.test(t));
  });
  ok(semVersao.length === 0, `arquivos trocados com o mesmo nome são chamados com ?v= (quem já visitou recebe a versão nova)${semVersao.length ? ` (sem versão: ${semVersao.join(', ')})` : ''}`);
}

// ---------- Resultado ----------
console.log(`\n${n - falhas}/${n} ok${avisos.length ? `, ${avisos.length} aviso(s) para conferir antes de publicar` : ''}`);
process.exit(falhas ? 1 : 0);
