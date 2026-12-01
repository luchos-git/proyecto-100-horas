// evaluaciones.js: pantalla del estudiante, resolución del cuestionario y resultado de un intento.

// ---------- Panel del estudiante ----------
// Arriba hay un botón por cada materia: al tocarlo, todas las pestañas muestran solo esa materia.
let materiaElegida = null;      // null = todas
let misMaterias = [];
let pestanaEstudiante = 'evaluaciones';

async function iniciarEstudiante() {
    const usuario = await exigirSesion(['estudiante']);
    if (!usuario) return;
    const [materias, cursos] = await Promise.all([API.get('/materias'), API.get('/cursos')]);
    misMaterias = materias;
    document.querySelector('#mi-curso').textContent = cursos[0]
        ? `Curso: ${cursos[0].nombre}${cursos[0].turno ? ' · ' + cursos[0].turno : ''}`
        : 'Sin curso asignado. Consultá en preceptoría.';
    const pedida = Number(parametro('materia'));
    materiaElegida = misMaterias.some((m) => m.id_materia === pedida) ? pedida : null;
    dibujarBotonesMateria();
    document.querySelector('#botones-materia').addEventListener('click', (e) => {
        const b = e.target.closest('[data-materia]');
        if (!b) return;
        materiaElegida = Number(b.dataset.materia) || null;
        history.replaceState(null, '', `estudiante.html${materiaElegida ? '?materia=' + materiaElegida : ''}${location.hash}`);
        dibujarBotonesMateria();
        cargarPestanaEstudiante();
    });
    document.querySelector('#lista-evaluaciones').addEventListener('click', alHacerClicEvaluacion);
    activarTabs({ porDefecto: 'evaluaciones', alCambiar: (nombre) => { pestanaEstudiante = nombre; cargarPestanaEstudiante(); } });
}

const dibujarBotonesMateria = () => {
    const boton = (idM, nombre, extra) => `<button type="button" class="boton-materia ${materiaElegida === idM ? 'activa' : ''}" data-materia="${idM ?? ''}" aria-pressed="${materiaElegida === idM}">${esc(nombre)}${extra ? `<small>${esc(extra)}</small>` : ''}</button>`;
    // Agrupadas por tipo: taller, curriculares y prácticas profesionalizantes.
    const grupos = ORDEN_TIPO.map((t) => [t, misMaterias.filter((m) => m.tipo === t)]).filter(([, lista]) => lista.length);
    const detalle = (m) => [m.especialidad, m.en_conjunto ? 'En conjunto' : ''].filter(Boolean).join(' · ');
    document.querySelector('#botones-materia').innerHTML = boton(null, 'Todas las materias', '') + grupos.map(([t, lista]) =>
        `<p class="grupo-tipo">${esc(NOMBRES_TIPO[t])}</p>` + lista.map((m) => boton(m.id_materia, m.nombre, detalle(m))).join('')).join('');
    const m = misMaterias.find((x) => x.id_materia === materiaElegida);
    document.querySelector('#titulo-materia').textContent = m ? m.nombre : 'Todas las materias';
};
const deLaMateria = (x) => !materiaElegida || x.id_materia === materiaElegida;

const cargarPestanaEstudiante = () => {
    if (pestanaEstudiante === 'evaluaciones') cargarDisponibles();
    if (pestanaEstudiante === 'tareas') cargarMisTareas();
    if (pestanaEstudiante === 'notas') cargarMisNotas();
    if (pestanaEstudiante === 'asistencia') cargarMiAsistencia();
};

const cargarDisponibles = () => intentar(async () => {
    const contenedor = document.querySelector('#lista-evaluaciones');
    mostrarCargando(contenedor);
    const lista = (await API.get('/evaluaciones/disponibles')).filter(deLaMateria);
    if (!lista.length) return mostrarVacio(contenedor, materiaElegida ? 'Por ahora no hay evaluaciones de esta materia.' : 'Por ahora no hay evaluaciones disponibles.');
    contenedor.innerHTML = lista.map(tarjetaEvaluacion).join('');
});

