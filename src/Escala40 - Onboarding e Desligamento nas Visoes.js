/* =====================================================================
 * Onboarding e desligamento nas visões (04/12/2026)
 * - Dia de onboarding = todos os blocos de trabalho do dia marcados como onboarding (onb) na escala publicada.
 *   Nesses dias a pessoa não está no atendimento: sai da Aderência e não conta como agente escalado
 *   (Visão do Dia e Visão do Mês). Presença e Controle de Logados (chamadas internas) não mudam.
 * - Visão do Mês respeita o desligamento, como a Visão do Dia: a partir da data de desligamento a pessoa não conta.
 * Envoltórios: este arquivo é carregado por último, por fora dos envoltórios existentes.
 * ===================================================================== */
function diaOnb_(x) {
  if (!x) return false;
  if (x[4] === 'Onboarding') return true;
  return blocosOnb_(x[3]);
}
function blocosOnb_(b) { return Array.isArray(b) && b.length > 0 && b.every(function (k) { return k && k[3] === 'onb'; }); }
/** email -> { dia (número): true } com os dias de onboarding do mês, pela escala publicada. */
function onbDoMes_(mes) {
  const r = {};
  tabela_('Escalas').linhas.forEach(function (l) {
    if (l.mes !== mes) return;
    let a = null; try { a = JSON.parse(l.atuacao_publicada || '{}'); } catch (e) { return; }
    if (!a || !a.d) return;
    const dias = String(l.dias_publicados || '');
    Object.keys(a.d).forEach(function (d) { if (dias.charAt(+d - 1) === 'T' && diaOnb_(a.d[d])) (r[l.email] = r[l.email] || {})[+d] = true; });
  });
  return r;
}

(function () {
  /* Visão do Dia: onboarding sai dos escalados (sit ONB) */
  if (typeof apiVisaoDia === 'function') {
    const _vd = apiVisaoDia;
    apiVisaoDia = function (token, data, rascunho) {
      const r = _vd.apply(this, arguments);
      if (token === 'interno' || rascunho || !r || !r.itens) return r;
      r.itens.forEach(function (o) { if (o.sit === 'T' && blocosOnb_(o.blocos)) { o.sit = 'ONB'; o.onb = true; } });
      return r;
    };
  }
  /* Visão do Mês: O = onboarding, X = desligado (a partir da data de desligamento) */
  if (typeof apiVisaoMes === 'function') {
    const _vm = apiVisaoMes;
    apiVisaoMes = function (token, mes) {
      const r = _vm.apply(this, arguments);
      if (token === 'interno' || !r || !r.pessoas) return r;
      const M = r.mes || mes, onb = onbDoMes_(M), pessoas = [];
      r.pessoas.forEach(function (p) {
        let s = String(p.s || '').split('');
        const o = onb[p.email];
        if (o) s = s.map(function (c, i) { return c === 'T' && o[i + 1] ? 'O' : c; });
        let dl = ''; try { dl = String(desligDe_(p.email) || '').slice(0, 10); } catch (e) { dl = ''; }
        if (dl) s = s.map(function (c, i) { return (M + '-' + ('0' + (i + 1)).slice(-2)) >= dl ? 'X' : c; });
        const sj = s.join('');
        if (sj && /^X+$/.test(sj)) return; /* desligado antes do mês: fora da lista */
        pessoas.push(Object.assign({}, p, { s: sj }));
      });
      return Object.assign({}, r, { pessoas: pessoas });
    };
  }
  /* Aderência: dias de onboarding entram como SEM (a tela já ignora SEM) */
  if (typeof apiAderencia === 'function') {
    const _ad = apiAderencia;
    apiAderencia = function () {
      const r = _ad.apply(this, arguments);
      if (!r || !r.dias) return r;
      const cache = {};
      Object.keys(r.dias).forEach(function (em) {
        const dd = r.dias[em] || {};
        Object.keys(dd).forEach(function (data) {
          const x = dd[data]; if (!x || x.s !== 'T') return;
          const mes = data.slice(0, 7); if (!cache[mes]) cache[mes] = onbDoMes_(mes);
          const o = cache[mes][em]; if (o && o[+data.slice(8)]) { x.s = 'SEM'; x.onb = true; }
        });
      });
      return r;
    };
  }
})();


