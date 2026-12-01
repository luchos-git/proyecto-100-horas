// modulos.js: funciones de ayuda que usan todas las pantallas.

// Escapa texto antes de ponerlo en el HTML: evita que alguien escriba código en una pregunta o nombre.
const esc = (valor) => String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// '2026-11-29 14:30:00' -> '29/11/2026 14:30'
const fmtFecha = (texto) => {
    if (!texto) return '—';
    const [fecha, hora = ''] = texto.split(' ');
    const [a, m, d] = fecha.split('-');
    return `${d}/${m}/${a}${hora ? ' ' + hora.slice(0, 5) : ''}`;
};
// Para <input type="datetime-local">
const aFechaInput = (texto) => (texto ? texto.slice(0, 16).replace(' ', 'T') : '');
const fmtNota = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const fmtNum = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 }));
const claseNota = (n) => (Number(n) >= 6 ? 'aprobado' : 'desaprobado');

const NOMBRES_ESTADO = { borrador: 'Borrador', publicado: 'Publicado', cerrado: 'Cerrado', en_curso: 'En curso', corregido: 'Corregido', aprobado: 'Aprobado', desaprobado: 'Desaprobado', activo: 'Activo', inactivo: 'Desactivado' };
const etiqueta = (estado) => `<span class="etiqueta etiqueta-${esc(estado)}">${esc(NOMBRES_ESTADO[estado] || estado)}</span>`;

// Tipo de materia: taller, curricular o prácticas profesionalizantes.
const NOMBRES_TIPO = { taller: 'Taller', curricular: 'Curricular', practicas: 'Prácticas profesionalizantes' };
const ORDEN_TIPO = ['taller', 'curricular', 'practicas'];
const etiquetaTipo = (tipo) => (NOMBRES_TIPO[tipo] ? `<span class="etiqueta etiqueta-tipo-${esc(tipo)}">${esc(NOMBRES_TIPO[tipo])}</span>` : '');

// <option> de cursos agrupados por año: <optgroup label="7° año">7° 1ª Programación…</optgroup>
const opcionesCursosPorAnio = (cursos, seleccionado = null) => {
    const anios = [...new Set(cursos.map((c) => c.anio))].sort((a, b) => a - b);
    return anios.map((a) => `<optgroup label="${a}° año">${cursos.filter((c) => c.anio === a).map((c) =>
        `<option value="${c.id_curso}" ${c.id_curso === seleccionado ? 'selected' : ''}>${esc(c.nombre)}${c.activo === 0 ? ' (inactivo)' : ''}</option>`).join('')}</optgroup>`).join('');
};

const mensajeDeError = (error) => error.message + (Array.isArray(error.detalle) ? ': ' + error.detalle.join(' · ') : '');

// Ventana emergente con formulario. onGuardar(form, datos) puede lanzar un error: se muestra dentro de la ventana.
const abrirModal = ({ titulo, cuerpo, textoGuardar = 'Guardar', onGuardar, claseGuardar = '' }) => {
    const dialogo = document.createElement('dialog');
    dialogo.className = 'modal';
    dialogo.innerHTML = `
        <form class="modal-form" novalidate>
            <header class="modal-cab"><h2>${esc(titulo)}</h2><button type="button" class="cerrar" aria-label="Cerrar">✕</button></header>
            <div class="modal-cuerpo">${cuerpo}</div>
            <p class="error-form" hidden></p>
            <footer class="modal-pie">
                <button type="button" class="btn btn-sec" data-cancelar>Cancelar</button>
                ${onGuardar ? `<button type="submit" class="btn ${claseGuardar}">${esc(textoGuardar)}</button>` : ''}
            </footer>
        </form>`;
    document.body.appendChild(dialogo);
    const formulario = dialogo.querySelector('form');
    const errorForm = dialogo.querySelector('.error-form');
    const cerrar = () => { if (dialogo.close) dialogo.close(); else dialogo.removeAttribute('open'); dialogo.remove(); };
    dialogo.cerrar = cerrar;
    dialogo.querySelector('.cerrar').addEventListener('click', cerrar);
    dialogo.querySelector('[data-cancelar]').addEventListener('click', cerrar);
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); });
    formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        if (!onGuardar) return cerrar();
        const boton = formulario.querySelector('[type="submit"]');
        boton.disabled = true;
        errorForm.hidden = true;
        try {
            await onGuardar(formulario, new FormData(formulario));
            cerrar();
        } catch (error) {
            errorForm.textContent = mensajeDeError(error);
            errorForm.hidden = false;
            boton.disabled = false;
        }
    });
    if (dialogo.showModal) dialogo.showModal(); else dialogo.setAttribute('open', '');
    const primero = formulario.querySelector('input:not([type=hidden]), select, textarea');
    if (primero) primero.focus();
    return dialogo;
};