const tarjetaEvaluacion = (c) => {
    let boton;
    if (c.id_intento_en_curso) boton = `<button class="btn" data-accion="continuar" data-intento="${c.id_intento_en_curso}">Continuar</button>`;
    else if (!c.abierta) boton = `<button class="btn" disabled>Abre el ${esc(fmtFecha(c.fecha_apertura))}</button>`;
    else if (c.intentos_realizados >= c.intentos_permitidos) boton = '<button class="btn" disabled>Sin intentos disponibles</button>';
    else boton = `<button class="btn" data-accion="iniciar" data-id="${c.id_cuestionario}" data-duracion="${c.duracion_minutos || ''}">Comenzar</button>`;
    return `
        <article class="tarjeta">
            <h3>${esc(c.titulo)}</h3>
            <p class="meta">${esc(c.materia)} · ${esc(c.docente)}</p>
            ${c.descripcion ? `<p style="margin-top:8px">${esc(c.descripcion)}</p>` : ''}
            <ul class="datos">
                <li>📝 ${c.cantidad_preguntas} preguntas</li>
                <li>⏱ ${c.duracion_minutos ? c.duracion_minutos + ' minutos' : 'Sin límite de tiempo'}</li>
                <li>🔁 Intentos: ${c.intentos_realizados} de ${c.intentos_permitidos}</li>
                ${c.fecha_cierre ? `<li>📅 Cierra: ${esc(fmtFecha(c.fecha_cierre))}</li>` : ''}
                ${c.mejor_nota !== null ? `<li>⭐ Tu mejor nota: <strong>${fmtNota(c.mejor_nota)}</strong></li>` : ''}
            </ul>
            <div class="acciones">${boton}</div>
        </article>`;
};

const alHacerClicEvaluacion = async (evento) => {
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;
    if (boton.dataset.accion === 'continuar') { location.href = `cuestionario.html?intento=${boton.dataset.intento}`; return; }
    const duracion = boton.dataset.duracion;
    const aviso = duracion
        ? `Tenés ${duracion} minutos. El tiempo empieza a correr ahora y no se detiene aunque cierres la página.`
        : 'Vas a empezar la evaluación. Podés ir y volver entre preguntas antes de entregar.';
    if (!(await confirmar(aviso, { textoSi: 'Empezar', titulo: 'Comenzar evaluación' }))) return;
    boton.disabled = true;
    await intentar(async () => {
        const { id_intento } = await API.post(`/evaluaciones/${boton.dataset.id}/iniciar`);
        location.href = `cuestionario.html?intento=${id_intento}`;
    });
    boton.disabled = false;
};

// ---------- Tareas del estudiante ----------
const estadoTarea = (t) => {
    if (t.mi_estado === 'corregida') return ['aprobado', `Corregida: ${fmtNota(t.mi_nota)}`, 'Ver la corrección', 'btn-sec'];
    if (t.mi_estado === 'devuelta') return ['cerrado', 'Devuelta: tenés que rehacerla', 'Rehacer', ''];
    if (t.mi_estado === 'entregada') return ['en_curso', 'Entregada, falta corregir', 'Ver o cambiar', 'btn-sec'];
    if (t.estado === 'cerrada' || t.vencida) return ['desaprobado', 'No entregada (venció)', 'Ver', 'btn-sec'];
    return ['borrador', 'Pendiente', 'Hacer la tarea', ''];
};
const cargarMisTareas = () => intentar(async () => {
    const contenedor = document.querySelector('#lista-tareas');
    mostrarCargando(contenedor);
    const lista = (await API.get('/tareas')).filter(deLaMateria);
    if (!lista.length) return mostrarVacio(contenedor, materiaElegida ? 'No hay tareas de esta materia.' : 'Por ahora no tenés tareas.');
    contenedor.innerHTML = lista.map((t) => {
        const [clase, texto, accion, claseBoton] = estadoTarea(t);
        return `<article class="tarjeta ${clase === 'cerrado' || clase === 'borrador' ? 'tarjeta-pendiente' : ''}">
            <h3>${esc(t.titulo)}</h3>
            <p class="meta">${esc(t.materia)} · ${esc(t.docente)}</p>
            <ul class="datos"><li><span class="etiqueta etiqueta-${clase}">${esc(texto)}</span></li>
                <li>📅 ${t.fecha_limite ? 'Entregar hasta el ' + esc(fmtFecha(t.fecha_limite)) : 'Sin fecha límite'}</li></ul>
            <div class="acciones"><a class="btn ${claseBoton}" href="tarea.html?id=${t.id_tarea}">${esc(accion)}</a></div>
        </article>`;
    }).join('');
});

