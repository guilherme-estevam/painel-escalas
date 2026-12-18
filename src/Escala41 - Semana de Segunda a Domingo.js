/* ==========================================================================
 * 18/12/2026: a partir da semana de 04/01/2027 a semana do painel vai de SEGUNDA a DOMINGO
 * (orientação do Ministério do Trabalho para o revezamento de escalas). Até 03/01/2027 continua
 * de domingo a sábado, para não mudar novembro e dezembro.
 * O domingo 03/01/2027 fica sozinho entre as duas regras: é uma semana de 1 dia, que não entra
 * na conta de folgas da semana (só nos dias seguidos).
 * Todo cálculo de início de semana do painel usa estas funções.
 * ========================================================================== */
const SEMANA_SEG_DESDE = '2027-01-04';

/* sem Utilities: a mesma função também roda na tela (vai junto com o validador no Index) */
function isoSemana_(x) { return x instanceof Date ? x.toISOString().slice(0, 10) : String(x || '').slice(0, 10); }

/** Quantos dias se passaram desde o início da semana (0 = primeiro dia da semana). */
function diasDesdeInicioSemana_(x) {
  const iso = isoSemana_(x), wd = new Date(iso + 'T12:00:00Z').getUTCDay();
  return iso >= SEMANA_SEG_DESDE ? (wd + 6) % 7 : wd;
}

/** Data (aaaa-mm-dd) do primeiro dia da semana que contém x. */
function inicioSemanaIso_(x) {
  const d = new Date(isoSemana_(x) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - diasDesdeInicioSemana_(d));
  return d.toISOString().slice(0, 10);
}

/** Semanas (listas de datas aaaa-mm-dd) que tocam o mês, já com a troca de regra em 04/01/2027. */
function semanasDoMes_(a, m) {
  const pad = function (n) { return ('0' + n).slice(-2); };
  const ini = a + '-' + pad(m) + '-01', fim = new Date(Date.UTC(a, m, 0, 12)).toISOString().slice(0, 10), ultima = inicioSemanaIso_(fim);
  const x = new Date(inicioSemanaIso_(ini) + 'T12:00:00Z'), out = [];
  let chave = '';
  for (let i = 0; i < 50; i++) {
    const ix = x.toISOString().slice(0, 10), k = inicioSemanaIso_(ix);
    if (ix > fim && k !== ultima) break;
    if (k !== chave) { out.push([]); chave = k; }
    out[out.length - 1].push(ix);
    x.setUTCDate(x.getUTCDate() + 1);
  }
  return out;
}

/** 18/12/2026: nome de quem publica nos avisos de publicação: os dois primeiros nomes, sem "de/da/do" (ex.: Maria Souza). */
function nomePublicador_(n) {
  const p = nomeCurto_(n).split(/\s+/).filter(function (x) { return x && !/^(de|da|do|dos|das|e)$/i.test(x); });
  return p.slice(0, 2).join(' ');
}
