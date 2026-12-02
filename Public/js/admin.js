// admin.js: panel del administrador (usuarios, cursos, materias, planillas, cuestionarios y resultados generales).
// El apartado Asignaciones está en asignaciones.js.

let materiasAdmin = [];
let cursosAdmin = [];
const cargarCursosAdmin = async () => { cursosAdmin = await API.get('/cursos'); return cursosAdmin; };
const opcionesCursos = (seleccionado, vacio = 'Sin curso') => `<option value="">${esc(vacio)}</option>` + opcionesCursosPorAnio(cursosAdmin, seleccionado);

async function iniciarAdministrador() {
    const usuario = await exigirSesion(['administrador']);
    if (!usuario) return;
    window.usuarioActual = usuario;

    let temporizador;
    document.querySelector('#u-buscar').addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(cargarUsuarios, 300); });
    document.querySelector('#u-rol').addEventListener('change', cargarUsuarios);
    document.querySelector('#u-activo').addEventListener('change', cargarUsuarios);
    for (const sel of ['#u-curso', '#u-anio', '#u-esp']) document.querySelector(sel).addEventListener('change', cargarUsuarios);
    document.querySelector('#b-nuevo-curso').addEventListener('click', () => formularioCurso());
    document.querySelector('#tabla-cursos').addEventListener('click', alHacerClicCurso);
    document.querySelector('#m-filtro-curso').addEventListener('change', cargarMaterias);
    document.querySelector('#m-filtro-tipo').addEventListener('change', cargarMaterias);
    iniciarAsignaciones();
    for (const sel of ['#pl-curso', '#pl-vista', '#pl-materia']) document.querySelector(sel).addEventListener('change', cargarPlanillasAdmin);
    await cargarCursosAdmin();
    llenarFiltrosCurso();
    document.querySelector('#b-nuevo-usuario').addEventListener('click', () => formularioUsuario());
    document.querySelector('#tabla-usuarios').addEventListener('click', alHacerClicUsuario);
    document.querySelector('#b-nueva-materia').addEventListener('click', () => formularioMateria());
    document.querySelector('#tabla-materias').addEventListener('click', alHacerClicMateria);
    document.querySelector('#c-materia').addEventListener('change', cargarCuestionariosAdmin);
    document.querySelector('#c-estado').addEventListener('change', cargarCuestionariosAdmin);
    document.querySelector('#r-anio').addEventListener('change', (e) => verResultadosDe(e.target.value));
    document.querySelector('#r-curso').addEventListener('change', (e) => verResultadosDe(filtroResultados.anio, e.target.value));
    document.querySelector('[data-panel="resultados"]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-ver-anio]');
        if (b) { verResultadosDe(b.dataset.verAnio, b.dataset.verCurso || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });

    activarTabs({
        porDefecto: 'usuarios',
        alCambiar: (nombre) => {
            if (nombre === 'usuarios') cargarUsuarios();
            if (nombre === 'cursos') cargarCursos();
            if (nombre === 'asignaciones') cargarAsignaciones();
            if (nombre === 'materias') cargarMaterias();
            if (nombre === 'planillas') cargarPlanillasAdmin();
            if (nombre === 'cuestionarios') cargarCuestionariosAdmin();
            if (nombre === 'resultados') cargarResultadosGenerales();
        }
    });
}

// ---------- Usuarios ----------
let usuariosCargados = [];
const cargarUsuarios = () => intentar(async () => {
    const tabla = document.querySelector('#tabla-usuarios');
    mostrarCargando(tabla);
    const filtros = new URLSearchParams();
    for (const [parametro, selector] of [['q', '#u-buscar'], ['rol', '#u-rol'], ['activo', '#u-activo'], ['curso', '#u-curso'], ['anio', '#u-anio'], ['especialidad', '#u-esp']]) {
        const valor = document.querySelector(selector).value.trim();
        if (valor) filtros.set(parametro, valor);
    }
    usuariosCargados = await API.get(`/usuarios?${filtros}`);
    if (!usuariosCargados.length) return mostrarVacio(tabla, 'No se encontraron usuarios con esos filtros.');
    tabla.innerHTML = `<p class="meta" style="margin-bottom:8px">${usuariosCargados.length} ${usuariosCargados.length === 1 ? 'persona' : 'personas'}</p><table><thead><tr><th>Apellido y nombre</th><th>Correo</th><th>Rol</th><th>Curso</th><th>Estado</th><th>Alta</th><th></th></tr></thead>
        <tbody>${usuariosCargados.map((u) => `<tr>
            <td>${esc(u.apellido)}, ${esc(u.nombre)}</td><td>${esc(u.email)}</td>
            <td><span class="etiqueta etiqueta-rol">${esc(NOMBRES_ROL[u.rol])}</span></td>
            <td>${u.rol === 'estudiante' ? (u.curso ? esc(u.curso) : '<span class="texto-alerta">Sin curso</span>') : '<span class="meta">—</span>'}</td>
            <td>${etiqueta(u.activo ? 'activo' : 'inactivo')}</td><td>${esc(fmtFecha(u.creado_en))}</td>
            <td style="white-space:nowrap"><button class="btn btn-sec btn-chico" data-accion="editar" data-id="${u.id_usuario}">Editar</button>
            ${u.id_usuario === window.usuarioActual.id_usuario ? '' : (u.activo
                ? `<button class="btn btn-sec btn-chico" data-accion="desactivar" data-id="${u.id_usuario}">Desactivar</button>`
                : `<button class="btn btn-sec btn-chico" data-accion="activar" data-id="${u.id_usuario}">Activar</button>`)}
            ${u.rol === 'administrador' || u.id_usuario === window.usuarioActual.id_usuario ? '' : `<button class="btn btn-sec btn-chico" data-accion="eliminar" data-id="${u.id_usuario}">Eliminar</button>`}</td></tr>`).join('')}</tbody></table>`;
});