// ---------- Mis notas: la fila de cada materia en la planilla del docente + historial de exámenes ----------
const cargarMisNotas = () => intentar(async () => {
    const contenedor = document.querySelector('#lista-notas');
    mostrarCargando(contenedor);
    const [porMateria, intentos] = await Promise.all([API.get('/mis-notas'), API.get('/mis-calificaciones')]);
    const materias = porMateria.filter(deLaMateria);
    contenedor.innerHTML = materias.length ? materias.map((m) => `
        <article class="tarjeta">
            <div class="encabezado-panel" style="margin-bottom:8px">
                <div><h3>${esc(m.materia)} ${etiquetaTipo(m.tipo)}</h3>${m.especialidad ? `<p class="meta">${esc(m.especialidad)}</p>` : ''}</div>
                <div class="nota-final ${m.final ? claseNota(m.final.nota) : ''}"><span>Nota final</span><strong>${m.final ? fmtNota(m.final.nota) : 'Todavía no'}</strong></div>
            </div>
            ${m.final?.comentario ? `<p class="comentario bien" style="margin-bottom:8px">💬 ${esc(m.final.comentario)}</p>` : ''}
            ${m.columnas.length ? `<div class="tabla-contenedor"><table><thead><tr><th>Trabajo</th><th>Tipo</th><th class="num">Nota</th></tr></thead><tbody>
                ${m.columnas.map((c) => `<tr><td>${esc(c.titulo)}</td><td class="meta">${esc(TIPOS_NOTA[c.tipo])}</td><td class="num">${m.notas[c.clave] === undefined ? '<span class="meta">—</span>' : `<strong>${fmtNota(m.notas[c.clave])}</strong>`}</td></tr>`).join('')}
                <tr class="fila-total"><td colspan="2">Promedio de lo corregido</td><td class="num">${m.promedio === null ? '—' : fmtNota(m.promedio)}</td></tr>
            </tbody></table></div>` : '<p class="meta">Todavía no hay trabajos con nota en esta materia.</p>'}
        </article>`).join('') : '<p class="vacio">No hay materias para mostrar.</p>';
    misCalificaciones = intentos.filter(deLaMateria);
    dibujarCalificaciones();
});
const TIPOS_NOTA = { examen: 'Evaluación', tarea: 'Tarea', manual: 'Trabajo en clase / papel' };

let misCalificaciones = [];
const dibujarCalificaciones = () => {
    const filas = misCalificaciones;
    const tabla = document.querySelector('#tabla-calificaciones');
    if (!filas.length) return mostrarVacio(tabla, 'Todavía no rendiste evaluaciones en línea.');
    tabla.innerHTML = `<table>
        <thead><tr><th>Fecha</th><th>Materia</th><th>Evaluación</th><th class="num">Intento</th><th class="num">Puntos</th><th class="num">Nota</th><th class="num">Promedio del grupo</th><th></th></tr></thead>
        <tbody>${filas.map((c) => `<tr>
            <td>${esc(fmtFecha(c.fecha_entrega))}</td><td>${esc(c.materia)}</td><td>${esc(c.cuestionario)}</td>
            <td class="num">${c.numero_intento}</td><td class="num">${fmtNum(c.puntos_obtenidos)} / ${fmtNum(c.puntos_totales)}</td>
            <td class="num"><strong>${fmtNota(c.nota)}</strong> ${etiqueta(claseNota(c.nota))}</td>
            <td class="num">${fmtNota(c.promedio_cuestionario)}</td>
            <td><a class="btn btn-sec btn-chico" href="resultados.html?intento=${c.id_intento}">Ver detalle</a></td></tr>`).join('')}</tbody></table>`;
    if (filas.some((c) => c.observacion)) {
        tabla.innerHTML += '';
    }
};

