// tareas.js: tareas con respuesta escrita.
//   - Docente: crear, publicar, ver quién entregó, corregir con nota + qué estuvo bien + qué mejorar, o devolver para rehacer.
//   - Estudiante (tarea.html): leer la consigna, escribir la respuesta o pegar el enlace a una foto, ver la corrección.

const NOMBRES_ENTREGA = { entregada: 'Entregada (sin corregir)', corregida: 'Corregida', devuelta: 'Devuelta para rehacer' };

// ---------- Docente: lista ----------
let materiasTareas = [];
const iniciarTareasDocente = (materias) => {
    materiasTareas = materias;
    const select = document.querySelector('#t-filtro-materia');
    select.innerHTML = '<option value="">Todas</option>' + materias.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('');
    select.addEventListener('change', cargarTareasDocente);
    document.querySelector('#b-nueva-tarea').addEventListener('click', () => formularioTarea());
    document.querySelector('#lista-tareas').addEventListener('click', alHacerClicTarea);
};

const cargarTareasDocente = () => intentar(async () => {
    const contenedor = document.querySelector('#lista-tareas');
    mostrarCargando(contenedor);
    const materia = document.querySelector('#t-filtro-materia').value;
    const lista = await API.get(`/tareas${materia ? '?materia=' + materia : ''}`);
    if (!lista.length) return mostrarVacio(contenedor, 'No hay tareas. Creá la primera con el botón “Nueva tarea”.');
    contenedor.innerHTML = lista.map((t) => `
        <article class="tarjeta">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><h3>${esc(t.titulo)}</h3>${etiqueta(t.estado === 'publicada' ? 'publicado' : t.estado === 'cerrada' ? 'cerrado' : 'borrador')}</div>
            <p class="meta">${esc(t.materia)}</p>
            <ul class="datos">
                <li>📅 ${t.fecha_limite ? 'Hasta ' + esc(fmtFecha(t.fecha_limite)) + (t.vencida ? ' (ya venció)' : '') : 'Sin fecha límite'}</li>
                <li>📥 ${t.entregas} ${t.entregas === 1 ? 'entrega' : 'entregas'}${t.sin_corregir ? ` · <strong class="texto-alerta">${t.sin_corregir} sin corregir</strong>` : ''}</li>
            </ul>
            <div class="acciones">
                <button class="btn btn-chico" data-accion="entregas" data-id="${t.id_tarea}">Ver entregas y corregir</button>
                ${t.estado !== 'cerrada' ? `<button class="btn btn-sec btn-chico" data-accion="editar" data-id="${t.id_tarea}">Editar</button>` : ''}
                ${t.estado === 'borrador' ? `<button class="btn btn-sec btn-chico" data-accion="publicar" data-id="${t.id_tarea}">Publicar</button>` : ''}
                ${t.estado === 'publicada' ? `<button class="btn btn-sec btn-chico" data-accion="cerrar" data-id="${t.id_tarea}">Cerrar</button>` : ''}
                ${!t.entregas ? `<button class="btn btn-sec btn-chico" data-accion="eliminar" data-id="${t.id_tarea}">Eliminar</button>` : ''}
            </div>
        </article>`).join('');
});

const alHacerClicTarea = async (evento) => {
    const b = evento.target.closest('button[data-accion]');
    if (!b) return;
    const idT = Number(b.dataset.id);
    if (b.dataset.accion === 'entregas') return abrirEntregas(idT);
    if (b.dataset.accion === 'editar') return formularioTarea((await API.get(`/tareas/${idT}`)).tarea);
    if (b.dataset.accion === 'publicar') {
        if (!(await confirmar('Los estudiantes de la materia van a verla y recibir un aviso.', { textoSi: 'Publicar', titulo: '¿Publicar la tarea?' }))) return;
        return intentar(async () => { await API.post(`/tareas/${idT}/publicar`); mostrarMensaje('Tarea publicada: se avisó a los estudiantes', 'ok'); cargarTareasDocente(); });
    }
    if (b.dataset.accion === 'cerrar') {
        if (!(await confirmar('Nadie más va a poder entregarla. Podés seguir corrigiendo las entregas.', { textoSi: 'Cerrar tarea', peligro: true }))) return;
        return intentar(async () => { await API.post(`/tareas/${idT}/cerrar`); mostrarMensaje('Tarea cerrada', 'ok'); cargarTareasDocente(); });
    }
    if (b.dataset.accion === 'eliminar') {
        if (!(await confirmar('Se borra la tarea. No se puede deshacer.', { textoSi: 'Eliminar', peligro: true }))) return;
        return intentar(async () => { await API.del(`/tareas/${idT}`); mostrarMensaje('Tarea eliminada', 'ok'); cargarTareasDocente(); });
    }
};

