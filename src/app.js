'use strict';
/* CanalTE Gravacions — calendari (només lectura) de la fulla de planificació
   + marca compartida «Hi hem anat / No hi hem anat» + avís cada matí. */

const C = window.CANALTE_CONFIG;
const D = window.Dades;
const hasApi = typeof window.api !== 'undefined'; // app d'escriptori (Electron)
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const avui = () => D.iso(new Date());
if (hasApi && window.api.emulador) window.CANALTE_EMULADOR = window.api.emulador;
// Només per a proves en local: ?emu=127.0.0.1:8080 fa servir l'emulador de Firestore
if (!hasApi && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  const emu = new URLSearchParams(location.search).get('emu');
  if (emu) window.CANALTE_EMULADOR = { host: emu.split(':')[0], port: +emu.split(':')[1], auth: +emu.split(':')[2] || 0 };
}

// ---------- Estat ----------
function llegirLS(k, def) {
  try {
    const v = localStorage.getItem(k);
    return v == null ? def : JSON.parse(v);
  } catch (_) {
    return def;
  }
}
function guardarLS(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (_) {
    return false;
  }
}
const cfg = Object.assign({ fulla: '', nom: '', alies: '', filtre: 'totes', avisEscriptori: true }, llegirLS('ct-cfg', {}));
const desarCfg = () => guardarLS('ct-cfg', cfg);
let dades = llegirLS('ct-dades', null); // { fulla, gravacions, dies, actualitzat }
let repor = llegirLS('ct-repor', null); // pestanya de reportatges: { fulla, llista, empremta }
if (repor && repor.fulla !== cfg.fulla) repor = null;
if (dades && dades.fulla !== cfg.fulla) dades = null;
let marques = {};
let canvis = {}; // material (CAM) canviat des de l'app
let canvisError = '';
const materialDe = (g) => (canvis[g.id] ? canvis[g.id].material : g.material);
let marquesError = '';
let llegint = false;
let errorFulla = '';
let vista = 'agenda';
const ag = { inici: avui(), dies: 7, buscar: '', meves: !!cfg.agMeves, pendents: false };
let mes = avui().slice(0, 7);
const tau = { mes: avui().slice(0, 7), buscar: '', meves: false };

const gravacions = () => (dades && dades.gravacions) || [];
const notaDia = (dia) => (dades && dades.dies && dades.dies[dia]) || '';
let perDia = {};
function indexar() {
  perDia = {};
  for (const g of gravacions()) (perDia[g.data] = perDia[g.data] || []).push(g);
}
indexar();