const alHacerClicUsuario = async (evento) => {
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;
    const u = usuariosCargados.find((x) => x.id_usuario === Number(boton.dataset.id));
    if (boton.dataset.accion === 'editar') return formularioUsuario(u);
    if (boton.dataset.accion === 'desactivar') {
        if (!(await confirmar(`${u.nombre} ${u.apellido} no va a poder ingresar más. Sus datos y notas se conservan.`, { textoSi: 'Desactivar', peligro: true }))) return;
        await intentar(async () => { await API.del(`/usuarios/${u.id_usuario}`); mostrarMensaje('Cuenta desactivada', 'ok'); cargarUsuarios(); });
    }
    if (boton.dataset.accion === 'eliminar') {
        if (!(await confirmar(`Se elimina definitivamente la cuenta de ${u.nombre} ${u.apellido}. Solo se puede si no tiene cuestionarios ni intentos; si los tiene, desactivala.`, { textoSi: 'Eliminar', peligro: true }))) return;
        await intentar(async () => { await API.del(`/usuarios/${u.id_usuario}?definitivo=1`); mostrarMensaje('Cuenta eliminada', 'ok'); cargarUsuarios(); });
        return;
    }
    if (boton.dataset.accion === 'activar') {
        await intentar(async () => { await API.put(`/usuarios/${u.id_usuario}`, { activo: true }); mostrarMensaje('Cuenta activada', 'ok'); cargarUsuarios(); });
    }
};

const formularioUsuario = (u = null) => {
    const d = formularioUsuarioModal(u);
    d.querySelector('#u-f-rol')?.addEventListener('change', (e) => { d.querySelector('[data-solo-estudiante]').hidden = e.target.value !== 'estudiante'; });
};
const formularioUsuarioModal = (u = null) => abrirModal({
    titulo: u ? 'Editar usuario' : 'Nuevo usuario',
    cuerpo: `
        ${u ? `<p class="meta" style="margin-bottom:12px">Rol: ${esc(NOMBRES_ROL[u.rol])} (no se puede cambiar).</p>` : `
        <div class="campo"><label for="u-f-rol">Rol</label><select id="u-f-rol" name="rol"><option value="estudiante">Estudiante</option><option value="docente">Docente</option><option value="preceptor">Preceptor/a</option></select></div>`}
        <div class="campo" data-solo-estudiante ${u && u.rol !== 'estudiante' ? 'hidden' : ''}><label for="u-f-curso">Curso</label><select id="u-f-curso" name="id_curso">${opcionesCursos(u?.id_curso ?? null)}</select></div>
        ${u?.rol === 'preceptor' ? '' : ''}
        <div class="fila-campos">
            <div class="campo"><label for="u-f-nombre">Nombre</label><input type="text" id="u-f-nombre" name="nombre" maxlength="80" value="${esc(u?.nombre)}" required></div>
            <div class="campo"><label for="u-f-apellido">Apellido</label><input type="text" id="u-f-apellido" name="apellido" maxlength="80" value="${esc(u?.apellido)}" required></div>
        </div>
        <div class="campo"><label for="u-f-email">Correo electrónico</label><input type="email" id="u-f-email" name="email" maxlength="150" value="${esc(u?.email)}" required></div>
        <div class="campo"><label for="u-f-clave">${u ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}</label><input type="password" id="u-f-clave" name="password" autocomplete="new-password" ${u ? '' : 'required'}><small>Mínimo 8 caracteres, con letras y números.</small></div>
        ${u ? `<label class="casilla"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Cuenta activa</label>` : ''}`,
    onGuardar: async (form) => {
        const cuerpo = { nombre: form.elements.nombre.value, apellido: form.elements.apellido.value, email: form.elements.email.value };
        const rol = u ? u.rol : form.elements.rol.value;
        if (rol === 'estudiante') cuerpo.id_curso = form.elements.id_curso.value ? Number(form.elements.id_curso.value) : null;
        if (form.elements.password.value) cuerpo.password = form.elements.password.value;
        if (u) { cuerpo.activo = form.elements.activo.checked; await API.put(`/usuarios/${u.id_usuario}`, cuerpo); }
        else { cuerpo.rol = form.elements.rol.value; await API.post('/usuarios', cuerpo); }
        mostrarMensaje(u ? 'Usuario actualizado' : 'Usuario creado', 'ok');
        cargarUsuarios();
    }
});

