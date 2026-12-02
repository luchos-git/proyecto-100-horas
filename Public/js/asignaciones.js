// asignaciones.js: apartado "Asignaciones" del administrador.
// Tres partes: estudiantes a su curso (año, especialidad y división o burbuja), docentes a sus materias y preceptores a sus cursos.

let subAsignacion = 'estudiantes';
let estudiantesAsig = [];
let filtroEstudiantesAsig = 'sin';

const iniciarAsignaciones = () => {
    document.querySelectorAll('[data-subtab]').forEach((b) => b.addEventListener('click', () => cambiarSubAsignacion(b.dataset.subtab)));
    document.querySelector('#as-pendientes').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-ir]');
        if (!b) return;
        if (b.dataset.ir === 'estudiantes') filtroEstudiantesAsig = 'sin';
        cambiarSubAsignacion(b.dataset.ir);
    });
};

const cambiarSubAsignacion = (nombre) => {
    subAsignacion = nombre;
    document.querySelectorAll('[data-subtab]').forEach((b) => {
        const activa = b.dataset.subtab === nombre;
        b.classList.toggle('activa', activa);
        b.setAttribute('aria-pressed', activa);
    });
    cargarAsignaciones();
};

const cargarAsignaciones = () => intentar(async () => {
    await Promise.all([cargarPendientes(), cargarCursosAdmin()]);
    if (subAsignacion === 'estudiantes') return vistaEstudiantesAsig();
    if (subAsignacion === 'docentes') return vistaDocentesAsig();
    return vistaPreceptoresAsig();
});

// Avisos de lo que falta asignar (se pueden tocar para ir a resolverlo).
const cargarPendientes = async () => {
    const p = await API.get('/asignaciones');
    const caja = document.querySelector('#as-pendientes');
    const chips = [];
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    if (p.estudiantes_sin_curso) chips.push(`<button type="button" class="pendiente" data-ir="estudiantes">${plural(p.estudiantes_sin_curso, 'estudiante sin curso', 'estudiantes sin curso')}</button>`);
    if (p.materias_sin_docente.length) chips.push(`<button type="button" class="pendiente" data-ir="docentes" title="${esc(p.materias_sin_docente.map((m) => `${m.nombre} (${m.curso})`).join(' · '))}">${plural(p.materias_sin_docente.length, 'materia sin docente', 'materias sin docente')}</button>`);
    if (p.cursos_sin_preceptor.length) chips.push(`<button type="button" class="pendiente" data-ir="preceptores" title="${esc(p.cursos_sin_preceptor.map((c) => c.nombre).join(' · '))}">${plural(p.cursos_sin_preceptor.length, 'curso sin preceptor', 'cursos sin preceptor')}</button>`);
    caja.innerHTML = chips.length ? chips.join('') : '<span class="pendiente listo">Está todo asignado</span>';
};

