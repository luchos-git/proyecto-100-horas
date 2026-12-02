// cuestionarios.js: panel del docente (cuestionarios, preguntas, publicación) y resultados de un cuestionario.

let materiasDocente = [];

async function iniciarDocente() {
    const usuario = await exigirSesion(['docente']);
    if (!usuario) return;
    materiasDocente = await API.get('/materias');
    const opciones = materiasDocente.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('');
    document.querySelector('#filtro-materia').innerHTML = '<option value="">Todas</option>' + opciones;
    document.querySelector('#filtro-materia').addEventListener('change', cargarCuestionarios);
    document.querySelector('#filtro-estado').addEventListener('change', cargarCuestionarios);
    document.querySelector('#b-nuevo-cuestionario').addEventListener('click', () => formularioCuestionario());
    document.querySelector('#lista-cuestionarios').addEventListener('click', alHacerClicCuestionario);
    iniciarTareasDocente(materiasDocente);
    // Asistencia: solo las materias que tienen curso asignado.
    const conCurso = materiasDocente.filter((m) => m.cursos.length);
    document.querySelector('#a-materia').innerHTML = conCurso.length
        ? conCurso.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('')
        : '<option value="">(Tus materias no tienen curso asignado)</option>';
    document.querySelector('#a-materia').addEventListener('change', cargarAsistenciaDocente);
    document.querySelector('#a-vista').addEventListener('change', cargarAsistenciaDocente);
    activarTabs({
        porDefecto: 'cuestionarios',
        alCambiar: (nombre) => {
            volverALista(false);
            if (nombre === 'cuestionarios') cargarCuestionarios();
            if (nombre === 'tareas') cargarTareasDocente();
            if (nombre === 'planilla') activarSelectorPlanilla(document.querySelector('#p-materia'), document.querySelector('#planilla-docente'), materiasDocente);
            if (nombre === 'asistencia') cargarAsistenciaDocente();
            if (nombre === 'materias') dibujarMaterias();
        }
    });
    // Desde un aviso de entrega: docente.html?tarea=ID abre directamente las entregas de esa tarea.
    if (parametro('tarea')) abrirEntregas(Number(parametro('tarea')));
}

const cargarAsistenciaDocente = () => {
    const contenedor = document.querySelector('#asistencia-docente');
    const idMateria = Number(document.querySelector('#a-materia').value);
    if (!idMateria) return mostrarVacio(contenedor, 'Esta materia no tiene curso asignado.');
    if (document.querySelector('#a-vista').value === 'resumen') return mostrarResumenAsistencia(contenedor, { materia: idMateria });
    return mostrarAsistencia(contenedor, { materia: idMateria });
};

const dibujarMaterias = () => {
    const contenedor = document.querySelector('#lista-materias');
    if (!materiasDocente.length) return mostrarVacio(contenedor, 'Todavía no tenés materias asignadas.');
    contenedor.innerHTML = materiasDocente.map((m) => `
        <article class="tarjeta"><h3>${esc(m.nombre)} ${etiquetaTipo(m.tipo)}${m.en_conjunto ? ' <span class="etiqueta etiqueta-conjunto">En conjunto</span>' : ''}</h3>
        <p class="meta">${esc(m.curso)}${m.especialidad ? ' · ' + esc(m.especialidad) : ''}</p>
        ${m.descripcion ? `<p style="margin-top:6px">${esc(m.descripcion)}</p>` : ''}
        <ul class="datos"><li>📋 ${m.cuestionarios} ${m.cuestionarios === 1 ? 'cuestionario tuyo' : 'cuestionarios tuyos'} · 📝 ${m.tareas} ${m.tareas === 1 ? 'tarea' : 'tareas'}</li></ul></article>`).join('');
};