// ---------- Materias ----------
const cargarMaterias = () => intentar(async () => {
    const tabla = document.querySelector('#tabla-materias');
    mostrarCargando(tabla);
    const f = new URLSearchParams();
    if (document.querySelector('#m-filtro-curso').value) f.set('curso', document.querySelector('#m-filtro-curso').value);
    if (document.querySelector('#m-filtro-tipo').value) f.set('tipo', document.querySelector('#m-filtro-tipo').value);
    materiasAdmin = await API.get(`/materias?${f}`);
    if (!materiasAdmin.length) return mostrarVacio(tabla, f.toString() ? 'No hay materias con esos filtros.' : 'Todavía no hay materias. Creá la primera con el botón “Nueva materia”.');
    tabla.innerHTML = `<table><thead><tr><th>Materia</th><th>Tipo</th><th>Quiénes la cursan</th><th>Especialidad</th><th>Docentes</th><th class="num">Cuestionarios</th><th class="num">Tareas</th><th>Estado</th><th></th></tr></thead>
        <tbody>${materiasAdmin.map((m) => `<tr>
            <td><strong>${esc(m.nombre)}</strong>${m.descripcion ? `<br><span class="meta">${esc(m.descripcion)}</span>` : ''}</td><td>${etiquetaTipo(m.tipo)}</td>
            <td>${esc(m.curso)}${m.en_conjunto ? ' <span class="etiqueta etiqueta-conjunto">En conjunto</span>' : ''}</td><td>${esc(m.especialidad || 'Formación general')}</td>
            <td>${m.docentes.length ? m.docentes.map((d) => esc(`${d.apellido}, ${d.nombre}`)).join('<br>') : '<span class="texto-alerta">Sin docente</span>'}</td>
            <td class="num">${m.cuestionarios}</td><td class="num">${m.tareas}</td><td>${etiqueta(m.activa ? 'activo' : 'inactivo')}</td>
            <td style="white-space:nowrap"><button class="btn btn-sec btn-chico" data-accion="editar" data-id="${m.id_materia}">Editar</button>
            <button class="btn btn-sec btn-chico" data-accion="eliminar" data-id="${m.id_materia}">Eliminar</button></td></tr>`).join('')}</tbody></table>`;
});

const alHacerClicMateria = async (evento) => {
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;
    const m = materiasAdmin.find((x) => x.id_materia === Number(boton.dataset.id));
    if (boton.dataset.accion === 'editar') return formularioMateria(m);
    if (!(await confirmar(`Se elimina la materia “${m.nombre}”. Si ya tiene cuestionarios, el sistema te va a pedir que la desactives en su lugar.`, { textoSi: 'Eliminar', peligro: true }))) return;
    await intentar(async () => { await API.del(`/materias/${m.id_materia}`); mostrarMensaje('Materia eliminada', 'ok'); cargarMaterias(); });
};

// Grupos para elegir una clase en conjunto: mismo año y especialidad (1° A y B; 7° Programación: burbujas 1 y 2).
const gruposDeBurbujas = (cursos) => {
    const grupos = new Map();
    for (const c of cursos) {
        const clave = `${c.anio}|${c.especialidad}`;
        if (!grupos.has(clave)) grupos.set(clave, { titulo: `${c.anio}° ${c.especialidad || 'Ciclo básico'}`, cursos: [] });
        grupos.get(clave).cursos.push(c);
    }
    return [...grupos.values()];
};

