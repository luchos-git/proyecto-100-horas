// asistencia.js: planilla de presentes y ausentes. La usan el preceptor (asistencia diaria del curso),
// el docente (asistencia de su materia) y el administrador (solo consulta).
// Para elegir el día se usan botones "día anterior / siguiente" y la fecha escrita en palabras
// (sin el calendario del navegador, que según el idioma muestra mes/día o día/mes).

const ESTADOS_ASIS = [
    ['presente', 'Presente', 'P'], ['ausente', 'Ausente', 'A'], ['tarde', 'Tarde', 'T'], ['justificado', 'Justificado', 'J']
];

// filtro: { curso: ID } para la diaria, o { materia: ID } para la de una materia.
const mostrarAsistencia = async (contenedor, filtro, fecha = hoyTexto()) => {
    mostrarCargando(contenedor);
    const q = new URLSearchParams({ ...filtro, fecha });
    let a;
    try { a = await API.get(`/asistencia?${q}`); } catch (error) { return mostrarVacio(contenedor, error.message); }
    const editar = a.puede_editar;
    const nueva = !a.planilla;
    const esHoy = a.fecha === hoyTexto();
    contenedor.innerHTML = `
        <div class="selector-dia">
            <button type="button" class="btn btn-sec" data-dia="-1">◀ Día anterior</button>
            <div class="dia-actual"><strong>${esc(fechaEnLetras(a.fecha))}</strong>${esHoy ? ' <span class="etiqueta etiqueta-publicado">Hoy</span>' : ''}
                <small>${esc(a.curso.nombre)}${a.materia ? ' · ' + esc(a.materia.nombre) : ' · Asistencia diaria'}</small></div>
            <button type="button" class="btn btn-sec" data-dia="1" ${esHoy ? 'disabled' : ''}>Día siguiente ▶</button>
            ${esHoy ? '' : '<button type="button" class="btn btn-sec btn-chico" data-dia="hoy">Volver a hoy</button>'}
        </div>
        <p class="${nueva ? 'aviso-info' : 'meta'}" style="margin:8px 0 12px">${nueva
            ? 'Sin asistencia tomada este día.'
            : `Tomada por ${esc(a.planilla.tomada_por || '—')} (${esc(fmtFecha(a.planilla.tomada_en))}).`}</p>
        ${a.en_conjunto ? `<p class="meta" style="margin:-4px 0 10px">En conjunto: ${esc(a.cursos.map((c) => c.nombre).join(' y '))}</p>` : ''}
        ${a.estudiantes.length ? `
        ${editar ? '<div class="acciones" style="margin:0 0 10px"><button type="button" class="btn btn-sec btn-chico" data-todos="presente">Todos presentes</button></div>' : ''}
        <ul class="lista-asistencia">${a.estudiantes.map((e) => {
            const estado = e.estado || (editar && nueva ? 'presente' : null);
            return `<li data-estudiante="${e.id_usuario}">
                <span class="nombre"><strong>${esc(e.apellido)}</strong>, ${esc(e.nombre)}${a.en_conjunto ? `<small class="meta"> · ${esc(e.curso)}</small>` : ''}</span>
                ${editar ? `<span class="botones-estado" role="radiogroup" aria-label="Asistencia de ${esc(e.apellido)}">${ESTADOS_ASIS.map(([v, t, l]) => `
                    <label class="estado-${v}"><input type="radio" name="e${e.id_usuario}" value="${v}" ${estado === v ? 'checked' : ''}><span title="${t}">${l}<span class="texto-estado"> ${t}</span></span></label>`).join('')}</span>
                    <input type="text" class="obs" maxlength="150" placeholder="Observación (opcional)" value="${esc(e.observacion || '')}" aria-label="Observación de ${esc(e.apellido)}">`
                : `<span class="etiqueta etiqueta-${estado || 'borrador'}">${estado ? ESTADOS_ASIS.find((x) => x[0] === estado)[1] : 'Sin registro'}</span>${e.observacion ? ` <span class="meta">${esc(e.observacion)}</span>` : ''}`}
            </li>`;
        }).join('')}</ul>
        ${editar ? '<div class="acciones"><button type="button" class="btn" data-guardar>Guardar asistencia</button></div>' : ''}`
        : '<p class="vacio">Este curso todavía no tiene estudiantes asignados.</p>'}`;

    contenedor.onclick = async (e) => {
        const dia = e.target.closest('[data-dia]')?.dataset.dia;
        if (dia) return mostrarAsistencia(contenedor, filtro, dia === 'hoy' ? hoyTexto() : sumarDias(a.fecha, Number(dia)));
        if (e.target.closest('[data-todos]')) {
            contenedor.querySelectorAll('input[type=radio][value=presente]').forEach((r) => { r.checked = true; });
            return;
        }
        if (!e.target.closest('[data-guardar]')) return;
        const registros = [...contenedor.querySelectorAll('.lista-asistencia li')].map((li) => ({
            id_estudiante: Number(li.dataset.estudiante),
            estado: li.querySelector('input[type=radio]:checked')?.value,
            observacion: li.querySelector('.obs').value
        }));
        const falta = registros.findIndex((r) => !r.estado);
        if (falta >= 0) return mostrarMensaje(`Falta marcar a ${a.estudiantes[falta].apellido}, ${a.estudiantes[falta].nombre}`, 'error');
        await intentar(async () => {
            const r = await API.put('/asistencia', { ...(filtro.materia ? { id_materia: filtro.materia } : { id_curso: filtro.curso }), fecha: a.fecha, registros });
            mostrarMensaje(`Asistencia guardada: ${r.presentes} de ${r.total} presentes (incluye tardes y justificados)`, 'ok');
            mostrarAsistencia(contenedor, filtro, a.fecha);
        });
    };
};