// ---------- Estudiantes a cursos ----------
const vistaEstudiantesAsig = async () => {
    const cont = document.querySelector('#as-contenido');
    const activos = cursosAdmin.filter((c) => c.activo);
    cont.innerHTML = `<div class="tarjeta">
        <h2 style="margin-bottom:4px">Estudiantes a cursos</h2>
        <div class="filtros">
            <div class="campo"><label for="as-e-filtro">Mostrar</label><select id="as-e-filtro">
                <option value="sin">Estudiantes sin curso</option><option value="">Todos los estudiantes</option>${opcionesCursosPorAnio(cursosAdmin)}</select></div>
            <div class="campo"><label for="as-e-buscar">Buscar</label><input type="text" id="as-e-buscar" placeholder="Nombre, apellido o correo"></div>
        </div>
        ${activos.length ? `<div class="barra-asignar" id="as-e-barra">
            <strong id="as-e-cuenta" style="align-self:center">Ningún estudiante marcado</strong>
            <div class="campo"><label for="as-anio">Año</label><select id="as-anio"></select></div>
            <div class="campo" id="as-campo-esp"><label for="as-esp">Especialidad</label><select id="as-esp"></select></div>
            <div class="campo"><label for="as-div" id="as-div-etiqueta">División</label><select id="as-div"></select></div>
            <div class="acciones-barra"><button type="button" class="btn" id="as-e-asignar" disabled>Asignar</button>
            <button type="button" class="btn btn-sec" id="as-e-quitar" disabled>Quitar curso</button></div>
            <p class="resuelto" id="as-e-resuelto"></p>
        </div>` : '<p class="aviso-info">Todavía no hay cursos.</p>'}
        <div class="tabla-contenedor" id="as-e-tabla"></div>
    </div>`;
    const filtro = cont.querySelector('#as-e-filtro');
    filtro.value = [...filtro.options].some((o) => o.value === String(filtroEstudiantesAsig)) ? String(filtroEstudiantesAsig) : 'sin';
    filtro.addEventListener('change', () => { filtroEstudiantesAsig = filtro.value; cargarEstudiantesAsig(); });
    let espera;
    cont.querySelector('#as-e-buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(cargarEstudiantesAsig, 300); });
    if (activos.length) prepararSelectorCurso(activos);
    cont.querySelector('#as-e-tabla').addEventListener('change', (e) => {
        if (e.target.id === 'as-e-todos') cont.querySelectorAll('input[name="as-est"]').forEach((c) => { c.checked = e.target.checked; });
        actualizarCuentaAsig();
    });
    cont.querySelector('#as-e-asignar')?.addEventListener('click', () => asignarEstudiantes(cursoElegidoAsig()));
    cont.querySelector('#as-e-quitar')?.addEventListener('click', () => asignarEstudiantes(null));
    await cargarEstudiantesAsig();
};

// Año → especialidad → división (1° a 3°, con letra) o burbuja (4° a 7°), mostrando solo combinaciones que existen.
const prepararSelectorCurso = (activos) => {
    const sAnio = document.querySelector('#as-anio');
    const sDiv = document.querySelector('#as-div');
    const sEsp = document.querySelector('#as-esp');
    const unicos = (lista) => [...new Set(lista)];
    sAnio.innerHTML = unicos(activos.map((c) => c.anio)).sort((a, b) => a - b).map((a) => `<option value="${a}">${a}°</option>`).join('');
    const llenarEsp = () => {
        const burbujas = Number(sAnio.value) >= 4;
        const esps = unicos(activos.filter((c) => c.anio === Number(sAnio.value)).map((c) => c.especialidad)).sort((a, b) => a.localeCompare(b, 'es'));
        sEsp.innerHTML = esps.map((e) => `<option value="${esc(e)}">${esc(e || 'Sin especialidad')}</option>`).join('');
        // En el ciclo básico no hay especialidad: el campo se oculta.
        document.querySelector('#as-campo-esp').hidden = !burbujas && esps.length === 1 && esps[0] === '';
        document.querySelector('#as-div-etiqueta').textContent = burbujas ? 'Burbuja' : 'División';
        llenarDiv();
    };
    const llenarDiv = () => {
        const burbujas = Number(sAnio.value) >= 4;
        const divs = unicos(activos.filter((c) => c.anio === Number(sAnio.value) && c.especialidad === sEsp.value).map((c) => c.division))
            .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
        sDiv.innerHTML = divs.map((d) => `<option value="${esc(d)}">${esc(burbujas ? `Burbuja ${d}` : d)}</option>`).join('');
        mostrarCursoElegido();
    };
    sAnio.addEventListener('change', llenarEsp);
    sEsp.addEventListener('change', llenarDiv);
    sDiv.addEventListener('change', mostrarCursoElegido);
    llenarEsp();
};

const cursoElegidoAsig = () => {
    const anio = Number(document.querySelector('#as-anio')?.value);
    const division = document.querySelector('#as-div')?.value;
    const especialidad = document.querySelector('#as-esp')?.value ?? '';
    return cursosAdmin.find((c) => c.activo && c.anio === anio && c.division === division && c.especialidad === especialidad) || null;
};

const mostrarCursoElegido = () => {
    const c = cursoElegidoAsig();
    const p = document.querySelector('#as-e-resuelto');
    if (p) p.innerHTML = c ? `Curso: <strong>${esc(c.nombre)}</strong> (${c.estudiantes} ${c.estudiantes === 1 ? 'estudiante' : 'estudiantes'})` : '';
};

const actualizarCuentaAsig = () => {
    const n = document.querySelectorAll('input[name="as-est"]:checked').length;
    const cuenta = document.querySelector('#as-e-cuenta');
    if (cuenta) cuenta.textContent = n ? `${n} ${n === 1 ? 'estudiante marcado' : 'estudiantes marcados'}` : 'Ningún estudiante marcado';
    for (const id of ['#as-e-asignar', '#as-e-quitar']) { const b = document.querySelector(id); if (b) b.disabled = !n; }
    const todos = document.querySelector('#as-e-todos');
    const casillas = document.querySelectorAll('input[name="as-est"]');
    if (todos) todos.checked = casillas.length > 0 && n === casillas.length;
};

const cargarEstudiantesAsig = () => intentar(async () => {
    const tabla = document.querySelector('#as-e-tabla');
    if (!tabla) return;
    mostrarCargando(tabla);
    const f = new URLSearchParams({ rol: 'estudiante' });
    if (filtroEstudiantesAsig) f.set('curso', filtroEstudiantesAsig);
    const q = document.querySelector('#as-e-buscar').value.trim();
    if (q) f.set('q', q);
    estudiantesAsig = await API.get(`/usuarios?${f}`);
    if (!estudiantesAsig.length) {
        mostrarVacio(tabla, filtroEstudiantesAsig === 'sin' ? 'No hay estudiantes sin curso.' : 'No hay estudiantes con ese filtro.');
        return actualizarCuentaAsig();
    }
    tabla.innerHTML = `<table><thead><tr><th class="col-check"><input type="checkbox" id="as-e-todos" aria-label="Marcar a todos"></th><th>Apellido y nombre</th><th>Correo</th><th>Curso actual</th><th>Estado</th></tr></thead>
        <tbody>${estudiantesAsig.map((u) => `<tr>
            <td class="col-check"><input type="checkbox" name="as-est" value="${u.id_usuario}" aria-label="Marcar a ${esc(u.apellido)}, ${esc(u.nombre)}"></td>
            <td>${esc(u.apellido)}, ${esc(u.nombre)}</td><td>${esc(u.email)}</td>
            <td>${u.curso ? esc(u.curso) : '<span class="texto-alerta">Sin curso</span>'}</td>
            <td>${u.activo ? etiqueta('activo') : '<span class="etiqueta etiqueta-inactivo">Pendiente o desactivada</span>'}</td></tr>`).join('')}</tbody></table>`;
    actualizarCuentaAsig();
});

const asignarEstudiantes = async (curso) => {
    const ids = [...document.querySelectorAll('input[name="as-est"]:checked')].map((c) => Number(c.value));
    if (!ids.length) return;
    if (!curso) {
        const aviso = ids.length === 1
            ? '¿Quitarle el curso al estudiante marcado? Sus notas se conservan.'
            : `¿Quitarles el curso a los ${ids.length} estudiantes marcados? Sus notas se conservan.`;
        if (!(await confirmar(aviso, { textoSi: 'Quitar curso', peligro: true }))) return;
    }
    await intentar(async () => {
        const r = await API.put('/asignaciones/estudiantes', { estudiantes: ids, id_curso: curso ? curso.id_curso : null });
        mostrarMensaje(curso ? `Listo: ${r.cambiados} ${r.cambiados === 1 ? 'estudiante pasó' : 'estudiantes pasaron'} a ${curso.nombre}` : 'Listo: quedaron sin curso', 'ok');
        await Promise.all([cargarPendientes(), cargarCursosAdmin()]);
        mostrarCursoElegido();
        await cargarEstudiantesAsig();
    });
};

// ---------- Docentes a materias ----------
let docenteAsig = null;
const vistaDocentesAsig = async () => {
    const cont = document.querySelector('#as-contenido');
    const [docentes, materias] = await Promise.all([API.get('/asignaciones/docentes'), API.get('/materias')]);
    if (!docentes.length) {
        cont.innerHTML = '<div class="tarjeta"><p class="vacio">Todavía no hay docentes.</p></div>';
        return;
    }
    if (!docentes.some((d) => d.id_usuario === docenteAsig)) docenteAsig = docentes[0].id_usuario;
    cont.innerHTML = `<div class="tarjeta">
        <h2 style="margin-bottom:4px">Docentes a materias</h2>
        <div class="filtros">
            <div class="campo"><label for="as-d-docente">Docente</label><select id="as-d-docente">${docentes.map((d) =>
                `<option value="${d.id_usuario}">${esc(d.apellido)}, ${esc(d.nombre)} (${d.materias.length} ${d.materias.length === 1 ? 'materia' : 'materias'})${d.activo ? '' : ' · desactivada'}</option>`).join('')}</select></div>
            <div class="campo"><label for="as-d-buscar">Buscar materia</label><input type="text" id="as-d-buscar" placeholder="Nombre de la materia"></div>
        </div>
        <form id="as-d-form"><div id="as-d-lista"></div>
        <div class="acciones"><button class="btn" type="submit">Guardar materias del docente</button></div></form>
    </div>`;
    const select = cont.querySelector('#as-d-docente');
    select.value = docenteAsig;
    const dibujar = () => {
        const d = docentes.find((x) => x.id_usuario === Number(select.value));
        docenteAsig = d.id_usuario;
        const suyas = new Set(d.materias);
        const filtro = cont.querySelector('#as-d-buscar').value.trim().toLowerCase();
        const visibles = materias.filter((m) => !filtro || m.nombre.toLowerCase().includes(filtro));
        const grupos = {};
        for (const m of visibles) (grupos[m.curso] ||= []).push(m);
        // Las materias que no se ven por el filtro igual se mandan al guardar (para no quitarlas sin querer).
        const ocultas = materias.filter((m) => !visibles.includes(m) && suyas.has(m.id_materia));
        cont.querySelector('#as-d-lista').innerHTML = (Object.keys(grupos).length ? Object.entries(grupos).map(([curso, lista]) => `<div class="grupo-checks"><h3>${esc(curso)}</h3>
            ${lista.map((m) => {
                const otros = m.docentes.filter((x) => x.id_usuario !== d.id_usuario);
                return `<label class="casilla"><input type="checkbox" name="as-mat" value="${m.id_materia}" ${suyas.has(m.id_materia) ? 'checked' : ''}>
                    <span>${esc(m.nombre)} ${etiquetaTipo(m.tipo)} ${m.activa ? '' : etiqueta('inactivo')}
                    <span class="otros">${otros.length ? 'También: ' + otros.map((x) => esc(`${x.apellido}, ${x.nombre}`)).join(' · ') : (suyas.has(m.id_materia) ? '' : '· Sin docente')}</span></span></label>`;
            }).join('')}</div>`).join('') : '<p class="vacio">No hay materias con ese nombre.</p>')
            + ocultas.map((m) => `<input type="hidden" name="as-mat-oculta" value="${m.id_materia}">`).join('');
    };
    select.addEventListener('change', dibujar);
    let espera;
    cont.querySelector('#as-d-buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(dibujar, 200); });
    cont.querySelector('#as-d-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const ids = [...cont.querySelectorAll('input[name="as-mat"]:checked, input[name="as-mat-oculta"]')].map((c) => Number(c.value));
        const d = docentes.find((x) => x.id_usuario === docenteAsig);
        intentar(async () => {
            const r = await API.put(`/asignaciones/docentes/${d.id_usuario}`, { materias: ids });
            mostrarMensaje(`Guardado: ${d.nombre} ${d.apellido} dicta ${r.materias} ${r.materias === 1 ? 'materia' : 'materias'}${r.nuevas ? ` (se le avisó de ${r.nuevas} nueva${r.nuevas === 1 ? '' : 's'})` : ''}`, 'ok');
            await cargarAsignaciones();
        });
    });
    dibujar();
};

// ---------- Preceptores a cursos ----------
let preceptorAsig = null;
const vistaPreceptoresAsig = async () => {
    const cont = document.querySelector('#as-contenido');
    const preceptores = await API.get('/asignaciones/preceptores');
    if (!preceptores.length) {
        cont.innerHTML = '<div class="tarjeta"><p class="vacio">Todavía no hay preceptores.</p></div>';
        return;
    }
    if (!preceptores.some((p) => p.id_usuario === preceptorAsig)) preceptorAsig = preceptores[0].id_usuario;
    const anios = [...new Set(cursosAdmin.map((c) => c.anio))].sort((a, b) => a - b);
    cont.innerHTML = `<div class="tarjeta">
        <h2 style="margin-bottom:4px">Preceptores a cursos</h2>
        <div class="filtros"><div class="campo"><label for="as-p-prec">Preceptor/a</label><select id="as-p-prec">${preceptores.map((p) =>
            `<option value="${p.id_usuario}">${esc(p.apellido)}, ${esc(p.nombre)} (${p.cursos.length} ${p.cursos.length === 1 ? 'curso' : 'cursos'})</option>`).join('')}</select></div></div>
        <form id="as-p-form"><div id="as-p-lista"></div>
        <div class="acciones"><button class="btn" type="submit">Guardar cursos del preceptor</button></div></form>
    </div>`;
    const select = cont.querySelector('#as-p-prec');
    select.value = preceptorAsig;
    const dibujar = () => {
        const p = preceptores.find((x) => x.id_usuario === Number(select.value));
        preceptorAsig = p.id_usuario;
        const suyos = new Set(p.cursos);
        cont.querySelector('#as-p-lista').innerHTML = anios.length ? anios.map((a) => `<div class="grupo-checks"><h3>${a}° año</h3>
            ${cursosAdmin.filter((c) => c.anio === a).map((c) => `<label class="casilla"><input type="checkbox" name="as-cur" value="${c.id_curso}" ${suyos.has(c.id_curso) ? 'checked' : ''}>
                <span>${esc(c.nombre)} ${c.activo ? '' : etiqueta('inactivo')} <span class="otros">${c.preceptores.filter((x) => x.id_usuario !== p.id_usuario).map((x) => esc(`${x.apellido}, ${x.nombre}`)).join(' · ') || (suyos.has(c.id_curso) ? '' : '· Sin preceptor')}</span></span></label>`).join('')}</div>`).join('')
            : '<p class="vacio">Todavía no hay cursos.</p>';
    };
    select.addEventListener('change', dibujar);
    cont.querySelector('#as-p-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const ids = [...cont.querySelectorAll('input[name="as-cur"]:checked')].map((c) => Number(c.value));
        const p = preceptores.find((x) => x.id_usuario === preceptorAsig);
        intentar(async () => {
            await API.put(`/asignaciones/preceptores/${p.id_usuario}`, { cursos: ids });
            mostrarMensaje(`Guardado: ${p.nombre} ${p.apellido} tiene ${ids.length} ${ids.length === 1 ? 'curso' : 'cursos'}`, 'ok');
            await cargarAsignaciones();
        });
    });
    dibujar();
};

Object.assign(window, { iniciarAsignaciones, cargarAsignaciones });