const formularioMateria = async (m = null) => {
    let docentes;
    try { [docentes] = await Promise.all([API.get('/usuarios?rol=docente&activo=1'), cargarCursosAdmin()]); } catch (error) { return mostrarMensaje(error.message, 'error'); }
    const asignados = new Set((m?.docentes || []).map((d) => d.id_usuario));
    const elegidos = new Set(m?.ids_cursos || []);
    const aniosElegidos = new Set(m?.anios || []);
    const alcance = !m ? 'anio' : (aniosElegidos.size ? 'anio' : (elegidos.size === 0 ? 'general' : (elegidos.size === 1 ? 'una' : 'conjunto')));
    const grupos = gruposDeBurbujas(cursosAdmin);
    const d = abrirModal({
        titulo: m ? 'Editar materia' : 'Nueva materia',
        cuerpo: `
            <div class="campo"><label for="m-nombre">Nombre de la materia <span class="obligatorio">(obligatorio)</span></label><input type="text" id="m-nombre" name="nombre" maxlength="100" value="${esc(m?.nombre)}" placeholder="Ej.: Bases de Datos" required aria-required="true"></div>
            <div class="fila-campos">
                <div class="campo"><label for="m-tipo">Tipo de materia</label><select id="m-tipo" name="tipo">${ORDEN_TIPO.map((t) => `<option value="${t}" ${(m?.tipo || 'curricular') === t ? 'selected' : ''}>${NOMBRES_TIPO[t]}</option>`).join('')}</select></div>
                <div class="campo"><label for="m-esp">Especialidad</label><input type="text" id="m-esp" name="especialidad" maxlength="60" list="lista-esp-materia" value="${esc(m?.especialidad)}" placeholder="Vacía = formación general">
                    <datalist id="lista-esp-materia">${[...new Set(['ADO', 'IPP', 'Programación', ...cursosAdmin.map((x) => x.especialidad), ...materiasAdmin.map((x) => x.especialidad)].filter(Boolean))].map((a) => `<option value="${esc(a)}">`).join('')}</datalist></div>
            </div>
            <div class="campo"><label for="m-desc">Descripción <span class="opcional">(opcional)</span></label><input type="text" id="m-desc" name="descripcion" maxlength="255" value="${esc(m?.descripcion)}"></div>
            <fieldset class="campo"><legend>¿Quiénes la cursan?</legend>
                <div class="alcance-opciones">
                    <label class="casilla"><input type="radio" name="alcance" value="anio" ${alcance === 'anio' ? 'checked' : ''}> Todo el año</label>
                    <label class="casilla"><input type="radio" name="alcance" value="una" ${alcance === 'una' ? 'checked' : ''}> Un curso o burbuja</label>
                    <label class="casilla"><input type="radio" name="alcance" value="conjunto" ${alcance === 'conjunto' ? 'checked' : ''}> En conjunto (varios cursos o burbujas)</label>
                    <label class="casilla"><input type="radio" name="alcance" value="general" ${alcance === 'general' ? 'checked' : ''}> General (todos los años)</label>
                </div>
                <div class="alcance-detalle" data-alcance="anio">
                    <div class="anios-checks">${[1, 2, 3, 4, 5, 6, 7].map((a) => `<label class="casilla"><input type="checkbox" name="anios" value="${a}" ${aniosElegidos.has(a) ? 'checked' : ''}> ${a}° año</label>`).join('')}</div>
                    <p class="meta" id="m-anios-resumen"></p>
                </div>
                <div class="alcance-detalle" data-alcance="una">
                    <label for="m-curso" class="sr-only">Curso</label>
                    <select id="m-curso" name="curso_unico">${cursosAdmin.length ? opcionesCursosPorAnio(cursosAdmin, elegidos.size === 1 ? [...elegidos][0] : null) : '<option value="">(Primero creá los cursos)</option>'}</select>
                </div>
                <div class="alcance-detalle" data-alcance="conjunto">
                    ${grupos.length ? grupos.map((g) => `<div class="grupo-checks"><h3>${esc(g.titulo)} ${g.cursos.length > 1 ? `<button type="button" class="btn-enlace" data-todas="${g.cursos.map((c) => c.id_curso).join(',')}">Marcar todos</button>` : ''}</h3>
                        ${g.cursos.map((c) => `<label class="casilla"><input type="checkbox" name="cursos" value="${c.id_curso}" ${elegidos.has(c.id_curso) ? 'checked' : ''}> ${esc(c.nombre)}${c.activo ? '' : ' (inactivo)'}</label>`).join('')}</div>`).join('')
                        : '<p class="meta">Primero creá los cursos en la pestaña Cursos.</p>'}
                </div>
            </fieldset>
            <fieldset class="campo"><legend>Docentes que la dictan</legend>
                <div class="lista-docentes">${docentes.length ? docentes.map((x) => `<label class="casilla"><input type="checkbox" name="docentes" value="${x.id_usuario}" ${asignados.has(x.id_usuario) ? 'checked' : ''}> ${esc(x.apellido)}, ${esc(x.nombre)}</label>`).join('') : '<p class="meta">Todavía no hay docentes activos.</p>'}</div>
            </fieldset>
            ${m ? `<label class="casilla"><input type="checkbox" name="activa" ${m.activa ? 'checked' : ''}> Materia activa</label>` : ''}`,
        onGuardar: async (form) => {
            const tipoAlcance = form.elements.alcance.value;
            let cursos = [];
            let anios = [];
            if (tipoAlcance === 'anio') {
                anios = [...form.querySelectorAll('input[name="anios"]:checked')].map((c) => Number(c.value));
                if (!anios.length) throw new Error('Marcá el año (o los años) que cursan la materia');
            } else if (tipoAlcance === 'una') {
                if (!form.elements.curso_unico.value) throw new Error('Elegí el curso de la materia (o marcá “General”)');
                cursos = [Number(form.elements.curso_unico.value)];
            } else if (tipoAlcance === 'conjunto') {
                cursos = [...form.querySelectorAll('input[name="cursos"]:checked')].map((c) => Number(c.value));
                if (cursos.length < 2) throw new Error('Para una clase en conjunto marcá al menos dos cursos o burbujas');
            }
            const cuerpo = {
                nombre: form.elements.nombre.value, descripcion: form.elements.descripcion.value, tipo: form.elements.tipo.value,
                especialidad: form.elements.especialidad.value, cursos, anios,
                docentes: [...form.querySelectorAll('input[name="docentes"]:checked')].map((c) => Number(c.value))
            };
            if (m) { cuerpo.activa = form.elements.activa.checked; await API.put(`/materias/${m.id_materia}`, cuerpo); }
            else await API.post('/materias', cuerpo);
            mostrarMensaje(m ? 'Materia actualizada' : 'Materia creada', 'ok');
            cargarMaterias();
        }
    });
    if (!d) return;
    const mostrarAlcance = () => {
        const elegido = d.querySelector('input[name="alcance"]:checked').value;
        d.querySelectorAll('[data-alcance]').forEach((x) => { x.hidden = x.dataset.alcance !== elegido; });
    };
    d.querySelectorAll('input[name="alcance"]').forEach((r) => r.addEventListener('change', mostrarAlcance));
    // "Todo el año": muestra a qué cursos llega hoy (los del año y, si la materia tiene especialidad, de esa especialidad).
    const resumirAnios = () => {
        const anios = [...d.querySelectorAll('input[name="anios"]:checked')].map((c) => Number(c.value));
        const esp = d.querySelector('#m-esp').value.trim().toLocaleLowerCase('es');
        const cursos = cursosAdmin.filter((c) => anios.includes(c.anio) && (!esp || c.especialidad.toLocaleLowerCase('es') === esp));
        const total = cursos.reduce((n, c) => n + (c.estudiantes || 0), 0);
        d.querySelector('#m-anios-resumen').innerHTML = !anios.length ? 'Marcá uno o más años.'
            : cursos.length ? `Llega a <strong>${cursos.map((c) => esc(c.nombre)).join(', ')}</strong> (${total} ${total === 1 ? 'estudiante' : 'estudiantes'}). Los cursos que se creen después en ese año entran solos.`
                : `Todavía no hay cursos ${esp ? 'de esa especialidad ' : ''}en ese año: cuando los crees, entran solos.`;
    };
    d.querySelectorAll('input[name="anios"]').forEach((c) => c.addEventListener('change', resumirAnios));
    d.querySelector('#m-esp').addEventListener('input', resumirAnios);
    resumirAnios();
    // Al elegir el curso, la especialidad se completa con la del curso (si todavía está vacía).
    const completarEspecialidad = (idCurso) => {
        const campo = d.querySelector('#m-esp');
        const curso = cursosAdmin.find((c) => c.id_curso === Number(idCurso));
        if (campo && !campo.value.trim() && curso?.especialidad) campo.value = curso.especialidad;
    };
    d.querySelector('#m-curso')?.addEventListener('change', (e) => completarEspecialidad(e.target.value));
    d.querySelectorAll('input[name="cursos"]').forEach((c) => c.addEventListener('change', () => { if (c.checked) completarEspecialidad(c.value); }));
    d.querySelectorAll('[data-todas]').forEach((b) => b.addEventListener('click', () => {
        const ids = b.dataset.todas.split(',');
        d.querySelectorAll('input[name="cursos"]').forEach((c) => { if (ids.includes(c.value)) c.checked = true; });
        completarEspecialidad(ids[0]);
    }));
    mostrarAlcance();
};

