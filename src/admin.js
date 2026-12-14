'use strict';
/* Administració (només a l'app de l'ordinador, amb compte d'administrador):
   - Mòbils: aprovar, bloquejar o esborrar cada mòbil que fa servir l'app.
   - Administradors: afegir-ne i treure'n.
   - Marques i CAM: historial de qui ha fet què, i corregir-ho.
   - Avisos: activar o aturar els avisos automàtics, enviar-ne de personalitzats i veure els enviats. */
const Admin = (() => {
  let dispositius = [];
  let admins = [];
  let historial = [];
  let enviats = [];
  let cfgAvisos = { mati: true, hora: true };
  let iniciat = false;
  let filtreHist = '';

  const dataHora = (d) => (d ? d.toLocaleString('ca-ES', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const ETIQUETA = { pendent: '⏳ Pendent', aprovat: '✅ Aprovat', bloquejat: '⛔ Bloquejat' };

  function iniciar() {
    if (iniciat) return;
    iniciat = true;
    Nuvol.escoltarDispositius((d) => ((dispositius = d), render()));
    Nuvol.escoltarAdmins((a) => ((admins = a), render()));
    Nuvol.escoltarHistorial((h) => ((historial = h), render()));
    Nuvol.escoltarConfigAvisos((c) => ((cfgAvisos = c), render()));
    Nuvol.escoltarAvisosEnviats((e) => ((enviats = e), render()));
  }
  function pintar() {
    const n = dispositius.filter((d) => d.estat === 'pendent').length;
    const b = document.querySelector('#menuAdmin .ico');
    if (b) b.classList.toggle('amb-avis', n > 0);
    const t = document.querySelector('#menuAdmin .txt');
    if (t) t.textContent = n ? `Administració (${n})` : 'Administració';
  }

  // ---------- Mòbils ----------
  function htmlMobils() {
    const ordre = { pendent: 0, aprovat: 1, bloquejat: 2 };
    const llista = dispositius.slice().sort((a, b) => ordre[a.estat] - ordre[b.estat] || a.nom.localeCompare(b.nom, 'ca'));
    const pendents = llista.filter((d) => d.estat === 'pendent').length;
    const fila = (d) => `<tr class="adm-${d.estat}">
      <td><b>${esc(d.nom || '(sense nom)')}</b><small>${esc(d.alies ? 'A la fulla: ' + d.alies : '')}</small></td>
      <td>${ETIQUETA[d.estat] || d.estat}</td>
      <td><small>${esc(d.plataforma)}<br />alta ${dataHora(d.creat)}<br />vist ${dataHora(d.vist)}</small></td>
      <td class="adm-acc">
        ${d.estat !== 'aprovat' ? `<button class="btn primari petit" data-adm-aprovar="${esc(d.uid)}">Aprovar</button>` : ''}
        ${d.estat !== 'bloquejat' ? `<button class="btn petit" data-adm-bloquejar="${esc(d.uid)}">Bloquejar</button>` : ''}
        <button class="btn petit" data-adm-esborrar="${esc(d.uid)}" title="Esborrar de la llista (si torna a obrir l'app, tornarà a sortir com a pendent)">🗑️</button>
      </td></tr>`;
    return `<div class="botons" style="margin:0 0 10px">${pendents > 1 ? `<button class="btn primari" id="admAprovarTots">✅ Aprovar els ${pendents} pendents</button>` : ''}</div>
      ${llista.length ? `<div class="taula-wrap"><table class="taula adm-taula"><thead><tr><th>Persona</th><th>Estat</th><th>Mòbil</th><th></th></tr></thead><tbody>${llista.map(fila).join('')}</tbody></table></div>` : '<p class="suau">Encara no hi ha cap mòbil. Quan algú obri l’app al mòbil, sortirà aquí per aprovar-lo.</p>'}
      <p class="suau">Un mòbil <b>pendent</b> o <b>bloquejat</b> no veu el calendari a l’app, no pot marcar ni canviar la CAM i no rep avisos. (Qui tingui l’enllaç de la fulla de Google la pot obrir igualment des de Google: per tallar-ho del tot cal treure-li el permís a la fulla.)</p>`;
  }
  async function bloquejar(uid) {
    const d = dispositius.find((x) => x.uid === uid);
    if (!confirm(`Bloquejar el mòbil de ${d ? d.nom : 'aquesta persona'}? No podrà veure el calendari a l’app ni rebre avisos.`)) return;
    await Nuvol.posarEstat(uid, 'bloquejat');
    // treure-li els avisos
    const subs = await Nuvol.llistarSubs().catch(() => []);
    for (const s of subs.filter((s) => s.uid === uid)) await Nuvol.esborrarSub(s.id).catch(() => {});
    toast('⛔ Mòbil bloquejat');
  }

  // ---------- Administradors ----------
  function htmlAdmins() {
    const jo = Nuvol.email();
    return `<ul class="adm-llista">${admins
      .map((e) => `<li>${esc(e)}${e === jo ? ' <small>(tu)</small>' : `<button class="btn petit" data-adm-treure="${esc(e)}">Treure</button>`}</li>`)
      .join('')}</ul>
      <h3>Afegir un administrador</h3>
      <label>Correu<input id="admNouCorreu" type="email" autocomplete="off" placeholder="nom@exemple.com" /></label>
      <label>Contrasenya inicial <small>(mínim 6 caràcters; si ja té compte de LaProductora, deixa-ho buit)</small><input id="admNouPass" type="text" autocomplete="off" /></label>
      <p class="error" id="admError"></p>
      <div class="botons"><button class="btn primari" id="admAfegir">Afegir administrador</button></div>`;
  }

  // ---------- Marques i CAM ----------
  function htmlHistorial() {
    const f = D.normal(filtreHist);
    const llista = historial.filter((h) => !f || D.normal([h.nom, h.titol, h.valor, h.data].join(' ')).includes(f)).slice(0, 150);
    const que = (h) =>
      h.tipus === 'marca'
        ? h.valor === 'anat'
          ? '✅ Hi hem anat'
          : h.valor === 'noanat'
          ? '❌ No hi hem anat'
          : '↩️ Ha tret la marca'
        : `🎒 CAM: ${esc(h.valor)}`;
    const ara = (h) => {
      if (h.tipus === 'marca') {
        const m = marques[h.gravacio];
        return m ? `${m.estat === 'anat' ? '✅' : '❌'} <button class="btn petit" data-adm-treuremarca="${esc(h.gravacio)}">Treure la marca</button>` : '<small>sense marca</small>';
      }
      const c = canvis[h.gravacio];
      return c ? `${esc(c.material)} <button class="btn petit" data-adm-treurecam="${esc(h.gravacio)}">Tornar al de la fulla</button>` : '<small>com a la fulla</small>';
    };
    return `<input type="search" id="admHistBuscar" placeholder="Cercar persona, gravació…" value="${esc(filtreHist)}" />
      ${llista.length
        ? `<div class="taula-wrap"><table class="taula adm-taula"><thead><tr><th>Quan</th><th>Qui</th><th>Gravació</th><th>Què ha fet</th><th>Ara</th></tr></thead><tbody>${llista
            .map((h) => `<tr><td><small>${dataHora(h.quan)}</small></td><td>${esc(h.nom)}</td><td><small>${esc(D.dataLlarga(h.data))}</small><br />${esc(h.titol)}</td><td>${que(h)}</td><td>${ara(h)}</td></tr>`)
            .join('')}</tbody></table></div>`
        : '<p class="suau">Encara no hi ha res a l’historial.</p>'}`;
  }

  // ---------- Avisos ----------
  function htmlAvisos() {
    return `<label class="fila-check"><span>Avís cada matí a les 8 amb les gravacions del dia</span><input type="checkbox" id="admMati" ${cfgAvisos.mati ? 'checked' : ''} /></label>
      <label class="fila-check"><span>Avís 1 hora abans de cada gravació (a qui la té)</span><input type="checkbox" id="admHora" ${cfgAvisos.hora ? 'checked' : ''} /></label>
      <p class="suau">Si en treus una, deixa d’arribar a tothom fins que la tornis a activar.</p>`;
  }
  function htmlEnviats() {
    return enviats.length
      ? `<ul class="adm-llista">${enviats
          .slice(0, 20)
          .map((a) => `<li><div><small>${dataHora(a.quan)} · ${esc(a.per)} → ${esc(a.desti)} (${a.enviats} ${a.enviats === 1 ? 'mòbil' : 'mòbils'})</small><br /><b>${esc(a.titol)}</b> ${esc(a.cos)}</div></li>`)
          .join('')}</ul>`
      : '<p class="suau">Encara no s’ha enviat cap avís des d’aquí.</p>';
  }

  function render() {
    pintar();
    if (vista !== 'admin') return;
    const omplir = (id, html) => {
      const el = document.getElementById(id);
      if (el && !el.contains(document.activeElement)) el.innerHTML = html;
    };
    omplir('admMobils', htmlMobils());
    omplir('admAdmins', htmlAdmins());
    omplir('admHistorial', htmlHistorial());
    omplir('admAvisos', htmlAvisos());
    omplir('admEnviats', htmlEnviats());
    $('#admCompte').textContent = Nuvol.email();
    pintarEnviar();
  }

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a');
    if (!t || !esAdmin) return;
    const ds = t.dataset;
    try {
      if (ds.admAprovar) {
        await Nuvol.posarEstat(ds.admAprovar, 'aprovat');
        toast('✅ Mòbil aprovat');
      } else if (t.id === 'admAprovarTots') {
        const p = dispositius.filter((d) => d.estat === 'pendent');
        if (!confirm(`Aprovar els ${p.length} mòbils pendents?\n\n${p.map((d) => d.nom).join('\n')}`)) return;
        for (const d of p) await Nuvol.posarEstat(d.uid, 'aprovat');
        toast('✅ Aprovats');
      } else if (ds.admBloquejar) await bloquejar(ds.admBloquejar);
      else if (ds.admEsborrar) {
        if (!confirm('Esborrar aquest mòbil de la llista? Si torna a obrir l’app, tornarà a sortir com a pendent.')) return;
        const subs = await Nuvol.llistarSubs().catch(() => []);
        for (const s of subs.filter((s) => s.uid === ds.admEsborrar)) await Nuvol.esborrarSub(s.id).catch(() => {});
        await Nuvol.esborrarDispositiu(ds.admEsborrar);
      } else if (ds.admTreure) {
        if (!confirm(`Treure ${ds.admTreure} dels administradors?`)) return;
        await Nuvol.treureAdmin(ds.admTreure);
      } else if (t.id === 'admAfegir') {
        const correu = $('#admNouCorreu').value.trim();
        const pass = $('#admNouPass').value;
        if (!/^\S+@\S+\.\S+$/.test(correu)) return ($('#admError').textContent = 'Escriu un correu vàlid.');
        if (pass && pass.length < 6) return ($('#admError').textContent = 'La contrasenya ha de tenir 6 caràcters o més.');
        t.disabled = true;
        const r = await Nuvol.afegirAdmin(correu, pass);
        $('#admNouCorreu').value = '';
        $('#admNouPass').value = '';
        $('#admError').textContent = '';
        toast(r.jaExistia ? '🛡️ Afegit (ja tenia compte: entrarà amb la seva contrasenya)' : pass ? '🛡️ Administrador creat' : '🛡️ Afegit');
        t.disabled = false;
      } else if (ds.admTreuremarca) {
        const g = gravacions().find((x) => x.id === ds.admTreuremarca) || { id: ds.admTreuremarca, data: '', nom: '' };
        if (!confirm('Treure aquesta marca «Hi hem anat»?')) return;
        await Nuvol.marcar(g, null, cfg.nom + ' (admin)');
        sincronitzarFulla();
      } else if (ds.admTreurecam) {
        const g = gravacions().find((x) => x.id === ds.admTreurecam) || { id: ds.admTreurecam, data: '', nom: '' };
        await Nuvol.canviarMaterial(g, null, cfg.nom + ' (admin)');
        sincronitzarFulla();
      } else if (t.id === 'admSortir') {
        if (!confirm('Tancar la sessió d’administrador en aquest ordinador?')) return;
        await Nuvol.sortir();
        location.reload();
      }
    } catch (err) {
      toast('⚠️ ' + (err.code || err.message || err));
      t.disabled = false;
    }
  });
  document.addEventListener('change', async (e) => {
    if (!esAdmin) return;
    if (e.target.id === 'admMati' || e.target.id === 'admHora') {
      const c = { mati: $('#admMati').checked, hora: $('#admHora').checked };
      try {
        await Nuvol.posarConfigAvisos(c);
        toast('Desat');
      } catch (err) {
        toast('⚠️ ' + (err.code || err.message));
      }
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'admHistBuscar') {
      filtreHist = e.target.value;
      const el = document.getElementById('admHistorial');
      const pos = e.target.selectionStart;
      el.innerHTML = htmlHistorial();
      const inp = document.getElementById('admHistBuscar');
      inp.focus();
      inp.setSelectionRange(pos, pos);
    }
  });

  return { iniciar, render, pintar, dispositius: () => dispositius };
})();