// ---------- Mi asistencia ----------
const cargarMiAsistencia = () => intentar(async () => {
    const contenedor = document.querySelector('#tabla-asistencia');
    mostrarCargando(contenedor);
    const filas = (await API.get('/asistencia/mia')).filter((f) => !materiaElegida || f.id_materia === materiaElegida || f.id_materia === null);
    if (!filas.length) return mostrarVacio(contenedor, 'Todavía no hay asistencia registrada.');
    contenedor.innerHTML = `<table><thead><tr><th>Dónde</th><th class="num">Presentes</th><th class="num">Tardes</th><th class="num">Justificadas</th><th class="num">Ausentes</th><th class="num">% de asistencia</th></tr></thead>
        <tbody>${filas.map((f) => `<tr><td>${esc(f.materia)}</td><td class="num">${f.presentes}</td><td class="num">${f.tardes}</td><td class="num">${f.justificadas}</td>
            <td class="num">${f.ausentes}</td><td class="num"><strong class="${Number(f.porcentaje_asistencia) < 75 ? 'texto-alerta' : ''}">${fmtNum(f.porcentaje_asistencia)} %</strong></td></tr>`).join('')}</tbody></table>`;
});

// ---------- Resolver un cuestionario ----------
async function iniciarCuestionario() {
    const usuario = await exigirSesion(['estudiante']);
    if (!usuario) return;
    const idIntento = Number(new URLSearchParams(location.search).get('intento'));
    if (!idIntento) { location.href = 'estudiante.html'; return; }

    let intento;
    try {
        intento = await API.get(`/intentos/${idIntento}`);
    } catch (error) {
        mostrarMensaje(error.message, 'error');
        setTimeout(() => { location.href = 'estudiante.html'; }, 1800);
        return;
    }
    // Si ya se entregó (o se acabó el tiempo), vamos directo al resultado.
    if (intento.estado !== 'en_curso') { location.href = `resultados.html?intento=${idIntento}`; return; }

    const estado = { intento, indice: 0, respuestas: { ...intento.respuestas }, cola: Promise.resolve(), entregando: false };
    const preguntas = intento.preguntas;
    const letras = ['A', 'B', 'C', 'D', 'E', 'F'];
    const $ = (selector) => document.querySelector(selector);

    $('#q-titulo').textContent = intento.cuestionario.titulo;
    $('#q-meta').textContent = `${intento.cuestionario.materia} · ${intento.cuestionario.docente} · Intento ${intento.numero_intento}`;
    $('#q-descripcion').textContent = intento.cuestionario.descripcion || '';
    document.title = `${intento.cuestionario.titulo} · Aula de Evaluaciones`;
    $('#q-cargando').hidden = true;
    $('#quiz').hidden = false;

    const cantidadRespondidas = () => preguntas.filter((p) => estado.respuestas[p.id_pregunta]).length;

    const dibujar = () => {
        const p = preguntas[estado.indice];
        const elegida = estado.respuestas[p.id_pregunta];
        $('#q-numero').textContent = `Pregunta ${estado.indice + 1} de ${preguntas.length} · vale ${fmtNum(p.puntaje)} ${Number(p.puntaje) === 1 ? 'punto' : 'puntos'}`;
        $('#q-enunciado').textContent = p.enunciado;
        $('#q-imagen').innerHTML = p.imagen_url ? htmlEnlace(p.imagen_url, { texto: 'Ver la imagen más grande' }) : '';
        $('#q-opciones').innerHTML = p.opciones.map((o, i) => `
            <label class="opcion-quiz ${elegida === o.id_opcion ? 'elegida' : ''}">
                <input type="radio" name="opcion" value="${o.id_opcion}" ${elegida === o.id_opcion ? 'checked' : ''}>
                <span class="letra">${letras[i]}</span><span>${esc(o.texto)}</span>
            </label>`).join('');
        $('#b-limpiar').hidden = !elegida;
        $('#b-anterior').disabled = estado.indice === 0;
        $('#b-siguiente').disabled = estado.indice === preguntas.length - 1;
        $('#b-entregar').classList.toggle('btn-sec', estado.indice !== preguntas.length - 1);
        $('#q-progreso').textContent = `Respondiste ${cantidadRespondidas()} de ${preguntas.length}`;
        $('#q-barra').style.width = `${(cantidadRespondidas() / preguntas.length) * 100}%`;
        $('#q-navegador').innerHTML = preguntas.map((q, i) =>
            `<button type="button" data-ir="${i}" class="${estado.respuestas[q.id_pregunta] ? 'respondida' : ''} ${i === estado.indice ? 'actual' : ''}" aria-label="Pregunta ${i + 1}${estado.respuestas[q.id_pregunta] ? ' (respondida)' : ''}">${i + 1}</button>`).join('');
    };

    const avisoGuardado = (texto, error = false) => { const c = $('#q-guardado'); c.textContent = texto; c.classList.toggle('error', error); };

    // Cada respuesta se guarda en MySQL apenas se elige, una detrás de otra (así no se pisan).
    const guardar = (idPregunta, idOpcion) => {
        if (idOpcion === null) delete estado.respuestas[idPregunta]; else estado.respuestas[idPregunta] = idOpcion;
        dibujar();
        avisoGuardado('Guardando…');
        estado.cola = estado.cola.then(async () => {
            try {
                await API.put(`/intentos/${idIntento}/respuestas`, { id_pregunta: idPregunta, id_opcion: idOpcion });
                avisoGuardado('Respuesta guardada ✓');
            } catch (error) {
                if (error.estado === 409) { mostrarMensaje(error.message, 'error'); setTimeout(() => { location.href = `resultados.html?intento=${idIntento}`; }, 1500); return; }
                avisoGuardado('No se pudo guardar tu respuesta. Revisá tu conexión y volvé a elegirla.', true);
            }
        });
        return estado.cola;
    };

    $('#q-opciones').addEventListener('change', (e) => {
        if (e.target.name === 'opcion') guardar(preguntas[estado.indice].id_pregunta, Number(e.target.value));
    });
    $('#b-limpiar').addEventListener('click', () => guardar(preguntas[estado.indice].id_pregunta, null));
    $('#b-anterior').addEventListener('click', () => { if (estado.indice > 0) { estado.indice--; dibujar(); } });
    $('#b-siguiente').addEventListener('click', () => { if (estado.indice < preguntas.length - 1) { estado.indice++; dibujar(); } });
    $('#q-navegador').addEventListener('click', (e) => {
        const boton = e.target.closest('button[data-ir]');
        if (boton) { estado.indice = Number(boton.dataset.ir); dibujar(); }
    });

    const entregar = async ({ automatica = false } = {}) => {
        if (estado.entregando) return;
        if (!automatica) {
            const sinResponder = preguntas.length - cantidadRespondidas();
            const texto = (sinResponder ? `Te quedan ${sinResponder} sin responder (cuentan como incorrectas). ` : 'Respondiste todas las preguntas. ')
                + 'Cuando entregues no vas a poder cambiar nada.';
            if (!(await confirmar(texto, { textoSi: 'Entregar', titulo: '¿Entregar el examen?' }))) return;
        }
        estado.entregando = true;
        $('#b-entregar').disabled = true;
        try {
            await estado.cola;                                  // esperamos que se terminen de guardar las respuestas
            await API.post(`/intentos/${idIntento}/entregar`);
        } catch (error) {
            // 409 = ya estaba entregado (por ejemplo, se acabó el tiempo): igual vamos al resultado.
            if (error.estado !== 409) {
                estado.entregando = false;
                $('#b-entregar').disabled = false;
                mostrarMensaje(mensajeDeError(error), 'error');
                return;
            }
        }
        location.href = `resultados.html?intento=${idIntento}`;
    };
    $('#b-entregar').addEventListener('click', () => entregar());

    // Reloj: el tiempo restante lo calcula el servidor; el navegador solo lo muestra.
    if (intento.segundos_restantes !== null) {
        const fin = Date.now() + intento.segundos_restantes * 1000;
        const reloj = $('#q-reloj');
        reloj.hidden = false;
        const tic = () => {
            const falta = Math.max(0, Math.round((fin - Date.now()) / 1000));
            reloj.textContent = `${String(Math.floor(falta / 60)).padStart(2, '0')}:${String(falta % 60).padStart(2, '0')}`;
            reloj.classList.toggle('poco', falta <= 60);
            if (falta === 0) { clearInterval(intervalo); mostrarMensaje('Se terminó el tiempo: se entrega tu examen.', 'error'); entregar({ automatica: true }); }
        };
        const intervalo = setInterval(tic, 1000);
        tic();
    }
    dibujar();
}