// ---------- Lista de cuestionarios ----------
const cargarCuestionarios = () => intentar(async () => {
    const contenedor = document.querySelector('#lista-cuestionarios');
    mostrarCargando(contenedor);
    const filtros = new URLSearchParams();
    const materia = document.querySelector('#filtro-materia').value;
    const estado = document.querySelector('#filtro-estado').value;
    if (materia) filtros.set('materia', materia);
    if (estado) filtros.set('estado', estado);
    const lista = await API.get(`/cuestionarios?${filtros}`);
    if (!lista.length) return mostrarVacio(contenedor, 'No hay cuestionarios. Creá el primero con el botón “Nuevo cuestionario”.');
    contenedor.innerHTML = lista.map(tarjetaCuestionario).join('');
});

const tarjetaCuestionario = (c) => {
    const botones = [];
    botones.push(`<button class="btn btn-chico" data-accion="preguntas" data-id="${c.id_cuestionario}">${c.estado === 'borrador' ? 'Preguntas' : 'Ver preguntas'}</button>`);
    if (c.estado === 'borrador') {
        botones.push(`<button class="btn btn-sec btn-chico" data-accion="editar" data-id="${c.id_cuestionario}">Editar datos</button>`);
        botones.push(`<button class="btn btn-sec btn-chico" data-accion="publicar" data-id="${c.id_cuestionario}">Publicar</button>`);
    }
    if (c.estado === 'publicado') botones.push(`<button class="btn btn-sec btn-chico" data-accion="cerrar" data-id="${c.id_cuestionario}">Cerrar</button>`);
    if (c.estado !== 'borrador') botones.push(`<a class="btn btn-sec btn-chico" href="resultados.html?cuestionario=${c.id_cuestionario}">Resultados</a>`);
    if (c.cantidad_intentos === 0) botones.push(`<button class="btn btn-sec btn-chico" data-accion="eliminar" data-id="${c.id_cuestionario}">Eliminar</button>`);
    return `
        <article class="tarjeta">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><h3>${esc(c.titulo)}</h3>${etiqueta(c.estado)}</div>
            <p class="meta">${esc(c.materia)}</p>
            <ul class="datos">
                <li>📝 ${c.cantidad_preguntas} preguntas · 👥 ${c.cantidad_intentos} intentos</li>
                <li>⏱ ${c.duracion_minutos ? c.duracion_minutos + ' min' : 'Sin límite'} · 🔁 ${c.intentos_permitidos} ${c.intentos_permitidos === 1 ? 'intento' : 'intentos'} por estudiante</li>
                <li>📅 ${c.fecha_apertura ? 'Desde ' + esc(fmtFecha(c.fecha_apertura)) : 'Desde que se publica'} · ${c.fecha_cierre ? 'hasta ' + esc(fmtFecha(c.fecha_cierre)) : 'sin fecha límite'}</li>
            </ul>
            <div class="acciones">${botones.join('')}</div>
        </article>`;
};

const alHacerClicCuestionario = async (evento) => {
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;
    const id = Number(boton.dataset.id);
    const accion = boton.dataset.accion;
    if (accion === 'preguntas') return abrirEditor(id);
    if (accion === 'editar') return formularioCuestionario(await API.get(`/cuestionarios/${id}`));
    if (accion === 'publicar') return publicarCuestionario(id);
    if (accion === 'cerrar') return cerrarCuestionario(id);
    if (accion === 'eliminar') {
        if (!(await confirmar('Se borra el cuestionario con todas sus preguntas. No se puede deshacer.', { textoSi: 'Eliminar', peligro: true }))) return;
        await intentar(async () => { await API.del(`/cuestionarios/${id}`); mostrarMensaje('Cuestionario eliminado', 'ok'); cargarCuestionarios(); });
    }
};