// Resumen por estudiante: presentes, ausentes, tardes y porcentaje.
const mostrarResumenAsistencia = async (contenedor, filtro) => {
    mostrarCargando(contenedor);
    let r;
    try { r = await API.get(`/asistencia/resumen?${new URLSearchParams(filtro)}`); } catch (error) { return mostrarVacio(contenedor, error.message); }
    contenedor.innerHTML = `
        <h2 style="margin-bottom:4px">${esc(r.curso.nombre)}${r.materia ? ' · ' + esc(r.materia.nombre) : ' · Asistencia diaria'}</h2>
        <p class="meta" style="margin-bottom:10px">${r.fechas.length} ${r.fechas.length === 1 ? 'día registrado' : 'días registrados'}${r.fechas.length ? ` (el último: ${esc(fechaEnLetras(r.fechas[0]))})` : ''}.</p>
        ${r.estudiantes.length ? `<div class="tabla-contenedor"><table>
            <thead><tr><th>Estudiante</th><th class="num">Presentes</th><th class="num">Tardes</th><th class="num">Justificadas</th><th class="num">Ausentes</th><th class="num">% de asistencia</th></tr></thead>
            <tbody>${r.estudiantes.map((e) => {
                const t = e.totales;
                const porc = t ? Number(t.porcentaje_asistencia) : null;
                return `<tr><td>${esc(e.apellido)}, ${esc(e.nombre)}${r.en_conjunto ? `<br><span class="meta">${esc(e.curso)}</span>` : ''}</td>
                    <td class="num">${t?.presentes ?? 0}</td><td class="num">${t?.tardes ?? 0}</td><td class="num">${t?.justificadas ?? 0}</td>
                    <td class="num">${t?.ausentes ?? 0}</td><td class="num"><strong class="${porc !== null && porc < 75 ? 'texto-alerta' : ''}">${porc === null ? '—' : fmtNum(porc) + ' %'}</strong></td></tr>`;
            }).join('')}</tbody></table></div>
            <p class="meta" style="margin-top:8px">En rojo: menos del 75 %.</p>` : '<p class="vacio">No hay estudiantes en este curso.</p>'}`;
};

Object.assign(window, { mostrarAsistencia, mostrarResumenAsistencia });
