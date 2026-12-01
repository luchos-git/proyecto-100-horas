// planilla.js: planilla de notas de una materia, tipo Excel. La usan el docente (puede editar),
// el preceptor y el administrador (solo consultan).
//   - Columnas grises: se completan solas (mejor nota de cada examen y nota de cada tarea corregida).
//   - Columnas blancas: las agrega el docente (trabajos en papel, examen escrito, taller...).
//   - Promedio sugerido: lo calcula el sistema. Nota final: la pone el docente.

const TIPOS_COLUMNA = { examen: 'Examen', tarea: 'Tarea', manual: 'Cargada a mano' };

const mostrarPlanilla = async (contenedor, idMateria) => {
    mostrarCargando(contenedor);
    let p;
    try { p = await API.get(`/planillas/${idMateria}`); } catch (error) { return mostrarVacio(contenedor, error.message); }
    const editar = p.puede_editar;
    const celdaNota = (e, c) => {
        const v = e.notas[c.clave];
        if (c.tipo !== 'manual' || !editar) return `<td class="num ${c.tipo !== 'manual' ? 'auto' : ''}">${v === undefined ? '<span class="meta">—</span>' : fmtNota(v)}</td>`;
        return `<td class="num"><input class="celda-nota" type="number" min="0" max="10" step="0.01" inputmode="decimal"
            value="${v ?? ''}" data-columna="${c.id}" data-estudiante="${e.id_usuario}" aria-label="${esc(c.titulo)} de ${esc(e.apellido)}, ${esc(e.nombre)}"></td>`;
    };
    const celdaFinal = (e) => editar
        ? `<td class="num final"><input class="celda-nota celda-final" type="number" min="0" max="10" step="0.01" inputmode="decimal" value="${e.final?.nota ?? ''}"
              data-final="${e.id_usuario}" aria-label="Nota final de ${esc(e.apellido)}, ${esc(e.nombre)}"></td>
           <td><input class="celda-comentario" type="text" maxlength="255" value="${esc(e.final?.comentario || '')}" data-comentario="${e.id_usuario}"
              placeholder="Opcional" aria-label="Comentario de la nota final de ${esc(e.apellido)}"></td>`
        : `<td class="num final"><strong>${e.final ? fmtNota(e.final.nota) : '—'}</strong></td><td>${esc(e.final?.comentario || '')}</td>`;

    // En las materias en conjunto (o generales) se muestra la burbuja de cada estudiante.
    const variasBurbujas = p.materia.cursos.length !== 1;
    contenedor.innerHTML = `
        <div class="encabezado-panel">
            <div><h2 style="margin:0">${esc(p.materia.nombre)} ${etiquetaTipo(p.materia.tipo)}</h2><p class="meta">${esc(p.materia.curso)}${p.materia.especialidad ? ' · ' + esc(p.materia.especialidad) : ''} · ${p.estudiantes.length} estudiantes</p></div>
            <div class="acciones" style="margin:0">
                ${editar ? '<button class="btn" type="button" data-accion="columna">+ Agregar columna</button>' : ''}
                <a class="btn btn-sec" href="/api/planillas/${p.materia.id_materia}/xlsx" download>⬇ Descargar Excel</a>
            </div>
        </div>
        <p class="aviso-info">${editar
            ? 'Las columnas <span class="muestra auto">grises</span> se completan solas con los exámenes y las tareas corregidas. Las blancas las cargás vos (trabajos en papel, taller…): escribí la nota y se guarda sola. La <strong>nota final</strong> la ponés vos; el promedio es solo una sugerencia.'
            : 'Solo consulta: las notas las cargan los docentes de la materia.'}</p>
        ${p.estudiantes.length ? `<div class="tabla-contenedor planilla"><table>
            <thead><tr><th class="fija">Estudiante</th>
                ${p.columnas.map((c) => `<th class="num ${c.tipo !== 'manual' ? 'auto' : ''}" title="${esc(TIPOS_COLUMNA[c.tipo])}">
                    <span class="tipo-col">${esc(TIPOS_COLUMNA[c.tipo])}</span>${esc(c.titulo)}
                    ${c.tipo === 'manual' && editar ? `<span class="acciones-col"><button type="button" class="btn-icono" data-accion="renombrar" data-id="${c.id}" aria-label="Cambiar nombre de ${esc(c.titulo)}">✎</button><button type="button" class="btn-icono" data-accion="borrar-col" data-id="${c.id}" aria-label="Borrar columna ${esc(c.titulo)}">🗑</button></span>` : ''}</th>`).join('')}
                <th class="num">Promedio sugerido</th><th class="num final">Nota final</th><th>Comentario</th></tr></thead>
            <tbody>${p.estudiantes.map((e) => `<tr>
                <td class="fija"><strong>${esc(e.apellido)}</strong>, ${esc(e.nombre)}${variasBurbujas ? `<br><span class="meta">${esc(e.curso)}</span>` : ''}</td>
                ${p.columnas.map((c) => celdaNota(e, c)).join('')}
                <td class="num">${e.promedio === null ? '—' : fmtNota(e.promedio)}</td>
                ${celdaFinal(e)}</tr>`).join('')}</tbody></table></div>`
            : '<p class="vacio">Esta materia todavía no tiene estudiantes.</p>'}`;

    if (!editar) return;
    // Guarda una celda cuando se termina de escribir (al salir del campo o con Enter).
    const guardar = async (input) => {
        const valor = input.value.trim();
        if (valor !== '' && (Number(valor) < 0 || Number(valor) > 10)) { input.classList.add('celda-error'); return mostrarMensaje('La nota tiene que estar entre 0 y 10', 'error'); }
        input.classList.remove('celda-error', 'celda-ok');
        try {
            if (input.dataset.columna) {
                await API.put(`/planillas/columnas/${input.dataset.columna}/notas`, { id_estudiante: Number(input.dataset.estudiante), nota: valor === '' ? null : Number(valor) });
            } else {
                const idE = input.dataset.final || input.dataset.comentario;
                const nota = contenedor.querySelector(`[data-final="${idE}"]`).value.trim();
                const comentario = contenedor.querySelector(`[data-comentario="${idE}"]`).value;
                if (input.dataset.comentario && nota === '') return;   // el comentario se guarda junto con la nota
                await API.put(`/planillas/${idMateria}/finales/${idE}`, { nota: nota === '' ? null : Number(nota), comentario });
            }
            input.classList.add('celda-ok');
            input.dataset.guardado = input.value;
        } catch (error) {
            input.classList.add('celda-error');
            mostrarMensaje(mensajeDeError(error), 'error');
        }
    };
    contenedor.querySelectorAll('.celda-nota, .celda-comentario').forEach((i) => { i.dataset.guardado = i.value; });
    contenedor.onchange = (e) => { const i = e.target.closest('.celda-nota, .celda-comentario'); if (i && i.value !== i.dataset.guardado) guardar(i); };
    contenedor.onkeydown = (e) => {
        if (e.key !== 'Enter' || !e.target.matches('.celda-nota, .celda-comentario')) return;
        e.preventDefault();
        // Enter baja a la fila de abajo, como en Excel.
        const td = e.target.closest('td');
        const fila = td.parentElement.nextElementSibling;
        (fila?.children[td.cellIndex]?.querySelector('input') || e.target).focus();
    };
    contenedor.onclick = async (e) => {
        const b = e.target.closest('[data-accion]');
        if (!b) return;
        const col = p.columnas.find((c) => c.tipo === 'manual' && c.id === Number(b.dataset.id));
        if (b.dataset.accion === 'columna' || b.dataset.accion === 'renombrar') {
            abrirModal({
                titulo: col ? 'Cambiar nombre de la columna' : 'Agregar columna',
                cuerpo: `<div class="campo"><label for="col-titulo">Nombre</label><input type="text" id="col-titulo" name="titulo" maxlength="100" value="${esc(col?.titulo)}" placeholder="Por ejemplo: TP en papel 2, Examen escrito, Taller" required></div>
                    `,
                onGuardar: async (form) => {
                    if (col) await API.put(`/planillas/columnas/${col.id}`, { titulo: form.elements.titulo.value });
                    else await API.post(`/planillas/${idMateria}/columnas`, { titulo: form.elements.titulo.value });
                    mostrarPlanilla(contenedor, idMateria);
                }
            });
        }
        if (b.dataset.accion === 'borrar-col') {
            if (!(await confirmar(`Se borra la columna “${col.titulo}” con todas sus notas.`, { textoSi: 'Borrar columna', peligro: true }))) return;
            await intentar(async () => { await API.del(`/planillas/columnas/${col.id}`); mostrarPlanilla(contenedor, idMateria); });
        }
    };
};