const publicarCuestionario = async (id) => {
    if (!(await confirmar('Al publicarlo, los estudiantes lo pueden rendir y ya no se pueden cambiar las preguntas.', { textoSi: 'Publicar', titulo: '¿Publicar el cuestionario?' }))) return;
    try {
        await API.post(`/cuestionarios/${id}/publicar`);
        mostrarMensaje('Cuestionario publicado', 'ok');
        if (!document.querySelector('#vista-editor').hidden) abrirEditor(id); else cargarCuestionarios();
    } catch (error) {
        // El servidor devuelve la lista de lo que falta completar.
        const detalle = Array.isArray(error.detalle) ? `<ul class="problemas">${error.detalle.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : '';
        abrirModal({ titulo: 'Todavía no se puede publicar', cuerpo: `<p>${esc(error.message)}.</p>${detalle}` });
    }
};

const cerrarCuestionario = async (id) => {
    if (!(await confirmar('No se podrán empezar nuevos intentos; los que estén en curso se entregan solos.', { textoSi: 'Cerrar cuestionario', peligro: true }))) return;
    await intentar(async () => {
        const r = await API.post(`/cuestionarios/${id}/cerrar`);
        mostrarMensaje(r.entregas_automaticas ? `Cuestionario cerrado. Se entregaron ${r.entregas_automaticas} exámenes en curso.` : 'Cuestionario cerrado', 'ok');
        if (!document.querySelector('#vista-editor').hidden) abrirEditor(id); else cargarCuestionarios();
    });
};

// Formulario para crear o editar los datos de un cuestionario.
const DURACIONES = [10, 15, 20, 30, 40, 45, 60, 80, 90, 120];
const formularioCuestionario = (c = null) => {
    const opcionesMaterias = materiasDocente.map((m) => `<option value="${m.id_materia}" ${c && c.id_materia === m.id_materia ? 'selected' : ''}>${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('');
    if (!materiasDocente.length) return mostrarMensaje('Todavía no tenés materias asignadas.', 'error');
    const duracion = c?.duracion_minutos ?? null;
    const duracionEnLista = duracion === null || DURACIONES.includes(duracion);
    let fechas;
    const dialogo = abrirModal({
        titulo: c ? 'Editar cuestionario' : 'Nuevo cuestionario',
        cuerpo: `
            <div class="campo"><label for="f-titulo">Título</label><input type="text" id="f-titulo" name="titulo" maxlength="150" value="${esc(c?.titulo)}" placeholder="Por ejemplo: Evaluación de la unidad 2" required></div>
            <div class="campo"><label for="f-materia">Materia</label><select id="f-materia" name="id_materia">${opcionesMaterias}</select></div>
            <div class="campo"><label for="f-desc">Descripción <span class="opcional">(opcional)</span></label><textarea id="f-desc" name="descripcion" maxlength="2000" placeholder="Indicaciones para los estudiantes">${esc(c?.descripcion)}</textarea></div>
            ${htmlBloqueFechas()}
            <div class="fila-campos">
                <div class="campo">
                    <label for="f-du">Tiempo para resolverlo</label>
                    <select id="f-du" name="duracion_opcion">
                        <option value="" ${duracion === null ? 'selected' : ''}>Sin límite de tiempo</option>
                        ${DURACIONES.map((m) => `<option value="${m}" ${duracion === m ? 'selected' : ''}>${m} minutos</option>`).join('')}
                        <option value="otra" ${duracionEnLista ? '' : 'selected'}>Otra cantidad de minutos…</option>
                    </select>
                    <input type="number" id="f-du-otra" name="duracion_otra" min="1" max="600" placeholder="Minutos (de 1 a 600)" value="${duracionEnLista ? '' : duracion}" aria-label="Cantidad de minutos" ${duracionEnLista ? 'hidden' : ''}>
                    <small>Al terminar el tiempo se entrega solo.</small>
                </div>
                <div class="campo">
                    <label for="f-in">Veces que puede rendirlo cada estudiante</label>
                    <select id="f-in" name="intentos_permitidos">${[...Array(20).keys()].map((i) => `<option value="${i + 1}" ${(c?.intentos_permitidos ?? 1) === i + 1 ? 'selected' : ''}>${i + 1} ${i ? 'veces' : 'vez'}</option>`).join('')}</select>
                    <small>Cuenta la mejor nota.</small>
                </div>
            </div>`,
        onGuardar: async (form) => {
            const error = fechas.error();
            if (error) throw new Error(error);
            const el = form.elements;
            const opcionDuracion = el.duracion_opcion.value;
            const cuerpo = {
                titulo: el.titulo.value,
                id_materia: Number(el.id_materia.value),
                descripcion: el.descripcion.value,
                ...fechas.valores(),
                duracion_minutos: opcionDuracion === 'otra' ? (el.duracion_otra.value ? Number(el.duracion_otra.value) : null) : (opcionDuracion ? Number(opcionDuracion) : null),
                intentos_permitidos: Number(el.intentos_permitidos.value)
            };
            if (opcionDuracion === 'otra' && !cuerpo.duracion_minutos) throw new Error('Escribí cuántos minutos tienen para resolverlo, o elegí “Sin límite de tiempo”');
            const guardado = c ? await API.put(`/cuestionarios/${c.id_cuestionario}`, cuerpo) : await API.post('/cuestionarios', cuerpo);
            mostrarMensaje(c ? 'Cambios guardados' : 'Cuestionario creado: ahora cargá las preguntas', 'ok');
            if (!document.querySelector('#vista-editor').hidden) abrirEditor(guardado.id_cuestionario);
            else if (!c) abrirEditor(guardado.id_cuestionario);
            else cargarCuestionarios();
        }
    });
    const form = dialogo.querySelector('form');
    fechas = activarSelectorFechas(form, c);
    form.elements.duracion_opcion.addEventListener('change', (e) => {
        const otra = form.elements.duracion_otra;
        otra.hidden = e.target.value !== 'otra';
        if (!otra.hidden) otra.focus();
    });
};

// ---------- Editor de preguntas ----------
const volverALista = (recargar = true) => {
    document.querySelector('#vista-editor').hidden = true;
    const vistaTarea = document.querySelector('#vista-tarea');
    if (vistaTarea) vistaTarea.hidden = true;
    document.querySelector('#vista-lista').hidden = false;
    if (recargar) cargarCuestionarios();
};

const abrirEditor = (id) => intentar(async () => {
    const vista = document.querySelector('#vista-editor');
    document.querySelector('#vista-lista').hidden = true;
    vista.hidden = false;
    mostrarCargando(vista);
    const [c, preguntas] = await Promise.all([API.get(`/cuestionarios/${id}`), API.get(`/cuestionarios/${id}/preguntas`)]);
    const editable = c.estado === 'borrador';
    const total = preguntas.reduce((s, p) => s + Number(p.puntaje), 0);
    vista.innerHTML = `
        <button class="btn btn-sec btn-chico enlace-volver" data-accion="volver">← Volver a mis cuestionarios</button>
        <div class="tarjeta">
            <div class="encabezado-panel" style="margin-bottom:6px"><h1>${esc(c.titulo)}</h1>${etiqueta(c.estado)}</div>
            <p class="meta">${esc(c.materia)} · ${preguntas.length} preguntas · ${fmtNum(total)} puntos en total</p>
            ${c.descripcion ? `<p style="margin-top:8px">${esc(c.descripcion)}</p>` : ''}
            ${editable ? '' : '<p class="aviso-info">Cuestionario publicado o cerrado: las preguntas no se pueden modificar.</p>'}
            <div class="acciones">
                ${editable ? '<button class="btn" data-accion="nueva-pregunta">+ Agregar pregunta</button><button class="btn btn-sec" data-accion="editar-datos">Editar datos</button><button class="btn btn-sec" data-accion="publicar">Publicar</button>' : ''}
                ${c.estado === 'publicado' ? '<button class="btn btn-sec" data-accion="cerrar">Cerrar cuestionario</button>' : ''}
                ${c.estado !== 'borrador' ? `<a class="btn btn-sec" href="resultados.html?cuestionario=${c.id_cuestionario}">Ver resultados</a>` : ''}
            </div>
        </div>
        <div style="margin-top:16px" id="lista-preguntas">${preguntas.length ? preguntas.map((p, n) => `
            <article class="pregunta-item">
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>${n + 1}. ${esc(p.enunciado)}</strong><span class="meta">${fmtNum(p.puntaje)} ${Number(p.puntaje) === 1 ? 'punto' : 'puntos'}</span></div>
                ${p.imagen_url ? htmlEnlace(p.imagen_url, { texto: 'Abrir la imagen' }) : ''}
                <ol>${p.opciones.map((o) => `<li class="${o.es_correcta ? 'correcta' : ''}">${esc(o.texto)}</li>`).join('')}</ol>
                ${editable ? `<div class="acciones"><button class="btn btn-sec btn-chico" data-accion="editar-pregunta" data-id="${p.id_pregunta}">Editar</button><button class="btn btn-sec btn-chico" data-accion="borrar-pregunta" data-id="${p.id_pregunta}">Eliminar</button></div>` : ''}
            </article>`).join('') : '<p class="vacio">Todavía no hay preguntas.</p>'}</div>`;

    vista.onclick = async (evento) => {
        const boton = evento.target.closest('[data-accion]');
        if (!boton) return;
        const accion = boton.dataset.accion;
        if (accion === 'volver') return volverALista();
        if (accion === 'nueva-pregunta') return formularioPregunta(id);
        if (accion === 'editar-datos') return formularioCuestionario(c);
        if (accion === 'publicar') return publicarCuestionario(id);
        if (accion === 'cerrar') return cerrarCuestionario(id);
        const pregunta = preguntas.find((p) => p.id_pregunta === Number(boton.dataset.id));
        if (accion === 'editar-pregunta') return formularioPregunta(id, pregunta);
        if (accion === 'borrar-pregunta') {
            if (!(await confirmar('Se elimina la pregunta con sus respuestas.', { textoSi: 'Eliminar', peligro: true }))) return;
            await intentar(async () => { await API.del(`/preguntas/${pregunta.id_pregunta}`); mostrarMensaje('Pregunta eliminada', 'ok'); abrirEditor(id); });
        }
    };
});

// Formulario de pregunta: enunciado, puntaje y de 2 a 6 opciones (se agregan y se quitan), con una correcta.
const MIN_OPCIONES = 2, MAX_OPCIONES = 6;
const letra = (i) => String.fromCharCode(65 + i);
const filaOpcion = (texto = '', correcta = false) => `
    <div class="opcion-editor">
        <label class="marca-correcta"><input type="radio" name="correcta" ${correcta ? 'checked' : ''}><span>Correcta</span></label>
        <input type="text" class="texto-opcion" maxlength="500" value="${esc(texto)}">
        <button type="button" class="btn btn-sec btn-chico quitar-opcion" data-quitar>✕ Quitar</button>
    </div>`;

const formularioPregunta = (idCuestionario, p = null) => {
    const iniciales = p ? p.opciones : [{ texto: '', es_correcta: 1 }, { texto: '', es_correcta: 0 }];
    const dialogo = abrirModal({
        titulo: p ? 'Editar pregunta' : 'Nueva pregunta',
        cuerpo: `
            <div class="campo"><label for="p-enun">Pregunta</label><textarea id="p-enun" name="enunciado" maxlength="2000" placeholder="Escribí la pregunta" required>${esc(p?.enunciado)}</textarea></div>
            <div class="campo"><label for="p-imagen">Imagen <span class="opcional">(opcional, por ejemplo un gráfico o una figura)</span></label>
                <input type="url" id="p-imagen" name="imagen_url" maxlength="500" value="${esc(p?.imagen_url)}" placeholder="https://drive.google.com/…">
                <small>${esc(AYUDA_ENLACE)}</small><div data-previa></div></div>
            <div class="campo" style="max-width:180px"><label for="p-punt">Puntaje</label><input type="number" id="p-punt" name="puntaje" min="0.01" max="100" step="0.01" value="${p ? p.puntaje : 1}" required></div>
            <fieldset class="campo bloque-opciones">
                <legend>Respuestas posibles</legend>
                <p class="ayuda">Escribí las respuestas y marcá cuál es la <strong>correcta</strong>. Pueden ser de ${MIN_OPCIONES} a ${MAX_OPCIONES}.</p>
                <div class="lista-opciones">${iniciales.map((o) => filaOpcion(o.texto, !!o.es_correcta)).join('')}</div>
                <div class="acciones-opciones">
                    <button type="button" class="btn btn-sec btn-chico" data-agregar>+ Agregar otra respuesta</button>
                    <button type="button" class="btn btn-sec btn-chico" data-vf>Usar Verdadero / Falso</button>
                </div>
            </fieldset>`,
        onGuardar: async (form) => {
            const filas = [...form.querySelectorAll('.opcion-editor')];
            const vacia = filas.findIndex((f) => !f.querySelector('.texto-opcion').value.trim());
            if (vacia >= 0) {
                filas[vacia].querySelector('.texto-opcion').focus();
                throw new Error(`La respuesta ${letra(vacia)} está vacía: escribila o tocá “Quitar”`);
            }
            if (!filas.some((f) => f.querySelector('[name="correcta"]').checked)) throw new Error('Marcá cuál es la respuesta correcta');
            const cuerpo = {
                enunciado: form.elements.enunciado.value,
                puntaje: Number(form.elements.puntaje.value),
                imagen_url: form.elements.imagen_url.value.trim() || null,
                opciones: filas.map((f) => ({ texto: f.querySelector('.texto-opcion').value, es_correcta: f.querySelector('[name="correcta"]').checked }))
            };
            if (p) await API.put(`/preguntas/${p.id_pregunta}`, cuerpo); else await API.post(`/cuestionarios/${idCuestionario}/preguntas`, cuerpo);
            mostrarMensaje(p ? 'Pregunta actualizada' : 'Pregunta agregada', 'ok');
            abrirEditor(idCuestionario);
        }
    });

    const formP = dialogo.querySelector('form');
    const previa = () => { formP.querySelector('[data-previa]').innerHTML = htmlEnlace(formP.elements.imagen_url.value, { texto: 'Probar el enlace' }); };
    formP.elements.imagen_url.addEventListener('input', conDemora(previa));
    previa();
    const lista = dialogo.querySelector('.lista-opciones');
    // Vuelve a poner las letras y habilita o deshabilita los botones según la cantidad.
    const actualizar = () => {
        const filas = [...lista.querySelectorAll('.opcion-editor')];
        filas.forEach((f, i) => {
            f.querySelector('.texto-opcion').placeholder = `Respuesta ${letra(i)}`;
            f.querySelector('.texto-opcion').setAttribute('aria-label', `Texto de la respuesta ${letra(i)}`);
            f.querySelector('[name="correcta"]').setAttribute('aria-label', `La respuesta ${letra(i)} es la correcta`);
            const quitar = f.querySelector('[data-quitar]');
            quitar.disabled = filas.length <= MIN_OPCIONES;
            quitar.title = quitar.disabled ? `Tiene que haber al menos ${MIN_OPCIONES} respuestas` : `Quitar la respuesta ${letra(i)}`;
        });
        const agregar = dialogo.querySelector('[data-agregar]');
        agregar.disabled = filas.length >= MAX_OPCIONES;
        agregar.textContent = agregar.disabled ? `Máximo ${MAX_OPCIONES} respuestas` : '+ Agregar otra respuesta';
        if (!filas.some((f) => f.querySelector('[name="correcta"]').checked)) filas[0].querySelector('[name="correcta"]').checked = true;
    };
    dialogo.querySelector('.bloque-opciones').addEventListener('click', async (e) => {
        if (e.target.closest('[data-agregar]')) {
            lista.insertAdjacentHTML('beforeend', filaOpcion());
            actualizar();
            lista.lastElementChild.querySelector('.texto-opcion').focus();
        } else if (e.target.closest('[data-quitar]')) {
            e.target.closest('.opcion-editor').remove();
            actualizar();
        } else if (e.target.closest('[data-vf]')) {
            const escritas = [...lista.querySelectorAll('.texto-opcion')].map((i) => i.value.trim()).filter(Boolean);
            const yaEsVF = escritas.join('|').toLowerCase() === 'verdadero|falso';
            if (escritas.length && !yaEsVF && !(await confirmar('Se reemplazan las respuestas que escribiste por “Verdadero” y “Falso”.', { textoSi: 'Reemplazar', titulo: '¿Usar Verdadero / Falso?' }))) return;
            lista.innerHTML = filaOpcion('Verdadero', true) + filaOpcion('Falso', false);
            actualizar();
        }
    });
    actualizar();
};

// ---------- Resultados de un cuestionario (resultados.html?cuestionario=ID) ----------
const mostrarResultadosCuestionario = async (idCuestionario, usuario) => {
    const contenido = document.querySelector('#contenido');
    let r;
    try { r = await API.get(`/resultados/${idCuestionario}`); } catch (error) { return mostrarVacio(contenido, error.message); }
    const { cuestionario: c, resumen, calificaciones, en_riesgo } = r;
    const puedeEditar = usuario.rol === 'docente' || usuario.rol === 'administrador';
    // Cursos de los estudiantes que entregaron, en el orden en que vienen (por año y curso).
    const cursos = [...new Map(calificaciones.map((k) => [String(k.id_curso ?? 'sin'), k.curso])).entries()];
    const variosCursos = cursos.length > 1;
    contenido.innerHTML = `
        <div class="tarjeta"><div class="encabezado-panel" style="margin:0"><h1>${esc(c.titulo)}</h1>${etiqueta(c.estado)}</div>
        <p class="meta">${esc(c.materia)} · ${esc(c.docente)}</p></div>
        <div class="resumen" style="margin-top:16px">
            <div class="dato"><strong>${resumen.entregas}</strong><span>Entregas corregidas</span></div>
            <div class="dato"><strong>${resumen.estudiantes}</strong><span>Estudiantes</span></div>
            <div class="dato"><strong>${fmtNota(resumen.nota_promedio)}</strong><span>Nota promedio</span></div>
            <div class="dato"><strong>${fmtNota(resumen.nota_maxima)}</strong><span>Nota máxima</span></div>
            <div class="dato"><strong>${fmtNota(resumen.nota_minima)}</strong><span>Nota mínima</span></div>
            <div class="dato"><strong>${resumen.aprobados} / ${resumen.desaprobados}</strong><span>Aprobados / desaprobados</span></div>
            ${resumen.en_curso ? `<div class="dato"><strong>${resumen.en_curso}</strong><span>Rindiendo ahora</span></div>` : ''}
        </div>
        ${en_riesgo.length ? `<div class="tarjeta"><h2>Estudiantes que todavía no aprobaron</h2><p class="meta" style="margin-bottom:8px">Su mejor nota es menor a 6.</p>
            <p>${en_riesgo.map((e) => `${esc(e.estudiante_apellido)}, ${esc(e.estudiante_nombre)} (${fmtNota(e.mejor_nota)})`).join(' · ')}</p></div>` : ''}
        <div class="tarjeta" style="margin-top:16px"><h2 style="margin-bottom:10px">Calificaciones</h2>
        ${calificaciones.length ? `${variosCursos ? `<div class="filtros">
                <div class="campo"><label for="rc-curso">Curso</label><select id="rc-curso"><option value="">Todos los cursos</option>${cursos.map(([idC, nombre]) => `<option value="${idC}">${esc(nombre)}</option>`).join('')}</select></div>
                <div class="campo"><label for="rc-buscar">Buscar estudiante</label><input type="text" id="rc-buscar" placeholder="Apellido o nombre"></div></div>` : ''}
            <p class="meta" id="rc-cuenta" style="margin-bottom:8px"></p>
            <div class="tabla-contenedor" id="rc-tabla"></div>`
            : '<p class="vacio">Todavía nadie entregó este cuestionario.</p>'}</div>`;
    // Con estudiantes de varios cursos (materias de todo el año o en conjunto), se filtra por curso o se busca por nombre.
    const dibujar = () => {
        const tablaC = contenido.querySelector('#rc-tabla');
        if (!tablaC) return;
        const curso = contenido.querySelector('#rc-curso')?.value || '';
        const q = (contenido.querySelector('#rc-buscar')?.value || '').trim().toLocaleLowerCase('es');
        const visibles = calificaciones.filter((k) => (!curso || String(k.id_curso ?? 'sin') === curso)
            && (!q || `${k.estudiante_apellido} ${k.estudiante_nombre}`.toLocaleLowerCase('es').includes(q)));
        contenido.querySelector('#rc-cuenta').textContent = visibles.length === calificaciones.length
            ? `${calificaciones.length} ${calificaciones.length === 1 ? 'entrega' : 'entregas'}`
            : `${visibles.length} de ${calificaciones.length} entregas`;
        tablaC.innerHTML = visibles.length ? `<table>
            <thead><tr><th>Estudiante</th>${variosCursos ? '<th>Curso</th>' : ''}<th>Correo</th><th class="num">Intento</th><th>Entrega</th><th class="num">Puntos</th><th class="num">%</th><th class="num">Nota</th><th>Observación</th><th></th></tr></thead>
            <tbody>${visibles.map((k) => `<tr>
                <td>${esc(k.estudiante_apellido)}, ${esc(k.estudiante_nombre)}</td>${variosCursos ? `<td>${esc(k.curso)}</td>` : ''}<td>${esc(k.estudiante_email)}</td><td class="num">${k.numero_intento}</td>
                <td>${esc(fmtFecha(k.fecha_entrega))}</td><td class="num">${fmtNum(k.puntos_obtenidos)} / ${fmtNum(k.puntos_totales)}</td><td class="num">${fmtNum(k.porcentaje)}</td>
                <td class="num"><strong class="${Number(k.nota) < 6 ? 'texto-alerta' : ''}">${fmtNota(k.nota)}</strong></td><td>${esc(k.observacion || '')}</td>
                <td style="white-space:nowrap"><a class="btn btn-sec btn-chico" href="resultados.html?intento=${k.id_intento}">Detalle</a>
                ${puedeEditar ? ` <button class="btn btn-sec btn-chico" data-accion="ajustar" data-id="${k.id_calificacion}">Ajustar nota</button>` : ''}</td></tr>`).join('')}</tbody></table>`
            : '<p class="vacio">No hay entregas con ese filtro.</p>';
    };
    const sCurso = contenido.querySelector('#rc-curso');
    if (sCurso) {
        const pedido = new URLSearchParams(location.search).get('curso');
        if (pedido && [...sCurso.options].some((o) => o.value === pedido)) sCurso.value = pedido;
        sCurso.addEventListener('change', dibujar);
        let espera;
        contenido.querySelector('#rc-buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(dibujar, 200); });
    }
    dibujar();
    contenido.onclick = (evento) => {
        const boton = evento.target.closest('[data-accion="ajustar"]');
        if (boton) formularioAjusteNota(calificaciones.find((k) => k.id_calificacion === Number(boton.dataset.id)), () => mostrarResultadosCuestionario(idCuestionario, usuario));
    };
};

// Ajuste manual de una nota (queda registrado en la auditoría).
const formularioAjusteNota = (k, alTerminar) => abrirModal({
    titulo: `Ajustar nota de ${k.estudiante_apellido}, ${k.estudiante_nombre}`,
    cuerpo: `
        <p class="meta" style="margin-bottom:12px">La nota calculada automáticamente fue ${fmtNota(k.nota)}. Todo cambio queda registrado con tu nombre.</p>
        <div class="campo" style="max-width:160px"><label for="a-nota">Nota (0 a 10)</label><input type="number" id="a-nota" name="nota" min="0" max="10" step="0.01" value="${k.nota}" required></div>
        <div class="campo"><label for="a-obs">Motivo / observación</label><textarea id="a-obs" name="observacion" maxlength="255">${esc(k.observacion || '')}</textarea><small>Obligatorio si cambiás la nota.</small></div>`,
    onGuardar: async (form) => {
        await API.put(`/calificaciones/${k.id_calificacion}`, { nota: Number(form.elements.nota.value), observacion: form.elements.observacion.value });
        mostrarMensaje('Nota actualizada', 'ok');
        alTerminar();
    }
});

Object.assign(window, { iniciarDocente });
