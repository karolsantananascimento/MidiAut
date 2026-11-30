// Guarda de onde o visitante veio (UTMs, cliques de anúncio, referrer) para o cadastro enviar junto.
// Roda em todas as páginas públicas da MidIAut. Mantém o primeiro toque; um novo anúncio (URL com UTM ou click id) substitui.
(function () {
  var CHAVE = 'mdo_origem';
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid'];
  function ler() { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; } }
  function gravar(o) { try { localStorage.setItem(CHAVE, JSON.stringify(o)); } catch (e) { /* navegação privada */ } }
  try {
    var q = new URLSearchParams(location.search);
    var novo = {}; var achou = false;
    CAMPOS.forEach(function (k) { var v = q.get(k); if (v) { novo[k] = v.slice(0, 200); achou = true; } });
    var atual = ler();
    var ref = document.referrer || '';
    var externo = ref && ref.indexOf(location.hostname) === -1;
    if (achou || !atual) {
      novo.referrer = externo ? ref.slice(0, 200) : (achou && atual ? atual.referrer : '');
      novo.pagina = location.pathname;
      novo.em = Date.now();
      gravar(novo);
    }
  } catch (e) { /* nunca atrapalha a página */ }
  window.MDO_origem = function () { var o = ler() || {}; delete o.em; return o; };
})();