const formularioTarea = (t = null) => {
    if (!materiasTareas.length) return mostrarMensaje('Todavía no tenés materias asignadas.', 'error');
    let fechas;
    const dialogo = abrirModal({
        titulo: t ? 'Editar tarea' : 'Nueva tarea',
        cuerpo: `
            <div class="campo"><label for="t-titulo">Título</label><input type="text" id="t-titulo" name="titulo" maxlength="150" value="${esc(t?.titulo)}" placeholder="Por ejemplo: Ecuaciones de primer grado" required></div>
            ${t ? `<p class="meta" style="margin-bottom:12px">Materia: ${esc(t.materia)}</p>` : `<div class="campo"><label for="t-materia">Materia</label><select id="t-materia" name="id_materia">${materiasTareas.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)} · ${esc(m.curso)}</option>`).join('')}</select></div>`}
            <div class="campo"><label for="t-consigna">Consigna</label><textarea id="t-consigna" name="consigna" maxlength="10000" rows="6" placeholder="Qué tienen que hacer los estudiantes" required>${esc(t?.consigna)}</textarea></div>
            <div class="campo"><label for="t-enlace">Imagen o material <span class="opcional">(opcional, un enlace)</span></label>
                <input type="url" id="t-enlace" name="enlace_url" maxlength="500" value="${esc(t?.enlace_url)}" placeholder="https://drive.google.com/…">
                <small>${esc(AYUDA_ENLACE)}</small><div class="vista-previa" data-previa></div></div>
            ${htmlBloqueFechas({ soloHasta: true, titulo: '¿Hasta cuándo pueden entregarla?' })}
            ${t ? '' : '<label class="casilla"><input type="checkbox" name="publicar" checked> Publicarla ahora (los estudiantes la ven y reciben un aviso)</label>'}`,
        onGuardar: async (form) => {
            const error = fechas.error();
            if (error) throw new Error(error);
            const cuerpo = {
                titulo: form.elements.titulo.value, consigna: form.elements.consigna.value,
                enlace_url: form.elements.enlace_url.value.trim() || null,
                fecha_limite: fechas.valores().fecha_cierre
            };
            if (t) await API.put(`/tareas/${t.id_tarea}`, cuerpo);
            else await API.post('/tareas', { ...cuerpo, id_materia: Number(form.elements.id_materia.value), publicar: form.elements.publicar.checked });
            mostrarMensaje(t ? 'Tarea actualizada' : (form.elements.publicar?.checked ? 'Tarea publicada: se avisó a los estudiantes' : 'Tarea guardada como borrador'), 'ok');
            cargarTareasDocente();
        }
    });
    const form = dialogo.querySelector('form');
    fechas = activarSelectorFechas(form, { fecha_cierre: t?.fecha_limite });
    const previa = () => { form.querySelector('[data-previa]').innerHTML = htmlEnlace(form.elements.enlace_url.value, { texto: 'Probar el enlace' }); };
    form.elements.enlace_url.addEventListener('input', conDemora(previa));
    previa();
};

// ---------- Docente: entregas de una tarea ----------
const abrirEntregas = (idTarea) => intentar(async () => {
    const vista = document.querySelector('#vista-tarea');
    document.querySelector('#vista-lista').hidden = true;
    document.querySelector('#vista-editor').hidden = true;
    vista.hidden = false;
    mostrarCargando(vista);
    const { tarea: t, estudiantes } = await API.get(`/tareas/${idTarea}`);
    const entregaron = estudiantes.filter((e) => e.entrega);
    const sinCorregir = entregaron.filter((e) => e.entrega.estado === 'entregada').length;
    vista.innerHTML = `
        <button class="btn btn-sec btn-chico enlace-volver" data-accion="volver">← Volver a las tareas</button>
        <div class="tarjeta">
            <div class="encabezado-panel" style="margin-bottom:6px"><h1>${esc(t.titulo)}</h1>${etiqueta(t.estado === 'publicada' ? 'publicado' : t.estado === 'cerrada' ? 'cerrado' : 'borrador')}</div>
            <p class="meta">${esc(t.materia)} · ${t.fecha_limite ? 'Hasta ' + esc(fmtFecha(t.fecha_limite)) : 'Sin fecha límite'}</p>
            <p class="texto-largo" style="margin-top:8px">${esc(t.consigna)}</p>
            ${htmlEnlace(t.enlace_url, { texto: 'Material de la consigna' })}
        </div>
        <div class="resumen" style="margin-top:16px">
            <div class="dato"><strong>${entregaron.length} / ${estudiantes.length}</strong><span>Entregaron</span></div>
            <div class="dato"><strong>${sinCorregir}</strong><span>Sin corregir</span></div>
            <div class="dato"><strong>${estudiantes.length - entregaron.length}</strong><span>No entregaron</span></div>
        </div>
        <div class="tarjeta"><div class="tabla-contenedor"><table>
            <thead><tr><th>Estudiante</th><th>Estado</th><th>Entregó</th><th class="num">Nota</th><th></th></tr></thead>
            <tbody>${estudiantes.map((e) => `<tr class="${e.entrega?.estado === 'entregada' ? 'fila-destacada' : ''}">
                <td>${esc(e.apellido)}, ${esc(e.nombre)}</td>
                <td>${e.entrega ? `<span class="etiqueta etiqueta-${e.entrega.estado === 'corregida' ? 'aprobado' : e.entrega.estado === 'devuelta' ? 'cerrado' : 'en_curso'}">${NOMBRES_ENTREGA[e.entrega.estado]}</span>` : '<span class="meta">No entregó</span>'}</td>
                <td>${e.entrega ? esc(fmtFecha(e.entrega.entregada_en)) : '—'}</td>
                <td class="num">${e.entrega?.nota !== null && e.entrega?.nota !== undefined ? `<strong>${fmtNota(e.entrega.nota)}</strong>` : '—'}</td>
                <td>${e.entrega ? `<button class="btn ${e.entrega.estado === 'entregada' ? '' : 'btn-sec'} btn-chico" data-accion="corregir" data-id="${e.id_usuario}">${e.entrega.estado === 'entregada' ? 'Ver y corregir' : 'Ver / cambiar'}</button>` : ''}</td>
            </tr>`).join('')}</tbody></table></div></div>`;
    vista.onclick = (e) => {
        const b = e.target.closest('[data-accion]');
        if (!b) return;
        if (b.dataset.accion === 'volver') {
            vista.hidden = true;
            document.querySelector('#vista-lista').hidden = false;
            history.replaceState(null, '', 'docente.html#tareas');
            return cargarTareasDocente();
        }
        if (b.dataset.accion === 'corregir') formularioCorreccion(t, estudiantes.find((x) => x.id_usuario === Number(b.dataset.id)));
    };
});

const formularioCorreccion = (t, est) => {
    const en = est.entrega;
    abrirModal({
        titulo: `${est.apellido}, ${est.nombre}`,
        textoGuardar: 'Guardar corrección',
        cuerpo: `
            <p class="meta">«${esc(t.titulo)}» · entregó el ${esc(fmtFecha(en.entregada_en))}</p>
            <div class="respuesta-estudiante">${en.respuesta ? `<p class="texto-largo">${esc(en.respuesta)}</p>` : '<p class="meta">No escribió texto.</p>'}
                ${htmlEnlace(en.enlace_url, { texto: 'Abrir la foto o el archivo que subió' })}</div>
            <div class="campo" style="max-width:180px;margin-top:14px"><label for="c-nota">Nota (0 a 10)</label><input type="number" id="c-nota" name="nota" min="0" max="10" step="0.01" value="${en.nota ?? ''}"></div>
            <div class="campo"><label for="c-bien">✅ Qué estuvo bien</label><textarea id="c-bien" name="comentario_bien" maxlength="5000" rows="3">${esc(en.comentario_bien || '')}</textarea></div>
            <div class="campo"><label for="c-mejorar">✏️ Qué hay que mejorar</label><textarea id="c-mejorar" name="comentario_mejorar" maxlength="5000" rows="3">${esc(en.comentario_mejorar || '')}</textarea></div>
            <label class="casilla"><input type="checkbox" name="devolver" ${en.estado === 'devuelta' ? 'checked' : ''}> Devolverla para que la rehaga (no hace falta poner nota; escribí qué tiene que corregir)</label>
            `,
        onGuardar: async (form) => {
            const devolver = form.elements.devolver.checked;
            const notaTexto = form.elements.nota.value.trim();
            if (!devolver && notaTexto === '') throw new Error('Poné la nota, o marcá “Devolverla para que la rehaga”');
            await API.put(`/tareas/entregas/${en.id_entrega}/correccion`, {
                nota: notaTexto === '' ? null : Number(notaTexto), devolver,
                comentario_bien: form.elements.comentario_bien.value, comentario_mejorar: form.elements.comentario_mejorar.value
            });
            mostrarMensaje(devolver ? 'Tarea devuelta: el estudiante recibió un aviso' : 'Corrección guardada: el estudiante recibió un aviso', 'ok');
            abrirEntregas(t.id_tarea);
        }
    });
};

// ---------- Estudiante: tarea.html?id=ID ----------
async function iniciarTarea() {
    const usuario = await exigirSesion(['estudiante']);
    if (!usuario) return;
    const idTarea = Number(parametro('id'));
    const contenedor = document.querySelector('#contenido');
    if (!idTarea) return mostrarVacio(contenedor, 'No se indicó la tarea.');
    await dibujarTareaEstudiante(contenedor, idTarea);
}

const dibujarTareaEstudiante = (contenedor, idTarea) => intentar(async () => {
    mostrarCargando(contenedor);
    let datos;
    try { datos = await API.get(`/tareas/${idTarea}`); } catch (error) { return mostrarVacio(contenedor, error.message); }
    const { tarea: t, entrega: en } = datos;
    const puedeEntregar = t.estado === 'publicada' && en?.estado !== 'corregida' && (!t.vencida || en?.estado === 'devuelta');
    let correccion = '';
    if (en?.estado === 'corregida') {
        correccion = `<div class="tarjeta correccion">
            <h2>Corrección</h2>
            <div class="nota-grande"><span class="numero ${claseNota(en.nota)}">${fmtNota(en.nota)}</span><span>de 10</span></div>
            ${en.comentario_bien ? `<div class="comentario bien"><strong>✅ Qué estuvo bien</strong><p class="texto-largo">${esc(en.comentario_bien)}</p></div>` : ''}
            ${en.comentario_mejorar ? `<div class="comentario mejorar"><strong>✏️ Qué hay que mejorar</strong><p class="texto-largo">${esc(en.comentario_mejorar)}</p></div>` : ''}
        </div>`;
    } else if (en?.estado === 'devuelta') {
        correccion = `<div class="tarjeta correccion"><h2>Tu docente te la devolvió para rehacer</h2>
            <div class="comentario mejorar"><strong>✏️ Qué tenés que corregir</strong><p class="texto-largo">${esc(en.comentario_mejorar || '')}</p></div>
            ${en.comentario_bien ? `<div class="comentario bien"><strong>✅ Lo que ya está bien</strong><p class="texto-largo">${esc(en.comentario_bien)}</p></div>` : ''}
            <p class="meta">Corregí tu respuesta abajo y volvé a entregarla.</p></div>`;
    }
    contenedor.innerHTML = `
        <a class="btn btn-sec btn-chico enlace-volver" href="estudiante.html?materia=${t.id_materia}#tareas">← Volver a mis tareas</a>
        <div class="tarjeta">
            <h1>${esc(t.titulo)}</h1>
            <p class="meta">${esc(t.materia)} · ${t.fecha_limite ? `Entregar hasta el ${esc(fmtFecha(t.fecha_limite))}${t.vencida ? ' (ya venció)' : ''}` : 'Sin fecha límite'}</p>
            <h2 style="margin-top:12px">Consigna</h2>
            <p class="texto-largo">${esc(t.consigna)}</p>
            ${htmlEnlace(t.enlace_url, { texto: 'Abrir el material de la consigna' })}
        </div>
        ${correccion}
        <div class="tarjeta">
            <h2>${en ? 'Tu entrega' : 'Tu respuesta'}</h2>
            ${en ? `<p class="meta">${esc(NOMBRES_ENTREGA[en.estado])} · ${esc(fmtFecha(en.entregada_en))}</p>` : ''}
            ${puedeEntregar ? `
            <form id="form-entrega" novalidate>
                <div class="campo"><label for="r-texto">Escribí tu respuesta</label><textarea id="r-texto" name="respuesta" rows="8" maxlength="20000">${esc(en?.respuesta || '')}</textarea></div>
                <div class="campo"><label for="r-enlace">Foto o archivo <span class="opcional">(opcional, un enlace)</span></label>
                    <input type="url" id="r-enlace" name="enlace_url" maxlength="500" value="${esc(en?.enlace_url || '')}" placeholder="https://drive.google.com/…">
                    <small>${esc(AYUDA_ENLACE)}</small><div data-previa></div></div>
                <p class="error-form" hidden></p>
                <button class="btn" type="submit">${en ? 'Volver a entregar' : 'Entregar'}</button>
                ${en?.estado === 'entregada' ? '<p class="meta" style="margin-top:8px">Podés cambiarla hasta que tu docente la corrija.</p>' : ''}
            </form>`
            : `${en?.respuesta ? `<p class="texto-largo">${esc(en.respuesta)}</p>` : ''}${htmlEnlace(en?.enlace_url, { texto: 'Abrir la foto o el archivo que subiste' })}
               ${!en ? `<p class="vacio">${t.estado === 'cerrada' ? 'La tarea está cerrada.' : 'Ya pasó la fecha límite.'} No la entregaste.</p>` : ''}`}
        </div>`;
    const form = contenedor.querySelector('#form-entrega');
    if (!form) return;
    const previa = () => { form.querySelector('[data-previa]').innerHTML = htmlEnlace(form.elements.enlace_url.value, { texto: 'Probar el enlace' }); };
    form.elements.enlace_url.addEventListener('input', conDemora(previa));
    previa();
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const error = form.querySelector('.error-form');
        error.hidden = true;
        const respuesta = form.elements.respuesta.value.trim();
        const enlace = form.elements.enlace_url.value.trim();
        if (!respuesta && !enlace) { error.textContent = 'Escribí tu respuesta o pegá el enlace a tu foto o archivo'; error.hidden = false; return; }
        const boton = form.querySelector('[type=submit]');
        boton.disabled = true;
        try {
            await API.put(`/tareas/${idTarea}/entrega`, { respuesta: respuesta || null, enlace_url: enlace || null });
            mostrarMensaje('¡Entregada! Tu docente recibió un aviso.', 'ok');
            dibujarTareaEstudiante(contenedor, idTarea);
        } catch (err) {
            error.textContent = mensajeDeError(err); error.hidden = false; boton.disabled = false;
        }
    });
});

Object.assign(window, { iniciarTareasDocente, cargarTareasDocente, abrirEntregas, iniciarTarea });