// ---------- Resultado de un intento (y vista general de resultados de un cuestionario para el docente) ----------
async function iniciarResultados() {
    const usuario = await exigirSesion(['estudiante', 'docente', 'administrador']);
    if (!usuario) return;
    const parametros = new URLSearchParams(location.search);
    const volver = document.querySelector('#volver');
    volver.href = usuario.rol === 'estudiante' ? 'estudiante.html#calificaciones' : `${PANELES[usuario.rol]}#${usuario.rol === 'docente' ? 'cuestionarios' : 'resultados'}`;
    volver.textContent = '← Volver a mi panel';

    if (parametros.get('intento')) return mostrarResultadoIntento(Number(parametros.get('intento')), usuario);
    if (parametros.get('cuestionario') && usuario.rol !== 'estudiante') return mostrarResultadosCuestionario(Number(parametros.get('cuestionario')), usuario);
    location.href = PANELES[usuario.rol];
}

const mostrarResultadoIntento = async (idIntento, usuario) => {
    const contenido = document.querySelector('#contenido');
    let i;
    try { i = await API.get(`/intentos/${idIntento}`); } catch (error) { return mostrarVacio(contenido, error.message); }
    if (i.estado === 'en_curso' && usuario.rol === 'estudiante') { location.href = `cuestionario.html?intento=${idIntento}`; return; }
    const c = i.calificacion;
    const letras = ['A', 'B', 'C', 'D', 'E', 'F'];
    const detalle = !i.correctas_visibles
        ? '<div class="aviso-info">Las respuestas correctas se muestran cuando uses todos tus intentos o se cierre la evaluación.</div>'
        : i.preguntas.map((p, n) => `
            <article class="tarjeta revision-pregunta">
                <p class="meta">Pregunta ${n + 1} · ${fmtNum(p.puntaje)} ${Number(p.puntaje) === 1 ? 'punto' : 'puntos'} · ${p.acertada ? '✅ Correcta' : (i.respuestas[p.id_pregunta] ? '❌ Incorrecta' : '⚪ Sin responder')}</p>
                <p class="pregunta-enunciado">${esc(p.enunciado)}</p>
                ${p.imagen_url ? htmlEnlace(p.imagen_url, { texto: 'Ver la imagen más grande' }) : ''}
                ${p.opciones.map((o, k) => {
                    const elegida = i.respuestas[p.id_pregunta] === o.id_opcion;
                    const clase = o.es_correcta ? 'correcta' : (elegida ? 'incorrecta' : '');
                    return `<div class="opcion-quiz revision ${clase}"><span class="letra">${letras[k]}</span><span>${esc(o.texto)}${elegida ? ' <strong>(tu respuesta)</strong>' : ''}${o.es_correcta ? ' <strong>✓</strong>' : ''}</span></div>`;
                }).join('')}
            </article>`).join('');
    contenido.innerHTML = `
        <div class="tarjeta">
            <h1>${esc(i.cuestionario.titulo)}</h1>
            <p class="meta">${esc(i.cuestionario.materia)} · ${esc(i.cuestionario.docente)} · Intento ${i.numero_intento}${usuario.rol !== 'estudiante' ? ' · ' + esc(i.estudiante) : ''}</p>
            <p class="meta">Entregado: ${esc(fmtFecha(i.fecha_entrega))}</p>
        </div>
        ${c ? `<div class="tarjeta nota-grande">
            <p class="meta">Tu nota</p>
            <p class="numero ${claseNota(c.nota)}">${fmtNota(c.nota)}</p>
            <p>${etiqueta(claseNota(c.nota))} · ${fmtNum(c.puntos_obtenidos)} de ${fmtNum(c.puntos_totales)} puntos · ${fmtNum(c.porcentaje)}%</p>
            ${c.observacion ? `<p class="aviso-info" style="margin-top:12px"><strong>Observación del docente:</strong> ${esc(c.observacion)}</p>` : ''}
        </div>` : '<div class="aviso-info">Este intento todavía no tiene calificación.</div>'}
        ${detalle}`;
};

Object.assign(window, { iniciarEstudiante, iniciarCuestionario, iniciarResultados });