// ---------- Cuestionarios (solo consulta) ----------
const cargarCuestionariosAdmin = () => intentar(async () => {
    const tabla = document.querySelector('#tabla-cuestionarios');
    const selectMateria = document.querySelector('#c-materia');
    if (selectMateria.options.length === 1) {
        const materias = await API.get('/materias');
        selectMateria.innerHTML += materias.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('');
    }
    mostrarCargando(tabla);
    const filtros = new URLSearchParams();
    if (selectMateria.value) filtros.set('materia', selectMateria.value);
    if (document.querySelector('#c-estado').value) filtros.set('estado', document.querySelector('#c-estado').value);
    const lista = await API.get(`/cuestionarios?${filtros}`);
    if (!lista.length) return mostrarVacio(tabla, 'No hay cuestionarios con esos filtros.');
    tabla.innerHTML = `<table><thead><tr><th>Título</th><th>Materia</th><th>Docente</th><th>Estado</th><th class="num">Preguntas</th><th class="num">Intentos</th><th>Cierre</th><th></th></tr></thead>
        <tbody>${lista.map((c) => `<tr><td><strong>${esc(c.titulo)}</strong></td><td>${esc(c.materia)}</td><td>${esc(c.docente)}</td><td>${etiqueta(c.estado)}</td>
            <td class="num">${c.cantidad_preguntas}</td><td class="num">${c.cantidad_intentos}</td><td>${esc(fmtFecha(c.fecha_cierre))}</td>
            <td>${c.estado === 'borrador' ? '' : `<a class="btn btn-sec btn-chico" href="resultados.html?cuestionario=${c.id_cuestionario}">Resultados</a>`}</td></tr>`).join('')}</tbody></table>`;
});

// ---------- Resultados generales y auditoría ----------
// Con cientos de estudiantes no sirve una sola lista: se eligen el año y el curso, y hay un resumen por curso.
const filtroResultados = { anio: '', curso: '' };

const llenarFiltrosResultados = () => {
    const sAnio = document.querySelector('#r-anio');
    const sCurso = document.querySelector('#r-curso');
    const anios = [...new Set(cursosAdmin.map((c) => c.anio))].sort((a, b) => a - b);
    sAnio.innerHTML = '<option value="">Toda la escuela</option>' + anios.map((a) => `<option value="${a}">${a}° año</option>`).join('');
    sAnio.value = filtroResultados.anio;
    const delAnio = cursosAdmin.filter((c) => String(c.anio) === filtroResultados.anio);
    sCurso.innerHTML = filtroResultados.anio
        ? `<option value="">Todos los cursos de ${filtroResultados.anio}° año</option>` + delAnio.map((c) => `<option value="${c.id_curso}">${esc(c.nombre)}</option>`).join('')
        : '<option value="">Primero elegí el año</option>';
    sCurso.disabled = !filtroResultados.anio;
    sCurso.value = filtroResultados.curso;
};