// ---------- Utilitats ----------
let toastT;
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.classList.add('visible');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('visible'), 3200);
}
function enllacos(t) {
  return esc(t)
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.length > 40 ? u.slice(0, 37) + '…' : u}</a>`)
    .replace(/(^|[^\d/])((?:\+34 ?)?[6789]\d{2} ?\d{3} ?\d{3})(?!\d)/g, (_, a, n) => `${a}<a href="tel:${n.replace(/ /g, '')}">${n}</a>`);
}
// Color de la columna REPOR (com a la fulla)
function estilTipus(g) {
  const c = D.colorTipus(g);
  return c ? ` style="background:${c};color:${D.textSobre(c)}"` : '';
}
// Observacions: les línies que són una ubicació s'obren al mapa
function obsAmbMapa(g) {
  const u = D.ubicacions(g.observacions, g.lloc);
  return g.observacions
    .split('\n')
    .map((l, i) => {
      if (!u[i]) return enllacos(l);
      if (/https?:\/\//.test(l)) return `${enllacos(l)} <a class="mapa" href="${urlMapa(u[i])}" target="_blank" rel="noopener" title="Obrir al mapa">${ico('lloc')}</a>`;
      return `<a class="mapa" href="${urlMapa(u[i])}" target="_blank" rel="noopener" title="Obrir al mapa">${ico('lloc')} ${esc(l)}</a>`;
    })
    .join('\n');
}
const urlMapa = (lloc) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(lloc);
const horaCurta = (d) => (d ? `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '');
const fa = (ms) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'ara mateix';
  if (m < 60) return `fa ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `fa ${h} h`;
  return new Date(ms).toLocaleString('ca-ES');
};
const esGravacio = (g) => !g.nota;
const meva = (g) => D.esMeva(g, cfg.alies);
function coincideix(g, q) {
  if (!q) return true;
  const txt = D.normal([g.nom, g.lloc, g.grava, g.apuntat, g.tipus, g.material, g.observacions, g.hora].join(' '));
  return D.normal(q)
    .split(' ')
    .every((p) => txt.includes(p));
}
const pendent = (g) => esGravacio(g) && !g.cancellat && !marques[g.id];

// ---------- Llegir la fulla ----------
async function textFulla(id, gid) {
  const url = D.urlCSV(id, gid);
  if (hasApi) return window.api.llegirFulla(url);
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? 'No es troba la fulla.' : 'Google ha respost ' + r.status);
  const t = await r.text();
  if (/^\s*<(!doctype|html)/i.test(t)) throw new Error('No es pot obrir la fulla. Ha d’estar compartida com «Qualsevol persona amb l’enllaç: lector».');
  return t;
}
// manual: l'ha demanat l'usuari · silenci: revisió automàtica (sense rodeta ni missatges si no canvia res)
let llegintSilenci = false;
async function llegirFulla(manual, silenci) {
  if (!cfg.fulla || llegint) return;
  llegint = true;
  llegintSilenci = !!silenci && !!dades;
  if (!llegintSilenci) {
    errorFulla = '';
    $('#btnRefrescar').classList.add('girant');
    pintarEstat();
  }
  let canviat = true;
  try {
    const [t, tr] = await Promise.all([textFulla(cfg.fulla), textFulla(cfg.fulla, C.gidReportatges).catch(() => null)]);
    // Pestanya de reportatges (si no es pot llegir, es queda la que hi havia)
    if (tr) {
      const er = D.hash(tr) + '-' + tr.length;
      if (!repor || repor.empremta !== er) {
        repor = { fulla: cfg.fulla, llista: D.llegirReportatges(D.llegirCSV(tr)), empremta: er };
        guardarLS('ct-repor', repor);
        if (vista === 'repor' || vista === 'agenda') pintar();
      }
    }
    const empremta = D.hash(t) + '-' + t.length;
    if (dades && dades.empremta === empremta) {
      // la fulla no ha canviat: només apuntar l'hora
      canviat = false;
      dades.actualitzat = Date.now();
    } else {
      const r = D.llegirFulla(D.llegirCSV(t));
      if (!r.gravacions.length) throw new Error('La fulla no té cap gravació. És la fulla correcta?');
      const hiHavia = !!dades;
      dades = { fulla: cfg.fulla, gravacions: r.gravacions, dies: r.dies, sincro: r.sincro || '', actualitzat: Date.now(), empremta };
      indexar();
      if (!guardarLS('ct-dades', dades)) {
        // massa gran per guardar-ho tot: guardar des de fa 2 mesos
        const des = D.sumaDies(avui(), -62);
        guardarLS('ct-dades', { ...dades, gravacions: dades.gravacions.filter((g) => g.data >= des) });
      }
      if (hiHavia && !manual) toast('🔄 La fulla ha canviat: calendari actualitzat');
    }
    errorFulla = '';
    if (manual) toast('✅ Fulla actualitzada');
  } catch (e) {
    errorFulla = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    if (/Failed to fetch|NetworkError|Load failed/i.test(errorFulla)) errorFulla = 'Sense connexió: es mostra l’última versió guardada.';
    if (manual) toast('⚠️ ' + errorFulla);
  } finally {
    llegint = false;
    llegintSilenci = false;
    $('#btnRefrescar').classList.remove('girant');
    if (canviat || errorFulla || vista === 'config') pintar();
    else pintarEstat();
  }
}

function pintarEstat() {
  const el = $('#estat');
  el.classList.toggle('error', !!(errorFulla || marquesError || canvisError));
  if (llegint && !llegintSilenci) el.textContent = '⏳ Llegint la fulla…';
  else if (errorFulla) el.textContent = '⚠️ ' + errorFulla + (dades ? ` (dades ${fa(dades.actualitzat)})` : '');
  else if (marquesError) el.textContent = '⚠️ ' + marquesError;
  else if (canvisError) el.textContent = '⚠️ ' + canvisError;
  else if (dades) el.textContent = `Fulla llegida ${fa(dades.actualitzat)} · ${gravacions().filter(esGravacio).length} gravacions`;
  else el.textContent = '';
}

// ---------- Targeta d'una gravació ----------
function blocMarca(g) {
  const m = marques[g.id];
  const qui = m
    ? `<span class="g-qui">${m.estat === 'anat' ? 'Hi hem anat' : 'No hi hem anat'} · <b>${esc(m.nom || '?')}</b> · ${horaCurta(m.quan)}</span>`
    : g.data < avui() && !g.cancellat
    ? '<span class="g-qui pendent">⏳ Encara sense marcar</span>'
    : '';
  return `<div class="g-marca" data-id="${esc(g.id)}">
    <div class="seg">
      <button class="si ${m && m.estat === 'anat' ? 'on' : ''}" data-marca="anat">${ico('si')} Hi hem anat</button>
      <button class="no ${m && m.estat === 'noanat' ? 'on' : ''}" data-marca="noanat">${ico('no')} No hi hem anat</button>
    </div>
    ${qui}
  </div>`;
}
function blocMaterial(g) {
  const c = canvis[g.id];
  const mat = materialDe(g);
  return `${mat ? enllacos(mat) : '<span class="suau">—</span>'} <button class="btn-cam" data-cam="${esc(g.id)}" title="Canviar la CAM">${ico('editar')} Canviar</button>${
    c ? `<small class="canviat">Canviat per ${esc(c.nom || '?')} ${horaCurta(c.quan)} · a la fulla: ${esc(c.original || '—')}</small>` : ''
  }`;
}
// Hora neta per a la targeta: «10:00h» -> 10:00, «16.45» -> 16:45; si no és una hora clara, el text tal qual
function horaTargeta(g) {
  const h = D.horaInici(g.hora);
  if (h == null) return `<span class="g-hora text">${esc(g.hora || '—')}</span>`;
  const hh = `${Math.floor(h / 60)}:${String(h % 60).padStart(2, '0')}`;
  const resta = String(g.hora).replace(/^\D*\d{1,2}(?:\s*[:.,'h]\s*\d{2})?\s*h?\s*/i, '').trim();
  return `<span class="g-hora" title="${esc(g.hora)}">${hh}</span>${resta ? `<span class="g-hora-resta">${esc(resta)}</span>` : ''}`;
}
function targeta(g, ambData) {
  if (g.nota)
    return `<div class="nota">${ico('nota')} ${g.apuntat ? `<b>${esc(g.apuntat)}:</b> ` : ''}${enllacos(g.nom || g.observacions || g.material)}${g.nom && g.observacions ? '\n' + enllacos(g.observacions) : ''}</div>`;
  const m = marques[g.id];
  const camp = (ico, et, v, html) => (v ? `<div class="g-fila"><span class="g-ico" title="${et}">${ico}</span><div><small>${et}</small>${html || enllacos(v)}</div></div>` : '');
  const c = D.colorTipus(g);
  return `<article class="grav ${m ? 'e-' + m.estat : ''} ${g.cancellat ? 'cancel' : ''} ${g.ratllat ? 'ratllat' : ''} ${oberts.has(g.id) ? 'obert' : ''}" data-gid="${esc(g.id)}"${c ? ` style="--tipus:${c}"` : ''}>
    <div class="g-temps">${horaTargeta(g)}</div>
    <div class="g-cos">
      <div class="g-cap">
        ${g.tipus ? `<span class="g-tipus"${estilTipus(g)}>${esc(g.tipus)}</span>` : ''}
        ${g.cancellat && !g.ratllat ? '<span class="g-cancel">CANCEL·LAT</span>' : ''}
        ${m ? `<span class="g-estat ${m.estat}">${m.estat === 'anat' ? '✓ Fet' : '✕ No'}</span>` : ''}
        ${ambData ? `<span class="suau g-data">${esc(D.dataLlarga(g.data))}</span>` : ''}
      </div>
      <div class="g-nom">${enllacos(g.nom || '(sense títol)')}</div>
      <div class="g-meta">
        ${g.grava ? `<span class="pill qui">${ico('grava')} ${esc(g.grava)}</span>` : `<span class="pill qui sense">${ico('grava')} No assignat</span>`}
        ${g.lloc ? `<a class="pill lloc" href="${urlMapa(g.lloc)}" target="_blank" rel="noopener">${ico('lloc')} ${esc(g.lloc)}</a>` : ''}
      </div>
      <div class="g-camps">
        <div class="g-fila"><span class="g-ico" title="Material">${ico('material')}</span><div><small>Material</small>${blocMaterial(g)}</div></div>
        ${camp(ico('obs'), 'Observacions', g.observacions, obsAmbMapa(g))}
        ${camp(ico('apuntat'), 'Apuntat per', g.apuntat)}
      </div>
      ${blocMarca(g)}
    </div>
  </article>`;
}

// ---------- Agenda ----------
function blocDia(dia, llista, mostrarBuit) {
  const nota = notaDia(dia);
  const n = llista.filter(esGravacio).length;
  if (!llista.length && !mostrarBuit) return '';
  const grav = llista.filter(esGravacio);
  const notes = llista.filter((g) => g.nota);
  return `<section class="dia ${dia === avui() ? 'avui' : ''}" data-dia="${dia}">
    <div class="dia-cap"><span class="dc-num">${+dia.slice(8)}</span><div class="dc-txt"><h2>${esc(D.dataLlarga(dia, dia.slice(0, 4) !== avui().slice(0, 4)))}</h2><span class="compte">${n ? (n === 1 ? '1 gravació' : n + ' gravacions') : 'Cap gravació'}</span></div></div>
    ${nota ? `<div class="nota-dia">${ico('dia')} ${enllacos(nota)}</div>` : ''}
    ${notes.map((g) => targeta(g)).join('')}
    ${grav.length ? `<div class="targetes">${grav.map((g) => targeta(g)).join('')}</div>` : `<div class="buit">${dades ? 'No hi ha cap gravació apuntada.' : ''}</div>`}
  </section>`;
}
function pintarTira() {
  const el = $('#agTira');
  if (!el) return;
  const DOW = ['dg', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds'];
  let h = '';
  for (let i = -3; i <= 13; i++) {
    const d = D.sumaDies(ag.inici, i);
    const n = (perDia[d] || []).filter((g) => esGravacio(g) && (!ag.meves || meva(g))).length;
    h += `<button class="td ${d === ag.inici ? 'sel' : ''} ${d === avui() ? 'avui' : ''}" data-tira="${d}">
      <span class="td-dow">${DOW[D.deIso(d).getDay()]}</span><span class="td-num">${+d.slice(8)}</span><span class="td-n">${n ? n : ''}</span></button>`;
  }
  el.innerHTML = h;
  const sel = el.querySelector('.sel');
  if (sel) el.scrollLeft = sel.offsetLeft - el.clientWidth / 2 + sel.clientWidth / 2;
}
function pintarHola() {
  const el = $('#hola');
  if (!el) return;
  const h = new Date().getHours();
  const salut = h < 13 ? 'Bon dia' : h < 20 ? 'Bona tarda' : 'Bona nit';
  const nom = String(cfg.nom || '').split(/\s+/)[0];
  const avuiG = (perDia[avui()] || []).filter((g) => esGravacio(g) && !g.cancellat);
  const meves = cfg.alies ? avuiG.filter(meva).length : 0;
  const perEditar = cfg.alies ? reportatges().filter((r) => r.estat !== 'fet' && meuRepor(r)).length : 0;
  const txtEditar = perEditar ? `<p class="hola-rp" data-vista-anar="repor">${ico('repor')} Tens <b>${perEditar}</b> ${perEditar === 1 ? 'reportatge' : 'reportatges'} per editar ›</p>` : '';
  el.innerHTML = `<div class="hola-txt"><small>${esc(D.dataLlarga(avui()))}</small><h1>${salut}${nom ? ', ' + esc(nom) : ''}</h1>
    <p>${avuiG.length ? `Avui hi ha <b>${avuiG.length}</b> ${avuiG.length === 1 ? 'gravació' : 'gravacions'}${meves ? ` · <b>${meves}</b> ${meves === 1 ? 'és teva' : 'són teves'}` : ''}` : 'Avui no hi ha gravacions apuntades'}</p>${txtEditar}</div>`;
}
// Tema 2: en tocar una gravació es despleguen els detalls
const oberts = new Set();
document.addEventListener('click', (e) => {
  if (!document.body.classList.contains('tema-3') || window.innerWidth > 760) return;
  if (e.target.closest('a, button, input, select, label')) return;
  const t = e.target.closest('.grav');
  if (!t || !t.dataset.gid) return;
  t.classList.toggle('obert');
  if (t.classList.contains('obert')) oberts.add(t.dataset.gid);
  else oberts.delete(t.dataset.gid);
});
document.addEventListener('click', (e) => {
  const v = e.target.closest('[data-vista-anar]');
  if (v) {
    if (v.dataset.vistaAnar === 'repor') {
      rp.filtre = 'actius';
      rp.meus = true;
    }
    mostrarVista(v.dataset.vistaAnar);
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tira]');
  if (b) anarDia(b.dataset.tira);
});
function renderAgenda() {
  pintarTira();
  pintarHola();
  $('#agData').value = ag.inici;
  $('#agMeves').checked = ag.meves;
  const des = D.sumaDies(avui(), -30);
  const pend = gravacions().filter((g) => g.data >= des && g.data < avui() && pendent(g) && (!ag.meves || meva(g)));
  const bp = $('#agPendents');
  bp.innerHTML = ag.pendents ? `${ico('tancar')} Tornar a l’agenda` : `${ico('rellotge')} Sense marcar (${pend.length})`;
  bp.className = 'xip ' + (ag.pendents ? 'actiu' : pend.length ? 'avis' : '');
  bp.classList.toggle('hidden', !ag.pendents && !pend.length);
  const filtre = (g) => (!ag.meves || meva(g) || g.nota) && coincideix(g, ag.buscar);
  let h = '';
  if (!dades) {
    h = `<p class="buit">${cfg.fulla ? '⏳ Carregant la fulla…' : ''}</p>`;
  } else if (ag.buscar || ag.pendents) {
    const llista = ag.pendents ? pend : gravacions().filter((g) => esGravacio(g) && filtre(g));
    const grups = {};
    llista.slice(0, 400).forEach((g) => (grups[g.data] = grups[g.data] || []).push(g));
    const dies = Object.keys(grups).sort();
    h = dies.length
      ? (llista.length > 400 ? '<p class="suau">Es mostren les 400 primeres. Afina la cerca.</p>' : '') + dies.map((d) => blocDia(d, grups[d], true)).join('')
      : `<p class="buit">${ag.pendents ? 'Totes les gravacions dels últims 30 dies estan marcades. 👏' : 'No s’ha trobat res.'}</p>`;
  } else {
    for (let i = 0; i < ag.dies; i++) {
      const d = D.sumaDies(ag.inici, i);
      h += blocDia(d, (perDia[d] || []).filter(filtre), true);
    }
  }
  $('#agLlista').innerHTML = h;
  $('#agMes').parentElement.classList.toggle('hidden', !!(ag.buscar || ag.pendents || !dades));
}
function anarDia(dia) {
  ag.inici = dia;
  ag.dies = 7;
  ag.pendents = false;
  ag.buscar = '';
  $('#agBuscar').value = '';
  mostrarVista('agenda');
  window.scrollTo({ top: 0 });
}

// ---------- Mes ----------
let mesSel = null; // dia triat a la vista Mes (mòbil)
const esMobil = () => window.innerWidth <= 760;
function renderMes() {
  const [y, m] = mes.split('-').map(Number);
  if (!mesSel || mesSel.slice(0, 7) !== mes) mesSel = avui().slice(0, 7) === mes ? avui() : mes + '-01';
  $('#mesTitol').textContent = `${D.NOMS_MES[m - 1]} ${y}`;
  const primer = new Date(y, m - 1, 1);
  const inici = new Date(y, m - 1, 1 - ((primer.getDay() + 6) % 7));
  let h = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'].map((d) => `<div class="c-dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(inici.getFullYear(), inici.getMonth(), inici.getDate() + i);
    if (i === 35 && d.getMonth() !== m - 1) break;
    const dia = D.iso(d);
    const llista = (perDia[dia] || []).filter(esGravacio);
    const color = (g) => (marques[g.id] ? 'p-' + marques[g.id].estat : g.data < avui() && !g.cancellat ? 'p-pendent' : 'p-futur');
    const punt = (g) => `<i class="${color(g)}" style="${color(g) === 'p-futur' ? 'background:var(--blau)' : ''}"></i>`;
    h += `<button class="c-dia ${d.getMonth() !== m - 1 ? 'fora' : ''} ${dia === avui() ? 'avui' : ''} ${dia === mesSel ? 'sel' : ''} ${llista.length ? 'amb' : ''}" data-dia="${dia}">
      <span class="c-num"><b>${d.getDate()}</b>${llista.length ? `<span class="c-n">${llista.length}</span>` : ''}</span>
      ${notaDia(dia) ? `<span class="c-nota" title="${esc(notaDia(dia))}">${esc(notaDia(dia))}</span>` : ''}
      ${llista
        .slice(0, 4)
        .map((g) => `<span class="c-item"${D.colorTipus(g) ? ` style="box-shadow:inset 3px 0 0 ${D.colorTipus(g)};padding-left:5px"` : ''} title="${esc([g.hora, g.nom, g.lloc, g.grava].filter(Boolean).join(' · '))}">${punt(g)}${esc(g.hora ? g.hora + ' ' : '')}${esc(g.nom || g.lloc)}</span>`)
        .join('')}
      ${llista.length > 4 ? `<span class="c-mes">+${llista.length - 4} més</span>` : ''}
      <span class="c-punts">${llista.slice(0, 6).map(punt).join('')}</span>
    </button>`;
  }
  $('#mesGraella').innerHTML = h;
  // Resum del mes
  const delMes = gravacions().filter((g) => g.data.startsWith(mes) && esGravacio(g) && !g.cancellat);
  const anat = delMes.filter((g) => marques[g.id] && marques[g.id].estat === 'anat').length;
  const noanat = delMes.filter((g) => marques[g.id] && marques[g.id].estat === 'noanat').length;
  const pendents = delMes.filter((g) => !marques[g.id] && g.data < avui()).length;
  const xifra = (n, et, cls) => `<div class="mr ${cls}"><b>${n}</b><span>${et}</span></div>`;
  $('#mesResum').innerHTML =
    xifra(delMes.length, delMes.length === 1 ? 'gravació' : 'gravacions', 'total') +
    xifra(anat, 'hi hem anat', 'anat') +
    xifra(noanat, 'no hi hem anat', 'noanat') +
    xifra(pendents, 'sense marcar', 'pendent');
  // Dia triat (mòbil): la llista a sota del calendari
  const ll = perDia[mesSel] || [];
  $('#mesDia').innerHTML = blocDia(mesSel, ll, true) + `<div class="mes-obrir"><button class="btn" data-obrir-dia="${mesSel}">Obrir a l’agenda ›</button></div>`;
}
const moureMes = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${D.pad(d.getMonth() + 1)}`;
};

// ---------- Reportatges ----------
const rp = { filtre: 'actius', buscar: '', meus: !!cfg.rpMeus };
const reportatges = () => (repor && repor.llista) || [];
const meuRepor = (r) => D.esMeva({ grava: r.edita }, cfg.alies);
const MESOS_CURTS = ['gen', 'febr', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];
const ESTAT_RP = { pendent: 'Pendent', edicio: 'En edició', fet: 'Fet' };
function targetaRepor(r) {
  const c = D.colorTipus({ tipus: r.tipus });
  const camp = (icona, et, v, html) => (v ? `<div class="g-fila"><span class="g-ico" title="${et}">${icona}</span><div><small>${et}</small>${html || enllacos(v)}</div></div>` : '');
  const data = r.data ? `${+r.data.slice(8)} ${MESOS_CURTS[+r.data.slice(5, 7) - 1]}` : '';
  const links = [r.youtube && ['YouTube', r.youtube], r.delta && ['Delta.cat', r.delta], r.enllac && ['Enllaç', r.enllac]]
    .filter((x) => x && /^https?:\/\//.test(x[1].trim()))
    .map(([et, u]) => `<a class="pill lloc" href="${esc(u.trim())}" target="_blank" rel="noopener">${et} ↗</a>`)
    .join(' ');
  return `<article class="grav repor rp-${r.estat} ${oberts.has(r.id) ? 'obert' : ''}" data-gid="${esc(r.id)}"${c ? ` style="--tipus:${c}"` : ''}>
    <div class="g-temps"><span class="g-hora rp-data">${data || '—'}</span></div>
    <div class="g-cos">
      <div class="g-cap">
        ${r.tipus ? `<span class="g-tipus"${estilTipus({ tipus: r.tipus })}>${esc(r.tipus)}</span>` : ''}
        <span class="rp-estat ${r.estat}">${ESTAT_RP[r.estat]}</span>
      </div>
      <div class="g-nom">${enllacos(r.nom || '(sense títol)')}</div>
      <div class="g-meta">
        ${r.edita ? `<span class="pill qui">${ico('editar')} ${esc(r.edita)}</span>` : `<span class="pill qui sense">${ico('editar')} No assignat</span>`}
      </div>
      <div class="g-camps">
        ${camp(ico('rellotge'), 'Durada', r.durada)}
        ${camp(ico('obs'), 'Notes', r.notes)}
        ${camp(ico('apuntat'), 'Grafisme', r.grafisme)}
        ${camp(ico('nota'), 'Patrocinis', r.patrocinis)}
        ${links ? `<div class="g-fila"><span class="g-ico">${ico('repor')}</span><div><small>Publicat</small>${links}</div></div>` : ''}
      </div>
    </div>
  </article>`;
}
function grupRepor(titol, llista) {
  if (!llista.length) return '';
  return `<section class="dia"><div class="dia-cap"><div class="dc-txt"><h2>${esc(titol)}</h2><span class="compte">${llista.length === 1 ? '1 reportatge' : llista.length + ' reportatges'}</span></div></div>
    <div class="targetes">${llista.map(targetaRepor).join('')}</div></section>`;
}
function renderRepor() {
  $$('#rpFiltres [data-rp]').forEach((b) => b.classList.toggle('actiu', b.dataset.rp === rp.filtre));
  $('#rpMeus').checked = rp.meus;
  const q = D.normal(rp.buscar);
  const filtra = (r) =>
    (!rp.meus || meuRepor(r)) && (!q || q.split(' ').every((p) => D.normal([r.nom, r.edita, r.tipus, r.notes, r.grafisme, r.dataText].join(' ')).includes(p)));
  const totes = reportatges().filter(filtra);
  if (!repor) {
    $('#rpLlista').innerHTML = `<p class="buit">${cfg.fulla ? '⏳ Carregant els reportatges…' : ''}</p>`;
    return;
  }
  const perData = (a, b) => (b.data || '').localeCompare(a.data || '') || b.fila - a.fila;
  let h = '';
  if (rp.filtre === 'actius' || rp.filtre === 'tots') {
    h += grupRepor('En edició', totes.filter((r) => r.estat === 'edicio'));
    h += grupRepor('Pendents', totes.filter((r) => r.estat === 'pendent'));
  }
  if (rp.filtre === 'fet' || rp.filtre === 'tots') {
    const fets = totes.filter((r) => r.estat === 'fet').sort(perData);
    h += grupRepor('Fets', fets.slice(0, q ? 300 : 150));
    if (fets.length > (q ? 300 : 150)) h += '<p class="buit">Es mostren els més recents. Fes servir el cercador per trobar-ne d’altres.</p>';
  }
  $('#rpLlista').innerHTML = h || `<p class="buit">${rp.filtre === 'actius' ? 'No hi ha cap reportatge per fer. 👏' : 'No s’ha trobat cap reportatge.'}</p>`;
}
$('#rpFiltres').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rp]');
  if (!b) return;
  rp.filtre = b.dataset.rp;
  renderRepor();
});
$('#rpMeus').addEventListener('change', (e) => {
  if (e.target.checked && !cfg.alies) {
    e.target.checked = false;
    toast('Primer posa com surts a la fulla (Configuració)');
    return mostrarVista('config');
  }
  rp.meus = cfg.rpMeus = e.target.checked;
  desarCfg();
  renderRepor();
});
$('#rpBuscar').addEventListener('input', (e) => {
  clearTimeout(buscarT);
  buscarT = setTimeout(() => ((rp.buscar = e.target.value.trim()), renderRepor()), 200);
});

// ---------- Taula ----------
function renderTaula() {
  const [y, m] = tau.mes.split('-').map(Number);
  $('#tauTitol').textContent = `${D.NOMS_MES[m - 1]} ${y}`;
  $('#tauMeves').checked = tau.meves;
  const llista = gravacions().filter((g) => g.data.startsWith(tau.mes) && esGravacio(g) && (!tau.meves || meva(g)) && coincideix(g, tau.buscar));
  let h = `<thead><tr><th>Hora</th><th>Tipus</th><th>Tema</th><th>Lloc</th><th>Grava</th><th>Apuntat per</th><th>Material</th><th>Observacions</th><th>Hi hem anat?</th></tr></thead><tbody>`;
  let dia = '';
  for (const g of llista) {
    if (g.data !== dia) {
      dia = g.data;
      h += `<tr class="cap-dia"><td colspan="9">${esc(D.dataLlarga(dia))}${notaDia(dia) ? ` <small>· ${esc(notaDia(dia))}</small>` : ''}</td></tr>`;
    }
    const mk = marques[g.id];
    h += `<tr class="${g.cancellat ? 'cancel' : ''}">
      <td>${esc(g.hora)}</td><td>${g.tipus ? `<span class="g-tipus"${estilTipus(g)}>${esc(g.tipus)}</span>` : ''}</td><td class="tema">${enllacos(g.nom)}${g.cancellat ? ' <span class="g-cancel">CANCEL·LAT</span>' : ''}</td>
      <td>${esc(g.lloc)}</td><td>${esc(g.grava)}</td><td>${esc(g.apuntat)}</td><td class="mat">${blocMaterial(g)}</td><td class="obs">${obsAmbMapa(g)}</td>
      <td class="anat"><select data-id="${esc(g.id)}" class="${mk ? mk.estat : ''}" aria-label="Hi hem anat?">
        <option value="">—</option><option value="anat" ${mk && mk.estat === 'anat' ? 'selected' : ''}>✅ Sí</option><option value="noanat" ${mk && mk.estat === 'noanat' ? 'selected' : ''}>❌ No</option>
      </select>${mk ? `<small>${esc(mk.nom)} · ${horaCurta(mk.quan)}</small>` : ''}</td></tr>`;
  }
  if (!llista.length) h += `<tr><td colspan="9" class="suau">${dades ? 'No hi ha gravacions.' : '⏳ Carregant…'}</td></tr>`;
  $('#taula').innerHTML = h + '</tbody>';
}

// Demana a l'script de la fulla que hi escrigui ara mateix les marques i les CAM (si està publicat com a servei)
let sincroT = null;
function sincronitzarFulla() {
  const url = dades && dades.sincro;
  if (!url) return;
  clearTimeout(sincroT);
  sincroT = setTimeout(() => fetch(url + '?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store' }).catch(() => {}), 1500);
}

// ---------- Marcar "Hi hem anat" ----------
async function marcar(id, estat) {
  const g = gravacions().find((x) => x.id === id);
  if (!g) return;
  if (!Nuvol.actiu()) return toast('⚠️ No hi ha connexió amb la base compartida');
  if (acces !== 'ok') return toast('⏳ Aquest mòbil encara no està aprovat');
  const abans = marques[id];
  const nou = abans && abans.estat === estat ? null : estat; // tornar a prémer = desmarcar
  if (nou) marques[id] = { estat: nou, nom: cfg.nom, quan: new Date() };
  else delete marques[id];
  pintar();
  try {
    await Nuvol.marcar(g, nou, cfg.nom);
    sincronitzarFulla();
  } catch (e) {
    if (abans) marques[id] = abans;
    else delete marques[id];
    pintar();
    toast('⚠️ No s’ha pogut guardar: ' + ((e && e.code) || e));
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-marca]');
  if (!b) return;
  const id = b.closest('[data-id]').dataset.id;
  if (!cfg.nom) return demanarBenvinguda();
  marcar(id, b.dataset.marca);
});
$('#taula').addEventListener('change', (e) => {
  const s = e.target.closest('select[data-id]');
  if (!s) return;
  const id = s.dataset.id;
  const v = s.value;
  const actual = marques[id] && marques[id].estat;
  if (v === (actual || '')) return;
  marcar(id, v || actual); // buit = desmarcar (prémer el mateix estat)
});

// ---------- Vistes ----------
function mostrarVista(v) {
  vista = v;
  document.body.dataset.vista = v;
  $$('.menu button').forEach((b) => b.classList.toggle('actiu', b.dataset.vista === v));
  $$('.vista').forEach((s) => s.classList.toggle('actiu', s.id === 'v-' + v));
  pintar();
}
function pintar() {
  pintarEstat();
  if (vista === 'agenda') renderAgenda();
  else if (vista === 'mes') renderMes();
  else if (vista === 'taula') renderTaula();
  else if (vista === 'config') renderConfig();
  else if (vista === 'repor') renderRepor();
  else if (vista === 'admin' && typeof Admin !== 'undefined') Admin.render();
}
$('#menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-vista]');
  if (b) mostrarVista(b.dataset.vista);
});
$('#btnRefrescar').addEventListener('click', () => llegirFulla(true));

$('#agAnt').addEventListener('click', () => ((ag.inici = D.sumaDies(ag.inici, -7)), (ag.dies = 7), renderAgenda()));
$('#agSeg').addEventListener('click', () => ((ag.inici = D.sumaDies(ag.inici, 7)), (ag.dies = 7), renderAgenda()));
$('#agAvui').addEventListener('click', () => anarDia(avui()));
$('#agData').addEventListener('change', (e) => e.target.value && anarDia(e.target.value));
$('#agMes').addEventListener('click', () => ((ag.dies += 7), renderAgenda()));
let buscarT;
$('#agBuscar').addEventListener('input', (e) => {
  clearTimeout(buscarT);
  buscarT = setTimeout(() => ((ag.buscar = e.target.value.trim()), (ag.pendents = false), renderAgenda()), 200);
});
$('#agMeves').addEventListener('change', (e) => {
  if (e.target.checked && !cfg.alies) {
    e.target.checked = false;
    toast('Primer posa com surts a la fulla (Configuració)');
    mostrarVista('config');
    $('#cfgAlies').focus();
    return;
  }
  ag.meves = cfg.agMeves = e.target.checked;
  desarCfg();
  renderAgenda();
});
$('#agPendents').addEventListener('click', () => ((ag.pendents = !ag.pendents), renderAgenda()));

$('#mesAnt').addEventListener('click', () => ((mes = moureMes(mes, -1)), renderMes()));
$('#mesSeg').addEventListener('click', () => ((mes = moureMes(mes, 1)), renderMes()));
$('#mesAvui').addEventListener('click', () => ((mes = avui().slice(0, 7)), (mesSel = avui()), renderMes()));
$('#mesGraella').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dia]');
  if (!b) return;
  // Al mòbil, tocar un dia el mostra a sota; a l'ordinador obre l'agenda
  if (esMobil()) {
    mesSel = b.dataset.dia;
    if (mesSel.slice(0, 7) !== mes) mes = mesSel.slice(0, 7);
    renderMes();
  } else anarDia(b.dataset.dia);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-obrir-dia]');
  if (b) anarDia(b.dataset.obrirDia);
});
$('#tauAnt').addEventListener('click', () => ((tau.mes = moureMes(tau.mes, -1)), renderTaula()));
$('#tauSeg').addEventListener('click', () => ((tau.mes = moureMes(tau.mes, 1)), renderTaula()));
$('#tauAvui').addEventListener('click', () => ((tau.mes = avui().slice(0, 7)), renderTaula()));
$('#tauBuscar').addEventListener('input', (e) => {
  clearTimeout(buscarT);
  buscarT = setTimeout(() => ((tau.buscar = e.target.value.trim()), renderTaula()), 200);
});
$('#tauMeves').addEventListener('change', (e) => {
  if (e.target.checked && !cfg.alies) {
    e.target.checked = false;
    toast('Primer posa com surts a la fulla (Configuració)');
    return mostrarVista('config');
  }
  tau.meves = e.target.checked;
  renderTaula();
});

// ---------- Configuració ----------
const enllacInvitacio = () => (cfg.fulla ? C.web + '#fulla=' + cfg.fulla : '');
function renderConfig() {
  if (document.activeElement !== $('#cfgNom')) $('#cfgNom').value = cfg.nom;
  if (document.activeElement !== $('#cfgAlies')) $('#cfgAlies').value = cfg.alies;
  $('#cfgFiltre').value = cfg.filtre;
  $('#cfgInvitacio').value = enllacInvitacio();
  $('#cfgFulla').innerHTML = cfg.fulla
    ? `<p>${errorFulla ? `<span class="error">⚠️ ${esc(errorFulla)}</span>` : '<span class="ok">✅ Connectada</span>'}${dades ? ` · llegida ${fa(dades.actualitzat)} · ${gravacions().filter(esGravacio).length} gravacions` : ''}</p>
       <p class="suau">L’app mira la fulla cada minut mentre està oberta i cada vegada que hi tornes: els canvis surten sols. No hi escriu mai.</p>`
    : '<p class="error">Encara no has posat l’enllaç de la fulla.</p>';
  $('#cfgSenseAlies').textContent = cfg.alies ? '' : '⚠️ Posa com surts a la fulla (a «Tu») per rebre l’avís 1 hora abans.';
  pintarAvisos();
  pintarVersio();
}
$('#cfgNom').addEventListener('change', (e) => {
  cfg.nom = e.target.value.trim();
  desarCfg();
  if (!hasApi && Nuvol.uid()) Nuvol.registrarDispositiu(cfg.nom, cfg.alies).catch(() => {});
  actualitzarSub();
  toast('Desat');
});
$('#cfgAlies').addEventListener('change', (e) => {
  cfg.alies = e.target.value.trim();
  desarCfg();
  if (!hasApi && Nuvol.uid()) Nuvol.registrarDispositiu(cfg.nom, cfg.alies).catch(() => {});
  actualitzarSub();
  toast('Desat');
});
$('#cfgFiltre').addEventListener('change', (e) => {
  if (e.target.value === 'meves' && !cfg.alies) {
    e.target.value = 'totes';
    toast('Primer posa com surts a la fulla (a dalt)');
    return $('#cfgAlies').focus();
  }
  cfg.filtre = e.target.value;
  desarCfg();
  actualitzarSub();
  toast('Desat');
});
$('#cfgCopiar').addEventListener('click', async () => {
  const t = enllacInvitacio();
  try {
    await navigator.clipboard.writeText(t);
  } catch (_) {
    $('#cfgInvitacio').select();
    document.execCommand('copy');
  }
  toast('📋 Enllaç copiat');
});
$('#cfgCanviarFulla').addEventListener('click', () => demanarBenvinguda(true));
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-url-config]');
  if (!a) return;
  e.preventDefault();
  const url = C[a.dataset.urlConfig];
  if (hasApi) window.api.obrirExtern(url);
  else window.open(url, '_blank', 'noopener');
});

async function pintarVersio() {
  const el = $('#cfgVersio');
  if (hasApi) {
    el.textContent = 'Versió ' + (await window.api.versio()) + ' · ordinador';
    pintarActualitzacio(await window.api.actEstat());
  } else el.textContent = window.CT_VERSIO ? 'Versió ' + window.CT_VERSIO + ' · web' : 'Versió web';
}
function pintarActualitzacio(e) {
  const el = $('#cfgAct');
  if (!hasApi || !el) return;
  const t = {
    buscant: '🔎 Buscant actualitzacions…',
    'al-dia': '✅ Tens l’última versió.',
    descarregant: `⬇️ Descarregant la versió nova… ${e.percent || 0}%`,
    llesta: `✅ Versió ${e.versio} llesta.`,
    error: '⚠️ ' + (e.missatge || 'Error'),
  }[e.estat];
  el.innerHTML = `<p class="suau">${esc(t || '')}</p><div class="botons">${
    e.estat === 'llesta' ? '<button class="btn primari" id="actInstallar">Reiniciar i actualitzar</button>' : '<button class="btn" id="actBuscar">Buscar actualitzacions</button>'
  }</div>`;
}
if (hasApi) window.api.onActEstat((e) => vista === 'config' && pintarActualitzacio(e));
document.addEventListener('click', async (e) => {
  if (e.target.id === 'actBuscar') pintarActualitzacio(await window.api.actBuscar());
  if (e.target.id === 'actInstallar') window.api.actInstallar();
});

// ---------- Avisos ----------
// Ordinador: avís de Windows a les 8 si l'app està oberta (o en obrir-la al matí)
const gravacionsDia = (dia, filtre) => (perDia[dia] || []).filter((g) => esGravacio(g) && !g.cancellat && (filtre !== 'meves' || meva(g)));
async function revisarAvisEscriptori() {
  if (!hasApi || cfg.avisEscriptori === false || !cfg.fulla) return;
  const ara = new Date();
  const dia = avui();
  if (ara.getHours() < C.horaAvis || ara.getHours() >= 14) return;
  if (llegirLS('ct-avis-fet', '') === dia) return;
  if (!dades || Date.now() - dades.actualitzat > 30 * 60000) {
    if (!llegint) await llegirFulla();
    if (!dades || Date.now() - dades.actualitzat > 30 * 60000) return; // es tornarà a provar d'aquí a un minut
  }
  guardarLS('ct-avis-fet', dia);
  const llista = gravacionsDia(dia, cfg.filtre);
  if (!llista.length) return;
  const a = D.textAvis(llista, dia);
  window.api.avis(a.titol, a.cos, dia);
}
// Ordinador: avís 1 hora abans de les meves gravacions (si l'app està oberta)
function revisarAvisHora() {
  if (!hasApi || cfg.avisEscriptori === false || !cfg.alies || !dades) return;
  const ara = new Date();
  const dia = avui();
  const minuts = ara.getHours() * 60 + ara.getMinutes();
  const fets = llegirLS('ct-avis-hora', {});
  for (const k of Object.keys(fets)) if (fets[k] !== dia) delete fets[k];
  for (const g of gravacionsDia(dia, 'meves')) {
    const h = D.horaInici(g.hora);
    if (h == null || h - minuts <= 0 || h - minuts > 60 || fets[g.id]) continue;
    fets[g.id] = dia;
    const cos = [g.nom || g.tipus, g.lloc && '📍 ' + g.lloc, materialDe(g) && '🎒 ' + materialDe(g)].filter(Boolean).join('\n');
    window.api.avis(`⏰ D’aquí ${h - minuts >= 55 ? '1 hora' : h - minuts + ' min'}: ${g.hora}`, cos, dia);
  }
  guardarLS('ct-avis-hora', fets);
}
if (hasApi) {
  setInterval(revisarAvisEscriptori, 60 * 1000);
  setInterval(revisarAvisHora, 60 * 1000);
  window.api.onAvisObrir((dia) => anarDia(dia || avui()));
}

// Mòbil: avisos push (els envia GitHub cada matí)
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installada = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const pushPossible = () => !hasApi && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
const pushActiu = () => llegirLS('ct-push', false) && 'Notification' in window && Notification.permission === 'granted';
const idSub = (endpoint) => 's' + D.hash(endpoint) + D.hash(endpoint.split('').reverse().join('')) + endpoint.length;
function bytesB64(b64) {
  const p = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function activarPush() {
  if (esIOS && !installada()) {
    alert('A l’iPhone els avisos només funcionen amb l’app installada:\n\n1. Obre aquesta pàgina amb Safari.\n2. Botó Compartir (quadrat amb fletxa) → «Afegeix a la pantalla d’inici».\n3. Obre l’app des de la icona nova i activa els avisos des d’aquí.');
    return;
  }
  if (!pushPossible()) return alert('Aquest navegador no permet avisos. Fes servir Chrome (Android) o Safari (iPhone, amb l’app installada).');
  if (!Nuvol.actiu()) return toast('⚠️ No hi ha connexió amb la base compartida');
  if (acces !== 'ok') return toast('⏳ Aquest mòbil encara no està aprovat');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return alert('Has de permetre les notificacions per rebre l’avís del matí. Ho pots canviar a la configuració del mòbil (Notificacions → Gravacions).');
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesB64(C.vapidPublica) });
    await Nuvol.guardarSub(idSub(sub.endpoint), sub, cfg);
    guardarLS('ct-push', true);
    reg.showNotification('🔔 Avisos activats', { body: 'Cada matí a les 8 rebràs les gravacions del dia, i 1 hora abans de les teves.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }).catch(() => {});
    toast('🔔 Avisos activats');
  } catch (e) {
    alert('No s’han pogut activar els avisos: ' + ((e && e.message) || e));
  }
  pintarAvisos();
}
async function desactivarPush() {
  guardarLS('ct-push', false);
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await Nuvol.esborrarSub(idSub(sub.endpoint)).catch(() => {});
      await sub.unsubscribe();
    }
  } catch (_) {}
  toast('Avisos desactivats');
  pintarAvisos();
}
async function treurePushLocal() {
  guardarLS('ct-push', false);
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (_) {}
}
async function actualitzarSub() {
  if (!pushActiu() || !Nuvol.actiu() || acces !== 'ok' || hasApi) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await Nuvol.guardarSub(idSub(sub.endpoint), sub, cfg);
  } catch (_) {}
}
async function pintarAvisos() {
  const el = $('#cfgAvisos');
  if (hasApi) {
    const inici = await window.api.iniciEstat();
    el.innerHTML = `
      <label class="fila-check"><span>Avisos de Windows (a les 8 i 1 hora abans de les meves gravacions)</span><input type="checkbox" id="avEscriptori" ${cfg.avisEscriptori !== false ? 'checked' : ''} /></label>
      ${inici === null ? '' : `<label class="fila-check"><span>Obrir l’app en encendre l’ordinador <small>(perquè l’avís arribi encara que no l’obris)</small></span><input type="checkbox" id="avInici" ${inici ? 'checked' : ''} /></label>`}
      <p class="suau">Al mòbil, instal·la l’app i activa-hi els avisos: t’arriben encara que l’ordinador estigui apagat.</p>
      <div class="botons"><button class="btn" id="avProva">Provar l’avís</button></div>`;
    return;
  }
  if (!pushPossible() && !(esIOS && !installada())) {
    el.innerHTML = '<p class="error">Aquest navegador no permet avisos. Fes servir Chrome (Android) o Safari (iPhone).</p>';
    return;
  }
  const actiu = pushActiu();
  el.innerHTML = actiu
    ? `<p class="ok">✅ Avisos activats en aquest mòbil.</p><div class="botons"><button class="btn" id="avProva">Provar l’avís</button><button class="btn" id="avDesactivar">Desactivar</button></div>`
    : `${esIOS && !installada() ? '<p class="suau">📱 A l’iPhone, primer afegeix l’app a la pantalla d’inici (mira «Instal·lar-la al mòbil»).</p>' : ''}
       <div class="botons"><button class="btn primari" id="avActivar">🔔 Activar els avisos</button></div>`;
}
document.addEventListener('click', async (e) => {
  const id = e.target.id;
  if (id === 'avActivar') activarPush();
  else if (id === 'avDesactivar') desactivarPush();
  else if (id === 'avProva') {
    const dia = avui();
    const a = D.textAvis(gravacionsDia(dia, cfg.filtre), dia);
    const cos = a.total ? a.cos : 'Avui no hi ha gravacions apuntades.';
    if (hasApi) window.api.avis(a.titol, cos, dia);
    else {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(a.titol, { body: cos, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: a.tag, data: { dia } });
    }
  }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'avEscriptori') {
    cfg.avisEscriptori = e.target.checked;
    desarCfg();
  } else if (e.target.id === 'avInici') {
    e.target.checked = !!(await window.api.iniciPosar(e.target.checked));
  }
});
if ('serviceWorker' in navigator && !hasApi)
  navigator.serviceWorker.addEventListener('message', (e) => e.data && (e.data.obrirVista ? mostrarVista(e.data.obrirVista) : e.data.obrirDia && anarDia(e.data.obrirDia)));

// ---------- Benvinguda i connexió ----------
function demanarBenvinguda(canviarFulla) {
  const necessitaFulla = !cfg.fulla || canviarFulla;
  $('#bvFullaBox').classList.toggle('hidden', !necessitaFulla);
  $('#bvFulla').value = canviarFulla ? '' : '';
  $('#bvNom').value = cfg.nom;
  $('#bvError').textContent = '';
  $('#benvinguda').classList.remove('hidden');
  (necessitaFulla ? $('#bvFulla') : $('#bvNom')).focus();
}
$('#bvEntrar').addEventListener('click', async () => {
  const fullaVisible = !$('#bvFullaBox').classList.contains('hidden');
  const id = fullaVisible ? D.idFulla($('#bvFulla').value) : cfg.fulla;
  const nom = $('#bvNom').value.trim();
  const err = $('#bvError');
  if (!id) return (err.textContent = 'Enganxa l’enllaç de la fulla de Google (comença per https://docs.google.com/spreadsheets/…).');
  if (!nom) return (err.textContent = 'Escriu el teu nom.');
  const b = $('#bvEntrar');
  if (fullaVisible && id !== cfg.fulla) {
    b.disabled = true;
    b.textContent = 'Comprovant la fulla…';
    try {
      const r = D.llegirFulla(D.llegirCSV(await textFulla(id)));
      if (!r.gravacions.length) throw new Error('Aquesta fulla no té gravacions. És la de planificació?');
    } catch (e) {
      err.textContent = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      return;
    } finally {
      b.disabled = false;
      b.textContent = 'Entrar';
    }
    cfg.fulla = id;
    dades = null;
    marques = {};
    indexar();
  }
  cfg.nom = nom;
  if (!cfg.alies) cfg.alies = nom.split(/\s+/)[0];
  desarCfg();
  $('#benvinguda').classList.add('hidden');
  pintarAcces();
  if (Nuvol.actiu() && Nuvol.usuari()) sessioCanviada(Nuvol.usuari());
  connectar();
});
$('#bvNom').addEventListener('keydown', (e) => e.key === 'Enter' && $('#bvEntrar').click());
$('#bvFulla').addEventListener('keydown', (e) => e.key === 'Enter' && $('#bvNom').focus());

// ---------- Accés ----------
// Ordinador: només administradors (correu i contrasenya). Mòbil: entra sol i un administrador l'ha d'aprovar.
let acces = 'carregant'; // carregant | ok | pendent | bloquejat | login
let esAdmin = false;
let dadesEscoltant = false;
function escoltarDades() {
  if (dadesEscoltant) return;
  dadesEscoltant = true;
  Nuvol.escoltarMarques((m, e) => {
    if (e) marquesError = /permission/i.test(e.code || e.message) ? 'La base compartida no deixa llegir les marques (falten les regles de Firebase).' : 'No es poden carregar les marques: ' + (e.code || e.message);
    else {
      marquesError = '';
      marques = m;
    }
    pintar();
  });
  Nuvol.escoltarCanvis((m, e) => {
    canvisError = e ? (/permission/i.test(e.code || e.message) ? 'Falten les regles noves a Firebase.' : '') : '';
    if (!e) canvis = m;
    pintar();
  });
}
function pintarAcces() {
  document.body.dataset.acces = acces;
  $('#espera').classList.toggle('hidden', !['pendent', 'bloquejat', 'carregant'].includes(acces) || hasApi || !cfg.fulla || !cfg.nom);
  if (!hasApi) {
    $('#esperaTitol').textContent = acces === 'bloquejat' ? '⛔ Accés retirat' : acces === 'carregant' ? '⏳ Connectant…' : '⏳ Pendent d’aprovació';
    $('#esperaText').innerHTML =
      acces === 'bloquejat'
        ? 'Un administrador ha retirat l’accés d’aquest mòbil a CanalTE Gravacions.'
        : acces === 'carregant'
        ? 'Un moment…'
        : `Hola, <b>${esc(cfg.nom)}</b>! Un administrador ha d’aprovar aquest mòbil abans que puguis veure el calendari. Quan t’aprovi, s’obrirà sol.`;
  }
  $('#menuAdmin').classList.toggle('hidden', !esAdmin);
  if (typeof Admin !== 'undefined') Admin.pintar();
}
async function sessioCanviada(u) {
  if (hasApi) {
    // Ordinador: cal un compte d'administrador
    if (!u || u.isAnonymous) {
      esAdmin = false;
      acces = 'login';
      pintarAcces();
      return mostrarLogin();
    }
    let r;
    try {
      r = await Nuvol.comprovarAdmin();
    } catch (e) {
      return mostrarLogin('No es pot comprovar el compte: ' + (e.code || e.message));
    }
    if (!r.admin) {
      await Nuvol.sortir();
      return mostrarLogin('Aquest compte no és administrador de CanalTE Gravacions.');
    }
    esAdmin = true;
    acces = 'ok';
    $('#login').classList.add('hidden');
    if (r.primer) toast('🛡️ Ets el primer administrador de CanalTE Gravacions');
    escoltarDades();
    pintarAcces();
    if (typeof Admin !== 'undefined') Admin.iniciar();
    pintar();
    return;
  }
  // Mòbil: entra sol (sense contrasenya) i espera que l'aprovin
  if (!u) {
    try {
      await Nuvol.entrarAnonim();
    } catch (e) {
      acces = 'pendent';
      marquesError = /admin-restricted|operation-not-allowed/.test(e.code || '') ? 'Falta activar l’accés anònim a Firebase (Authentication → Anònim).' : 'No es pot connectar: ' + (e.code || e.message);
      pintarAcces();
      pintar();
    }
    return;
  }
  if (!cfg.nom) return;
  try {
    await Nuvol.registrarDispositiu(cfg.nom, cfg.alies);
  } catch (_) {}
  Nuvol.escoltarDispositiu((d, e) => {
    const abans = acces;
    acces = d && d.estat === 'aprovat' ? 'ok' : d && d.estat === 'bloquejat' ? 'bloquejat' : 'pendent';
    if (acces === 'ok') {
      escoltarDades();
      if (abans !== 'ok') actualitzarSub();
    }
    if (acces === 'bloquejat' && abans !== 'bloquejat') treurePushLocal();
    pintarAcces();
    pintar();
  });
}

// Inici de sessió dels administradors (ordinador)
function mostrarLogin(error) {
  $('#benvinguda').classList.add('hidden');
  $('#login').classList.remove('hidden');
  $('#lgError').textContent = error || '';
  setTimeout(() => $('#lgCorreu').focus(), 50);
}
$('#lgEntrar').addEventListener('click', async () => {
  const correu = $('#lgCorreu').value.trim();
  const pass = $('#lgPass').value;
  if (!correu || !pass) return ($('#lgError').textContent = 'Escriu el correu i la contrasenya.');
  $('#lgEntrar').disabled = true;
  $('#lgError').textContent = '';
  try {
    await Nuvol.entrar(correu, pass);
  } catch (e) {
    $('#lgError').textContent = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(e.code || '') ? 'Correu o contrasenya incorrectes.' : /too-many/.test(e.code || '') ? 'Massa intents. Espera uns minuts.' : 'No s’ha pogut entrar: ' + (e.code || e.message);
  } finally {
    $('#lgEntrar').disabled = false;
  }
});
$('#lgPass').addEventListener('keydown', (e) => e.key === 'Enter' && $('#lgEntrar').click());
$('#lgCorreu').addEventListener('keydown', (e) => e.key === 'Enter' && $('#lgPass').focus());
$('#lgOblit').addEventListener('click', async (e) => {
  e.preventDefault();
  const correu = $('#lgCorreu').value.trim();
  if (!correu) return ($('#lgError').textContent = 'Escriu primer el teu correu.');
  try {
    await Nuvol.recuperar(correu);
    $('#lgError').textContent = '📧 T’hem enviat un correu per canviar la contrasenya.';
  } catch (err) {
    $('#lgError').textContent = 'No s’ha pogut enviar: ' + (err.code || err.message);
  }
});

let connectada = '';
async function connectar() {
  if (!cfg.fulla) return;
  pintar();
  if (connectada !== cfg.fulla) {
    connectada = cfg.fulla;
    try {
      const clau = await D.clauFulla(cfg.fulla);
      if (Nuvol.iniciar(clau)) Nuvol.onSessio(sessioCanviada);
    } catch (e) {
      marquesError = 'No es pot connectar amb la base compartida.';
    }
  }
  await llegirFulla();
  revisarAvisEscriptori();
}

// Enllaç d'invitació (#fulla=...) o obrir un dia des d'un avís (#dia=...)
function llegirHash() {
  const h = location.hash;
  const f = D.idFulla(h);
  if (f && f !== cfg.fulla) {
    cfg.fulla = f;
    dades = null;
    marques = {};
    indexar();
    desarCfg();
  }
  const d = /dia=(\d{4}-\d{2}-\d{2})/.exec(h);
  if (d) anarDia(d[1]);
  const v = /vista=(repor|mes|agenda)/.exec(h);
  if (v) mostrarVista(v[1]);
  // A l'iPhone es deixa l'enllaç perquè «Afegeix a la pantalla d'inici» el conservi
  if (/dia=|vista=/.test(h) || (f && !esIOS)) history.replaceState(null, '', location.pathname + location.search);
}
window.addEventListener('hashchange', () => {
  llegirHash();
  connectar();
});

// Mirar si la fulla ha canviat: cada minut mentre l'app està oberta i cada vegada que es torna a l'app
setInterval(() => document.visibilityState === 'visible' && llegirFulla(false, true), 60 * 1000);
// L'hora de "Fulla llegida fa…" es refresca sola
setInterval(() => document.visibilityState === 'visible' && !llegint && pintarEstat(), 30 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!dades || Date.now() - dades.actualitzat > 20 * 1000) llegirFulla(false, true);
  else pintar();
});
window.addEventListener('online', () => llegirFulla(false, true));
// Canvi de dia amb l'app oberta
let diaActual = avui();
setInterval(() => {
  if (avui() !== diaActual) {
    if (ag.inici === diaActual) ag.inici = avui();
    diaActual = avui();
    pintar();
  }
}, 60 * 1000);

// ---------- Inici ----------
document.body.dataset.vista = vista;
// Estil del mòbil: capçalera amb salutació, tira de dies i llista desplegable (tema-3)
document.body.classList.add('tema-3');
llegirHash();
if (!cfg.fulla || !cfg.nom) demanarBenvinguda();
pintarAcces();
pintar();
connectar();

// ---------- Canviar la CAM (material) ----------
let camId = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cam]');
  if (!b) return;
  if (!cfg.nom) return demanarBenvinguda();
  const g = gravacions().find((x) => x.id === b.dataset.cam);
  if (!g) return;
  camId = g.id;
  $('#camTitol').textContent = [g.hora, g.nom].filter(Boolean).join(' · ');
  $('#camFulla').textContent = g.material || '(buit)';
  $('#camNou').value = materialDe(g);
  $('#camTornar').classList.toggle('hidden', !canvis[g.id]);
  $('#camError').textContent = '';
  $('#canviCam').classList.remove('hidden');
  $('#camNou').focus();
  $('#camNou').select();
});
const tancarCam = () => $('#canviCam').classList.add('hidden');
$('#camCancel').addEventListener('click', tancarCam);
$('#canviCam').addEventListener('click', (e) => e.target.id === 'canviCam' && tancarCam());
async function desarCam(valor) {
  const g = gravacions().find((x) => x.id === camId);
  if (!g) return tancarCam();
  if (!Nuvol.actiu()) return ($('#camError').textContent = 'No hi ha connexió amb la base compartida.');
  if (acces !== 'ok') return ($('#camError').textContent = 'Aquest mòbil encara no està aprovat.');
  if (valor != null && valor.trim() === (g.material || '').trim()) valor = null; // el mateix que la fulla = treure el canvi
  const abans = canvis[g.id];
  if (valor == null) delete canvis[g.id];
  else canvis[g.id] = { material: valor.trim(), nom: cfg.nom, original: g.material, quan: new Date() };
  tancarCam();
  pintar();
  try {
    await Nuvol.canviarMaterial(g, valor == null ? null : valor.trim(), cfg.nom);
    sincronitzarFulla();
    toast(valor == null ? 'Material com a la fulla' : '🎒 CAM canviada');
  } catch (e) {
    if (abans) canvis[g.id] = abans;
    else delete canvis[g.id];
    pintar();
    toast('⚠️ No s’ha pogut guardar: ' + ((e && e.code) || e));
  }
}
$('#camDesar').addEventListener('click', () => desarCam($('#camNou').value));
$('#camTornar').addEventListener('click', () => desarCam(null));
$('#camNou').addEventListener('keydown', (e) => e.key === 'Enter' && desarCam($('#camNou').value));

// ---------- Enviar un avís personalitzat al mòbil (només a l'ordinador) ----------
// Per seguretat cal la clau d'enviament (VAPID_PRIVADA): es posa una vegada i queda xifrada en aquest ordinador.
let envMode = '';
let envSubs = null;
async function pintarEnviar() {
  if (!hasApi) return;
  $('#panellEnviar').classList.remove('hidden');
  const el = $('#envContingut');
  const mode = (await window.api.teClauAvisos()) ? 'form' : 'clau';
  if (mode === envMode) return; // ja està pintat: no esborrar el que s'està escrivint
  envMode = mode;
  if (mode === 'clau') {
    el.innerHTML = `<p class="suau">Des d’aquí pots enviar un missatge al mòbil d’una persona (o de tothom) que tingui els avisos activats.</p>
      <p class="suau">Per seguretat, la primera vegada cal posar la <b>clau per enviar avisos</b> (la mateixa que el secret <b>VAPID_PRIVADA</b> de GitHub). Queda guardada, xifrada, només en aquest ordinador.</p>
      <label>Clau per enviar avisos<input type="password" id="envClau" autocomplete="off" /></label>
      <p class="error" id="envErr"></p>
      <div class="botons"><button class="btn primari" id="envDesarClau">Desar la clau</button></div>`;
    return;
  }
  el.innerHTML = `
    <label>Per a qui?<select id="envPersona"><option value="">Carregant…</option></select></label>
    <label>Títol<input id="envTitol" maxlength="80" /></label>
    <label>Missatge<textarea id="envMissatge" maxlength="500" placeholder="Ex.: Recorda passar per l’emissora a recollir la CAM 7."></textarea></label>
    <div class="botons">
      <button class="btn primari" id="envEnviar">📣 Enviar</button>
      <button class="btn" id="envRecarregar" title="Tornar a carregar la llista de persones">⟳ Llista</button>
    </div>
    <div class="env-res" id="envRes"></div>
    <p class="suau" style="margin-top:14px">Només surten les persones amb el mòbil aprovat i els avisos activats, amb el nom que tenen posat a l’app. <a href="#" id="envTreure">Treure la clau d’aquest ordinador</a></p>`;
  $('#envTitol').value = '📣 Missatge de ' + (cfg.nom || 'CanalTE');
  carregarPersones();
}
const clauPersona = (s) => D.normal(s.nom) || '(sense nom)';
async function carregarPersones() {
  const sel = $('#envPersona');
  if (!sel) return;
  try {
    const aprovats = new Set(Admin.dispositius().filter((d) => d.estat === 'aprovat').map((d) => d.uid));
    envSubs = (await Nuvol.llistarSubs()).filter((s) => s.uid && aprovats.has(s.uid));
  } catch (e) {
    sel.innerHTML = '<option value="">No es pot carregar la llista</option>';
    return;
  }
  const grups = {};
  for (const s of envSubs) (grups[clauPersona(s)] = grups[clauPersona(s)] || { nom: s.nom || '(sense nom)', n: 0 }).n++;
  const persones = Object.entries(grups).sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'ca'));
  const mob = (n) => (n === 1 ? '1 mòbil' : n + ' mòbils');
  sel.innerHTML = envSubs.length
    ? '<option value="">— Tria una persona —</option>' +
      persones.map(([k, p]) => `<option value="${esc(k)}">${esc(p.nom)}${p.n > 1 ? ' (' + mob(p.n) + ')' : ''}</option>`).join('') +
      `<option value="*">👥 Tothom (${mob(envSubs.length)})</option>`
    : '<option value="">Encara ningú ha activat els avisos al mòbil</option>';
}
async function enviarAvisPersonal() {
  const res = $('#envRes');
  const qui = $('#envPersona').value;
  const titol = $('#envTitol').value.trim() || 'CanalTE Gravacions';
  const cos = $('#envMissatge').value.trim();
  if (!qui) return (res.innerHTML = '<span class="error">Tria a qui l’envies.</span>');
  if (!cos) return (res.innerHTML = '<span class="error">Escriu el missatge.</span>');
  const desti = (envSubs || []).filter((s) => qui === '*' || clauPersona(s) === qui);
  if (qui === '*' && !confirm(`Enviar aquest avís a TOTHOM (${desti.length} mòbils)?`)) return;
  const b = $('#envEnviar');
  b.disabled = true;
  res.textContent = '⏳ Enviant…';
  try {
    const avis = { titol, cos, dia: '', tag: 'canalte-msg-' + Date.now() };
    const r = await window.api.enviarAvis(desti, avis, C.vapidPublica, C.web);
    const ok = r.filter((x) => x.ok).length;
    // mòbils que ja no existeixen: treure'ls de la llista
    for (const x of r.filter((x) => x.codi === 404 || x.codi === 410)) await Nuvol.esborrarSub(x.id).catch(() => {});
    const nom = qui === '*' ? 'tothom' : $('#envPersona').selectedOptions[0].textContent.replace(/ \(\d+ mòbils\)$/, '');
    res.innerHTML = ok
      ? `<span class="ok">✅ Enviat a ${esc(nom)}${desti.length > 1 ? ` (${ok} de ${desti.length} mòbils)` : ''}.</span>`
      : `<span class="error">⚠️ No s’ha pogut enviar: aquest mòbil ja no té els avisos actius. Que torni a obrir l’app i els activi.</span>`;
    if (ok) $('#envMissatge').value = '';
    Nuvol.apuntarAvis({ titol, cos, desti: nom, enviats: ok });
    if (r.some((x) => x.codi === 404 || x.codi === 410)) carregarPersones();
  } catch (e) {
    res.innerHTML = `<span class="error">⚠️ ${esc(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))}</span>`;
  } finally {
    b.disabled = false;
  }
}
document.addEventListener('click', async (e) => {
  const id = e.target.id;
  if (id === 'envDesarClau') {
    try {
      await window.api.posarClauAvisos($('#envClau').value, C.vapidPublica);
      toast('🔑 Clau desada en aquest ordinador');
      envMode = '';
      pintarEnviar();
    } catch (err) {
      $('#envErr').textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
  } else if (id === 'envEnviar') enviarAvisPersonal();
  else if (id === 'envRecarregar') carregarPersones();
  else if (id === 'envTreure') {
    e.preventDefault();
    if (!confirm('Treure la clau d’aquest ordinador? Després no podràs enviar avisos des d’aquí fins que la tornis a posar.')) return;
    await window.api.treureClauAvisos();
    envMode = '';
    pintarEnviar();
  }
});