/* 06/12/2026: datas (aaaa-mm-dd) de todos os feriados ativos, trabalhados ou não — usadas na regra da semana com feriado da gestão */
function feriadosTodos_() {
  if (MEMO_.__ferTodos) return MEMO_.__ferTodos;
  const l = [];
  try { tabela_('Feriados').linhas.forEach(function (x) { if (String(x.ativo || 'SIM').toUpperCase() === 'NAO') return; const d = x.data instanceof Date ? Utilities.formatDate(x.data, 'America/Fortaleza', 'yyyy-MM-dd') : String(x.data || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) l.push(d); }); } catch (e) { }
  return (MEMO_.__ferTodos = l);
}


/* 07/12/2026: a coordenação dos agentes ativos acompanha o Headcount (junto com a sincronização de cargos). Não mexe em coordenação definida à mão e só troca quando a coordenação existe no painel. */
function hcSincCoord_(d) {
  try {
    const mapa = coordenacoes_(), co = {};
    (d && d.pessoas || []).forEach(function (p) { const e = String(p.email || '').trim().toLowerCase(); if (e && p.coord && !co[e]) co[e] = String(p.coord).trim(); });
    const usr = {}; tabela_('Usuarios').linhas.forEach(function (u) { usr[String(u.email).toLowerCase()] = u; });
    const tp = tabela_('Pessoas'); let n = 0;
    tp.linhas.forEach(function (l) {
      const e = String(l.email || '').trim().toLowerCase(), novo = co[e], antes = String(l.rotulo_coord_headcount || '').trim();
      if (!novo || l.coord_id_manual || l.ativo !== 'SIM' || !usr[e] || usr[e].perfil !== 'AGENTE') return;
      if (normalizar_(novo) === normalizar_(antes) || !mapa['rot:' + normalizar_(novo)]) return;
      atualizarLinha_(tp, l, { rotulo_coord_headcount: novo, atualizado_em: agoraIso_() }); n++;
      log_('sistema', 'HEADCOUNT_COORDENACAO', 'Pessoa', e, e, { coordenacao: antes }, { coordenacao: novo });
    });
    return n;
  } catch (e) { return -1; }
}
(function () {
  if (typeof hcSincCargos_ !== 'function') return;
  const _hc = hcSincCargos_;
  hcSincCargos_ = function (d) { const r = _hc.apply(this, arguments); try { hcSincCoord_(d); } catch (e) { } return r; };
})();


/* 10/12/2026: pausas acompanham a escala depois de uma troca. Para cada data: dia de trabalho = pausas pela regra do painel
 * (mantém as que já estavam dentro do 0800); folga = sem pausas. Grava na escala publicada e no rascunho. */