const verResultadosDe = (anio, curso = '') => {
    filtroResultados.anio = anio ? String(anio) : '';
    filtroResultados.curso = curso ? String(curso) : '';
    cargarResultadosGenerales();
};

// Promedio de varios cursos a partir de cada promedio y su cantidad de entregas.
const promedioPonderado = (filas) => {
    const entregas = filas.reduce((n, f) => n + Number(f.entregas), 0);
    return entregas ? filas.reduce((n, f) => n + Number(f.promedio || 0) * Number(f.entregas), 0) / entregas : null;
};
const notaConAlerta = (nota) => (nota === null || nota === undefined ? '—' : `<span class="${Number(nota) < 6 ? 'texto-alerta' : ''}">${fmtNota(nota)}</span>`);

const cargarResultadosGenerales = () => intentar(async () => {
    if (!cursosAdmin.length) await cargarCursosAdmin();
    llenarFiltrosResultados();
    const f = new URLSearchParams();
    if (filtroResultados.curso) f.set('curso', filtroResultados.curso);
    else if (filtroResultados.anio) f.set('anio', filtroResultados.anio);
    const [{ cuestionarios, totales, por_curso: porCurso, seleccion }, auditoria] = await Promise.all([API.get(`/resultados?${f}`), API.get(`/auditoria?${f}`)]);
    document.querySelector('#r-mostrando').innerHTML = `Mostrando: <strong>${esc(seleccion ? seleccion.nombre : 'toda la escuela')}</strong>`
        + (seleccion ? ' · <button type="button" class="btn-enlace" data-ver-anio="">Volver a toda la escuela</button>' : '');
    document.querySelector('#totales').innerHTML = `
        <div class="dato"><strong>${totales.estudiantes}</strong><span>Estudiantes activos</span></div>
        <div class="dato"><strong>${totales.docentes}</strong><span>Docentes activos</span></div>
        <div class="dato"><strong>${totales.cuestionarios_publicados}</strong><span>Cuestionarios publicados</span></div>
        <div class="dato"><strong>${totales.entregas}</strong><span>Exámenes corregidos</span></div>
        <div class="dato"><strong>${fmtNota(totales.promedio_general)}</strong><span>Promedio</span></div>`;

    // Resumen por año y curso (si ya se eligió un curso, no hace falta).
    const tarjetaCursos = document.querySelector('#r-tarjeta-cursos');
    tarjetaCursos.hidden = Boolean(filtroResultados.curso);
    const tablaCursos = document.querySelector('#tabla-por-curso');
    if (!porCurso.length) mostrarVacio(tablaCursos, 'Todavía no hay cursos.');
    else {
        const anios = [...new Set(porCurso.map((c) => c.anio))];
        const fila = (c) => `<tr><td style="padding-left:22px">${esc(c.nombre)}${c.activo ? '' : ' ' + etiqueta('inactivo')}</td><td class="num">${c.estudiantes}</td><td class="num">${c.entregas}</td>
            <td class="num">${notaConAlerta(c.promedio)}</td><td class="num">${c.aprobados}</td><td class="num">${c.desaprobados}</td>
            <td><button type="button" class="btn btn-sec btn-chico" data-ver-anio="${c.anio}" data-ver-curso="${c.id_curso}">Ver</button></td></tr>`;
        tablaCursos.innerHTML = `<table><thead><tr><th>Año / curso</th><th class="num">Estudiantes</th><th class="num">Exámenes corregidos</th><th class="num">Promedio</th><th class="num">Aprobados</th><th class="num">Desaprobados</th><th></th></tr></thead>
            <tbody>${anios.map((a) => {
                const del = porCurso.filter((c) => c.anio === a);
                const suma = (campo) => del.reduce((n, c) => n + Number(c[campo]), 0);
                return `<tr class="fila-grupo"><th>${a}° año <span class="meta">(${del.length} ${del.length === 1 ? 'curso' : 'cursos'})</span></th><th class="num">${suma('estudiantes')}</th><th class="num">${suma('entregas')}</th>
                    <th class="num">${notaConAlerta(promedioPonderado(del))}</th><th class="num">${suma('aprobados')}</th><th class="num">${suma('desaprobados')}</th>
                    <th>${filtroResultados.anio ? '' : `<button type="button" class="btn btn-sec btn-chico" data-ver-anio="${a}">Ver ${a}° año</button>`}</th></tr>${del.map(fila).join('')}`;
            }).join('')}</tbody></table>`;
    }

    const tabla = document.querySelector('#tabla-estadisticas');
    if (!cuestionarios.length) mostrarVacio(tabla, seleccion ? 'No hay cuestionarios en las materias de esos cursos.' : 'Todavía no hay cuestionarios.');
    else tabla.innerHTML = `<table><thead><tr><th>Cuestionario</th><th>Materia</th><th>Quiénes la cursan</th><th>Docente</th><th>Estado</th><th class="num">Entregas</th><th class="num">Promedio</th><th class="num">Máx.</th><th class="num">Mín.</th><th class="num">Aprob.</th><th class="num">Desaprob.</th><th></th></tr></thead>
        <tbody>${cuestionarios.map((c) => `<tr><td><strong>${esc(c.titulo)}</strong></td><td>${esc(c.materia)}</td><td>${esc(c.cursos_materia)}</td><td>${esc(c.docente)}</td><td>${etiqueta(c.estado)}</td>
            <td class="num">${c.entregas}</td><td class="num">${notaConAlerta(c.nota_promedio)}</td><td class="num">${fmtNota(c.nota_maxima)}</td><td class="num">${fmtNota(c.nota_minima)}</td>
            <td class="num">${c.aprobados}</td><td class="num">${c.desaprobados}</td>
            <td>${c.estado === 'borrador' ? '' : `<a class="btn btn-sec btn-chico" href="resultados.html?cuestionario=${c.id_cuestionario}${filtroResultados.curso ? `&curso=${filtroResultados.curso}` : ''}">Detalle</a>`}</td></tr>`).join('')}</tbody></table>`;
    const tablaAud = document.querySelector('#tabla-auditoria');
    if (!auditoria.length) mostrarVacio(tablaAud, 'Todavía no se modificó ninguna nota.');
    else tablaAud.innerHTML = `<table><thead><tr><th>Fecha</th><th>Estudiante</th><th>Curso</th><th>Cuestionario</th><th class="num">Nota anterior</th><th class="num">Nota nueva</th><th>Observación</th><th>Modificó</th></tr></thead>
        <tbody>${auditoria.map((a) => `<tr><td>${esc(fmtFecha(a.modificado_en))}</td><td>${esc(a.estudiante)}</td><td>${esc(a.curso)}</td><td>${esc(a.cuestionario)}</td>
            <td class="num">${fmtNota(a.nota_anterior)}</td><td class="num"><strong>${fmtNota(a.nota_nueva)}</strong></td><td>${esc(a.observacion_nueva || '')}</td><td>${esc(a.modificado_por || '—')}</td></tr>`).join('')}</tbody></table>`;
});