// Pregunta "¿seguro?" y devuelve true o false.
const confirmar = (mensaje, { textoSi = 'Aceptar', peligro = false, titulo = '¿Seguro?' } = {}) =>
    new Promise((resolver) => {
        const dialogo = abrirModal({
            titulo, cuerpo: `<p>${esc(mensaje)}</p>`, textoGuardar: textoSi, claseGuardar: peligro ? 'btn-peligro' : '',
            onGuardar: async () => { resolver(true); }
        });
        dialogo.addEventListener('close', () => resolver(false));
    });

// Pestañas controladas por el # de la URL (#evaluaciones, #calificaciones...). Sirve el botón "atrás" y los enlaces del menú.
const activarTabs = ({ porDefecto, alCambiar }) => {
    const botones = [...document.querySelectorAll('[data-tab]')];
    const paneles = [...document.querySelectorAll('[data-panel]')];
    const nombres = botones.map((b) => b.dataset.tab);
    const mostrar = () => {
        let nombre = location.hash.slice(1);
        if (!nombres.includes(nombre)) nombre = porDefecto;
        botones.forEach((b) => { const activa = b.dataset.tab === nombre; b.classList.toggle('activa', activa); b.setAttribute('aria-selected', activa); });
        paneles.forEach((p) => { p.hidden = p.dataset.panel !== nombre; });
        if (alCambiar) alCambiar(nombre);
    };
    botones.forEach((b) => b.addEventListener('click', () => {
        if (location.hash.slice(1) === b.dataset.tab) mostrar(); else location.hash = b.dataset.tab;
    }));
    window.addEventListener('hashchange', mostrar);
    mostrar();
};

const mostrarCargando = (elemento, texto = 'Cargando…') => { elemento.innerHTML = `<p class="cargando">${esc(texto)}</p>`; };
const mostrarVacio = (elemento, texto) => { elemento.innerHTML = `<p class="vacio">${esc(texto)}</p>`; };
// Ejecuta una acción y, si falla, muestra el error en pantalla.
const intentar = async (accion) => {
    try { return await accion(); } catch (error) {
        mostrarMensaje(mensajeDeError(error), 'error');
        if (!error.estado || error.estado >= 500) console.error(error);   // los avisos normales (400-499) ya se muestran en pantalla
    }
};

// ---------- Enlaces e imágenes (fotos de Drive, gráficos, etc.) ----------
// Solo se muestran enlaces http/https: un "javascript:..." nunca llega a un href o a un src.
const enlaceSeguro = (url) => {
    try { const u = new URL(url); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; }
};
// Un enlace de Google Drive ("…/file/d/ID/view") no es una imagen: se convierte al de su vista previa.
const aImagen = (url) => {
    const seguro = enlaceSeguro(url);
    const drive = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/.exec(seguro);
    return drive ? `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w1200` : seguro;
};
const pareceImagen = (url) => /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url) || /drive\.google\.com/.test(url);
// Imagen (si se puede mostrar) + enlace para abrirla aparte.
const htmlEnlace = (url, { texto = 'Abrir enlace', imagen = true } = {}) => {
    const seguro = enlaceSeguro(url);
    if (!seguro) return '';
    const img = imagen && pareceImagen(seguro)
        ? `<img class="imagen-enlace" src="${esc(aImagen(seguro))}" alt="Imagen adjunta" loading="lazy" referrerpolicy="no-referrer" data-ocultar-si-falla>`
        : '';
    return `<div class="adjunto">${img}<a href="${esc(seguro)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(texto)}</a></div>`;
};
// Si una imagen no carga (por ejemplo, el archivo de Drive no está compartido), se oculta y queda solo el enlace.
document.addEventListener('error', (e) => {
    if (e.target.matches?.('img[data-ocultar-si-falla]')) {
        e.target.replaceWith(Object.assign(document.createElement('p'), { className: 'meta', textContent: 'No se pudo mostrar la imagen. Si es de Drive, compartila como “Cualquier persona con el enlace”.' }));
    }
}, true);
const AYUDA_ENLACE = 'Enlace de Drive compartido como «Cualquier persona con el enlace».';

// "martes 1 de diciembre de 2026" a partir de "2026-12-01"
const fechaEnLetras = (texto) => {
    if (!texto) return '';
    const [a, m, d] = texto.slice(0, 10).split('-').map(Number);
    const f = new Date(a, m - 1, d);
    const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return `${DIAS[f.getDay()]} ${d} de ${MES[m - 1]} de ${a}`;
};
const hoyTexto = () => { const f = new Date(); return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`; };
const sumarDias = (texto, dias) => {
    const [a, m, d] = texto.split('-').map(Number);
    const f = new Date(a, m - 1, d + dias);
    return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};
// Ejecuta la función un rato después de la última tecla (para no recalcular en cada letra).
const conDemora = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
// Parámetro de la dirección (?materia=3)
const parametro = (nombre) => new URLSearchParams(location.search).get(nombre);