function pausasRecalcular_(email, datas) {
  const e = String(email || '').toLowerCase(), meses = {}; let n = 0;
  (datas || []).forEach(function (d) { if (d) (meses[String(d).slice(0, 7)] = meses[String(d).slice(0, 7)] || []).push(+String(d).slice(8, 10)); });
  const tp = tabela_('Escalas');
  tp.linhas.forEach(function (l) {
    if (String(l.email).toLowerCase() !== e || !meses[l.mes]) return;
    const campos = {}; [['atuacao_publicada', 'dias_publicados'], ['atuacao', 'dias']].forEach(function (par) {
      let a; try { a = JSON.parse(l[par[0]] || '{}'); } catch (x) { return; } if (!a.d) return; a.pz = a.pz || {}; let mudou = false;
      const dias = String(l[par[1]] || l.dias_publicados || '');
      meses[l.mes].forEach(function (dia) {
        const k = String(dia), antes = (a.pz[k] || []).join(' ');
        const novo = (dias.charAt(dia - 1) === 'T' && a.d[k]) ? (solPausasDia_(a.d[k], a.pz[k] || []) || []) : [];
        if (novo.join(' ') !== antes) { if (novo.length) a.pz[k] = novo; else delete a.pz[k]; mudou = true; }
      });
      if (mudou) campos[par[0]] = JSON.stringify(a);
    });
    if (Object.keys(campos).length) { atualizarLinha_(tp, l, campos); n++; }
  });
  return n;
}
(function () {
  if (typeof trocaDecidir_ !== 'function') return;
  const _td = trocaDecidir_;
  trocaDecidir_ = function (ctx, id) {
    const r = _td.apply(this, arguments);
    try { const l = tabela_('Trocas').linhas.filter(function (x) { return x.troca_id === id; })[0];
      if (l && l.status === 'APROVADA') [l.solicitante, l.colega].forEach(function (e) { if (e) pausasRecalcular_(e, [l.data_solicitante, l.data_colega]); }); } catch (e) { }
    return r;
  };
})();


/* 11/12/2026: nas trocas, recusa só quando a própria troca deixa alguém com mais de 5 dias de trabalho seguidos
 * (uma sequência que já existia antes não barra a troca). */
function seguidosTroca_(emailA, emailB, dA, dB) {
  const meses = {}, mot = [];
  [dA, dB].forEach(function (d) { if (!d) return; const x = new Date(d + 'T12:00:00Z'); [-1, 0, 1].forEach(function (k) { meses[Utilities.formatDate(new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + k, 1)), 'UTC', 'yyyy-MM')] = true; }); });
  const pub = {}; tabela_('Escalas').linhas.forEach(function (l) { if (meses[l.mes]) pub[String(l.email).toLowerCase() + '|' + l.mes] = String(l.dias_publicados || ''); });
  const nomes = {}; tabela_('Pessoas').linhas.forEach(function (p) { const pn = String(p.nome || p.email).split(' ')[0].toLowerCase(); nomes[String(p.email).toLowerCase()] = pn.charAt(0).toUpperCase() + pn.slice(1); });
  const mais = function (iso, n) { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return Utilities.formatDate(x, 'UTC', 'yyyy-MM-dd'); };
  const br = function (iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); };
  [[emailA, dA, dB], [emailB, dB, dA]].forEach(function (p) {
    const e = String(p[0] || '').toLowerCase(); if (!e || !p[2]) return;
    const st = function (iso) { if (iso === p[1]) return 'F'; if (iso === p[2]) return 'T'; return (pub[e + '|' + iso.slice(0, 7)] || '').charAt(+iso.slice(8) - 1); };
    let ini = p[2], fim = p[2], n = 1;
    while (n < 40 && st(mais(ini, -1)) === 'T') { ini = mais(ini, -1); n++; }
    while (n < 40 && st(mais(fim, 1)) === 'T') { fim = mais(fim, 1); n++; }
    if (n > 5) mot.push((nomes[e] || e) + ': com a troca, ficaria ' + n + ' dias de trabalho seguidos (de ' + br(ini) + ' a ' + br(fim) + '). O máximo é 5.');
  });
  return mot;
}
(function () {
  const envolver = function (f) { return function (a, b, dA, dB) { const r = f.apply(this, arguments); try { if (r && Array.isArray(r.motivos)) { seguidosTroca_(a, b, dA, dB).forEach(function (m) { if (r.motivos.indexOf(m) < 0) r.motivos.push(m); }); if (r.motivos.length) r.ok = false; } } catch (e) { } return r; }; };
  if (typeof previaTroca_ === 'function') previaTroca_ = envolver(previaTroca_);
  if (typeof previaTrocaVirada_ === 'function') previaTrocaVirada_ = envolver(previaTrocaVirada_);
})();