// ---------- Cursos ----------
const llenarFiltrosCurso = () => {
    // Agrupadas por año, para encontrar el curso rápido aunque haya muchos.
    const opciones = opcionesCursosPorAnio(cursosAdmin);
    document.querySelector('#u-curso').innerHTML = '<option value="">Todos</option><option value="sin">Estudiantes sin curso</option>' + opciones;
    document.querySelector('#m-filtro-curso').innerHTML = '<option value="">Todos</option>' + opciones;
    document.querySelector('#pl-curso').innerHTML = cursosAdmin.length ? opciones : '<option value="">(Todavía no hay cursos)</option>';
    const especialidades = [...new Set(cursosAdmin.map((c) => c.especialidad).filter(Boolean))].sort();
    document.querySelector('#u-esp').innerHTML = '<option value="">Todas</option>' + especialidades.map((e) => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
};

const cargarCursos = () => intentar(async () => {
    const tabla = document.querySelector('#tabla-cursos');
    mostrarCargando(tabla);
    await cargarCursosAdmin();
    llenarFiltrosCurso();
    if (!cursosAdmin.length) return mostrarVacio(tabla, 'Todavía no hay cursos. Creá el primero con el botón “Nuevo curso”.');
    tabla.innerHTML = `<table><thead><tr><th>Curso</th><th>Turno</th><th>Preceptores</th><th class="num">Estudiantes</th><th class="num">Materias</th><th>Estado</th><th></th></tr></thead>
        <tbody>${cursosAdmin.map((c) => `<tr><td><strong>${esc(c.nombre)}</strong></td><td>${esc(c.turno || '—')}</td>
            <td>${c.preceptores.length ? c.preceptores.map((p) => esc(`${p.apellido}, ${p.nombre}`)).join('<br>') : '<span class="meta">Sin preceptor</span>'}</td>
            <td class="num">${c.estudiantes}</td><td class="num">${c.materias}</td><td>${etiqueta(c.activo ? 'activo' : 'inactivo')}</td>
            <td style="white-space:nowrap"><button class="btn btn-sec btn-chico" data-accion="estudiantes" data-id="${c.id_curso}">Ver estudiantes</button>
            <button class="btn btn-sec btn-chico" data-accion="editar" data-id="${c.id_curso}">Editar</button>
            <button class="btn btn-sec btn-chico" data-accion="eliminar" data-id="${c.id_curso}">Eliminar</button></td></tr>`).join('')}</tbody></table>`;
});

const alHacerClicCurso = async (evento) => {
    const b = evento.target.closest('button[data-accion]');
    if (!b) return;
    const c = cursosAdmin.find((x) => x.id_curso === Number(b.dataset.id));
    if (b.dataset.accion === 'editar') return formularioCurso(c);
    if (b.dataset.accion === 'estudiantes') {
        document.querySelector('#u-curso').value = c.id_curso;
        location.hash = 'usuarios';
        return;
    }
    if (!(await confirmar(`Se elimina el curso ${c.nombre}. Solo se puede si no tiene materias ni asistencia; sus estudiantes quedan sin curso.`, { textoSi: 'Eliminar', peligro: true }))) return;
    await intentar(async () => { await API.del(`/cursos/${c.id_curso}`); mostrarMensaje('Curso eliminado', 'ok'); cargarCursos(); });
};

const formularioCurso = async (c = null) => {
    let preceptores;
    try { preceptores = await API.get('/usuarios?rol=preceptor&activo=1'); } catch (error) { return mostrarMensaje(error.message, 'error'); }
    const asignados = new Set((c?.preceptores || []).map((p) => p.id_usuario));
    const d = abrirModal({
        titulo: c ? `Editar ${c.nombre}` : 'Nuevo curso',
        cuerpo: `
            <div class="fila-campos">
                <div class="campo"><label for="k-anio">Año</label><select id="k-anio" name="anio">${[1, 2, 3, 4, 5, 6, 7].map((a) => `<option value="${a}" ${c?.anio === a ? 'selected' : ''}>${a}°</option>`).join('')}</select></div>
                <div class="campo"><label for="k-div" id="k-div-etiqueta">División</label><input type="text" id="k-div" name="division" maxlength="10" value="${esc(c?.division)}" required></div>
            </div>
            <p class="meta" id="k-div-ayuda"></p>
            <div class="campo" id="k-campo-esp"><label for="k-esp">Especialidad</label><input type="text" id="k-esp" name="especialidad" maxlength="60" list="lista-especialidades" value="${esc(c?.especialidad)}" placeholder="Vacía = formación general">
                <datalist id="lista-especialidades">${[...new Set(['ADO', 'IPP', 'Programación', ...cursosAdmin.map((x) => x.especialidad).filter(Boolean)])].map((e) => `<option value="${esc(e)}">`).join('')}</datalist></div>
            <div class="campo"><label for="k-turno">Turno</label><select id="k-turno" name="turno">${['', 'Mañana', 'Tarde', 'Vespertino', 'Noche'].map((t) => `<option value="${t}" ${(c?.turno || '') === t ? 'selected' : ''}>${t || 'Sin indicar'}</option>`).join('')}</select></div>
            <fieldset class="campo"><legend>Preceptores a cargo</legend>
                <div class="lista-docentes">${preceptores.length ? preceptores.map((p) => `<label class="casilla"><input type="checkbox" name="preceptores" value="${p.id_usuario}" ${asignados.has(p.id_usuario) ? 'checked' : ''}> ${esc(p.apellido)}, ${esc(p.nombre)}</label>`).join('') : '<p class="meta">Todavía no hay preceptores.</p>'}</div>
            </fieldset>
            ${c ? `<label class="casilla"><input type="checkbox" name="activo" ${c.activo ? 'checked' : ''}> Curso activo</label>` : ''}`,
        onGuardar: async (form) => {
            const cuerpo = {
                anio: Number(form.elements.anio.value), division: form.elements.division.value, especialidad: form.elements.especialidad.value,
                turno: form.elements.turno.value || null,
                preceptores: [...form.querySelectorAll('input[name="preceptores"]:checked')].map((x) => Number(x.value))
            };
            if (c) { cuerpo.activo = form.elements.activo.checked; await API.put(`/cursos/${c.id_curso}`, cuerpo); }
            else await API.post('/cursos', cuerpo);
            mostrarMensaje(c ? 'Curso actualizado' : 'Curso creado', 'ok');
            cargarCursos();
        }
    });
    if (!d) return;
    // De 1° a 3° la división es una letra y no hay especialidad; de 4° a 7° se escribe el número de burbuja.
    const segunAnio = () => {
        const burbujas = Number(d.querySelector('#k-anio').value) >= 4;
        d.querySelector('#k-div-etiqueta').textContent = burbujas ? 'Burbuja (número)' : 'División (letra)';
        d.querySelector('#k-div').placeholder = burbujas ? '1' : 'A';
        d.querySelector('#k-div-ayuda').textContent = burbujas
            ? 'De 4° a 7° cada especialidad se parte en burbujas: 1, 2…'
            : 'De 1° a 3° las divisiones van con letra: A, B, C…';
        d.querySelector('#k-campo-esp').hidden = !burbujas;
    };
    d.querySelector('#k-anio').addEventListener('change', segunAnio);
    segunAnio();
};

// ---------- Planillas y asistencia (solo consulta) ----------
const cargarPlanillasAdmin = () => intentar(async () => {
    const contenedor = document.querySelector('#pl-contenido');
    const idCurso = Number(document.querySelector('#pl-curso').value);
    const vista = document.querySelector('#pl-vista').value;
    const campoMateria = document.querySelector('#pl-campo-materia');
    campoMateria.hidden = vista !== 'planilla';
    if (!idCurso) return mostrarVacio(contenedor, 'Primero creá los cursos en la pestaña Cursos.');
    if (vista === 'boletin') return mostrarBoletin(contenedor, idCurso);
    if (vista === 'asistencia') return mostrarAsistencia(contenedor, { curso: idCurso });
    if (vista === 'resumen') return mostrarResumenAsistencia(contenedor, { curso: idCurso });
    const select = document.querySelector('#pl-materia');
    if (select.dataset.curso !== String(idCurso)) {
        const materias = await API.get(`/materias?curso=${idCurso}`);
        select.dataset.curso = idCurso;
        select.innerHTML = materias.length ? materias.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)}</option>`).join('') : '<option value="">(Este curso no tiene materias)</option>';
    }
    if (!select.value) return mostrarVacio(contenedor, 'Este curso no tiene materias.');
    return mostrarPlanilla(contenedor, Number(select.value));
});

Object.assign(window, { iniciarAdministrador });