// Selector de materia (agrupado por curso) + planilla. Devuelve una función para recargar.
const activarSelectorPlanilla = (select, contenedor, materias) => {
    const grupos = {};
    for (const m of materias) (grupos[m.curso] ||= []).push(m);
    select.innerHTML = '<option value="">Elegí una materia…</option>' + Object.entries(grupos).map(([curso, ms]) =>
        `<optgroup label="${esc(curso)}">${ms.map((m) => `<option value="${m.id_materia}">${esc(m.nombre)}${m.especialidad ? ' (' + esc(m.especialidad) + ')' : ''}</option>`).join('')}</optgroup>`).join('');
    const cargar = () => (select.value ? mostrarPlanilla(contenedor, Number(select.value)) : mostrarVacio(contenedor, 'Elegí una materia para ver su planilla.'));
    select.onchange = cargar;
    if (materias.length === 1) select.value = materias[0].id_materia;
    cargar();
};

// Notas finales de todo un curso (una fila por estudiante, una columna por materia). Solo consulta.
const mostrarBoletin = async (contenedor, idCurso) => {
    mostrarCargando(contenedor);
    let b;
    try { b = await API.get(`/cursos/${idCurso}/boletin`); } catch (error) { return mostrarVacio(contenedor, error.message); }
    contenedor.innerHTML = `
        <h2 style="margin-bottom:4px">Notas finales de ${esc(b.curso.nombre)}</h2>
        <p class="meta" style="margin-bottom:10px">“—” = sin nota final.</p>
        ${b.estudiantes.length && b.materias.length ? `<div class="tabla-contenedor planilla"><table>
            <thead><tr><th class="fija">Estudiante</th>${b.materias.map((m) => `<th class="num"><span class="tipo-col">${esc(NOMBRES_TIPO[m.tipo] || '')}${m.en_conjunto ? ' · en conjunto' : ''}</span>${esc(m.nombre)}</th>`).join('')}<th class="num">Asistencia diaria</th></tr></thead>
            <tbody>${b.estudiantes.map((e) => `<tr><td class="fija"><strong>${esc(e.apellido)}</strong>, ${esc(e.nombre)}</td>
                ${b.materias.map((m) => { const f = e.finales[m.id_materia]; return `<td class="num" ${f?.comentario ? `title="${esc(f.comentario)}"` : ''}>${f ? `<strong class="${claseNota(f.nota)}">${fmtNota(f.nota)}</strong>` : '—'}</td>`; }).join('')}
                <td class="num">${e.asistencia ? `${fmtNum(e.asistencia.porcentaje_asistencia)} % <span class="meta">(${e.asistencia.ausentes} aus.)</span>` : '—'}</td></tr>`).join('')}</tbody></table></div>`
            : '<p class="vacio">Este curso todavía no tiene estudiantes o materias.</p>'}`;
};

Object.assign(window, { mostrarPlanilla, activarSelectorPlanilla, mostrarBoletin });
