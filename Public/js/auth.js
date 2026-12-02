// auth.js: sesión, menú de navegación, ingreso y registro.

const PANELES = { estudiante: 'estudiante.html', docente: 'docente.html', administrador: 'administrador.html', preceptor: 'preceptor.html' };
const NOMBRES_ROL = { estudiante: 'Estudiante', docente: 'Docente', administrador: 'Administrador', preceptor: 'Preceptor/a' };
const MENU = {
    estudiante: [['Evaluaciones', 'estudiante.html#evaluaciones'], ['Tareas', 'estudiante.html#tareas'], ['Mis notas', 'estudiante.html#notas'], ['Asistencia', 'estudiante.html#asistencia']],
    docente: [['Cuestionarios', 'docente.html#cuestionarios'], ['Tareas', 'docente.html#tareas'], ['Planilla de notas', 'docente.html#planilla'], ['Asistencia', 'docente.html#asistencia']],
    preceptor: [['Asistencia', 'preceptor.html#asistencia'], ['Resumen', 'preceptor.html#resumen'], ['Notas del curso', 'preceptor.html#notas']],
    administrador: [['Usuarios', 'administrador.html#usuarios'], ['Cursos', 'administrador.html#cursos'], ['Asignaciones', 'administrador.html#asignaciones'], ['Materias', 'administrador.html#materias'], ['Planillas', 'administrador.html#planillas'], ['Resultados', 'administrador.html#resultados']]
};

const cerrarSesion = async () => {
    try { await API.post('/auth/logout'); } catch { /* si falla igual salimos */ }
    borrarSesion();
    location.href = 'login.html';
};

// Dibuja la barra superior según quién está conectado.
const pintarCabecera = (usuario) => {
    const enlaces = usuario
        ? MENU[usuario.rol].map(([texto, destino]) => `<a href="${destino}">${esc(texto)}</a>`).join('')
        : '<a href="index.html">Inicio</a><a href="login.html">Ingresar</a><a href="registro.html">Crear cuenta</a>';
    const sesion = usuario
        ? `<button class="campana" id="b-avisos" type="button" aria-label="Avisos" aria-expanded="false">🔔<span class="contador" hidden>0</span></button><span class="usuario">${esc(usuario.nombre)} ${esc(usuario.apellido)} · ${esc(NOMBRES_ROL[usuario.rol])}</span><button class="btn btn-sec btn-chico" id="b-clave" type="button">Cambiar contraseña</button> <button class="btn btn-sec btn-chico" id="b-salir" type="button">Cerrar sesión</button>`
        : '';
    // Botones para agrandar la letra y para el modo oscuro (también sin iniciar sesión).
    const accesible = window.Accesibilidad ? `<button class="btn-accesible" id="b-letra" type="button"></button><button class="btn-accesible" id="b-tema" type="button"></button>` : '';
    document.querySelector('#cabecera').innerHTML = `
        <div class="cab-interior">
            <a class="marca" href="${usuario ? PANELES[usuario.rol] : 'index.html'}">
                <img src="img/logo.svg" alt="">
                <span><strong>Aula de Evaluaciones</strong><small>Técnica 7 José Hernández</small></span>
            </a>
            <button class="hamburguesa" type="button" aria-label="Abrir menú" aria-expanded="false" aria-controls="menu">☰</button>
            <nav class="menu" id="menu">${enlaces}${accesible}${sesion}</nav>
        </div>`;
    const menu = document.querySelector('#menu');
    const boton = document.querySelector('.hamburguesa');
    boton.addEventListener('click', () => { const abierto = menu.classList.toggle('abierto'); boton.setAttribute('aria-expanded', abierto); });
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) menu.classList.remove('abierto'); });
    activarAccesibilidad();
    document.querySelector('#b-salir')?.addEventListener('click', cerrarSesion);
    document.querySelector('#b-clave')?.addEventListener('click', formularioCambioClave);
    if (usuario) activarAvisos();
};

// ---------- Letra y modo oscuro ----------
const pintarBotonesAccesibles = () => {
    const bLetra = document.querySelector('#b-letra');
    const bTema = document.querySelector('#b-tema');
    if (!bLetra || !bTema) return;
    const letra = Accesibilidad.nombreLetra();
    bLetra.innerHTML = `Aa<span class="texto-movil"> Tamaño de letra: ${letra}</span>`;
    bLetra.title = `Tamaño de letra: ${letra}. Tocá para cambiarlo`;
    bLetra.setAttribute('aria-label', bLetra.title);
    const oscuro = Accesibilidad.oscuro();
    bTema.innerHTML = `${oscuro ? '☀️' : '🌙'}<span class="texto-movil"> ${oscuro ? 'Modo claro' : 'Modo oscuro'}</span>`;
    bTema.title = oscuro ? 'Pasar a modo claro' : 'Pasar a modo oscuro';
    bTema.setAttribute('aria-label', bTema.title);
};
const activarAccesibilidad = () => {
    if (!window.Accesibilidad) return;
    pintarBotonesAccesibles();
    document.querySelector('#b-letra')?.addEventListener('click', () => {
        const nueva = Accesibilidad.cambiarLetra();
        pintarBotonesAccesibles();
        mostrarMensaje(`Tamaño de letra: ${Accesibilidad.nombreLetra(nueva)}${nueva === 'normal' ? ' (el de tu celular o navegador)' : ''}`, 'ok');
    });
    document.querySelector('#b-tema')?.addEventListener('click', () => {
        Accesibilidad.cambiarTema();
        pintarBotonesAccesibles();
    });
};

// ---------- Avisos (campana) ----------
// Pide los avisos al entrar y cada minuto. Al tocar uno, se marca como leído y lleva a la página que corresponde.
let avisosCargados = [];
const tiempoAtras = (texto) => {
    const t = new Date(texto.replace(' ', 'T'));
    const min = Math.round((Date.now() - t.getTime()) / 60000);
    if (min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    if (min < 1440) return `hace ${Math.round(min / 60)} h`;
    return fmtFecha(texto);
};
const actualizarAvisos = async () => {
    try {
        const { sin_leer, notificaciones } = await API.get('/notificaciones');
        avisosCargados = notificaciones;
        const contador = document.querySelector('#b-avisos .contador');
        if (!contador) return;
        contador.hidden = !sin_leer;
        contador.textContent = sin_leer > 99 ? '99+' : sin_leer;
        document.querySelector('#b-avisos').setAttribute('aria-label', sin_leer ? `Avisos: ${sin_leer} sin leer` : 'Avisos');
    } catch { /* sin conexión: se reintenta en el próximo minuto */ }
};
const activarAvisos = () => {
    const boton = document.querySelector('#b-avisos');
    const panel = Object.assign(document.createElement('div'), { className: 'panel-avisos', hidden: true, id: 'panel-avisos' });
    document.body.appendChild(panel);
    const dibujar = () => {
        panel.innerHTML = `<div class="panel-avisos-cab"><strong>Avisos</strong><button type="button" class="btn btn-sec btn-chico" data-leer-todas>Marcar todos como leídos</button></div>
            ${avisosCargados.length ? `<ul>${avisosCargados.map((n) => `<li class="${n.leida ? '' : 'sin-leer'}"><button type="button" data-aviso="${n.id_notificacion}">
                <span>${esc(n.mensaje)}</span><small>${esc(tiempoAtras(n.creada_en))}</small></button></li>`).join('')}</ul>` : '<p class="vacio">No tenés avisos.</p>'}`;
    };
    boton.addEventListener('click', async () => {
        const abrir = panel.hidden;
        if (abrir) { await actualizarAvisos(); dibujar(); }
        panel.hidden = !abrir;
        boton.setAttribute('aria-expanded', abrir);
    });
    panel.addEventListener('click', async (e) => {
        if (e.target.closest('[data-leer-todas]')) {
            await intentar(() => API.put('/notificaciones/leer-todas'));
            await actualizarAvisos(); dibujar();
            return;
        }
        const item = e.target.closest('[data-aviso]');
        if (!item) return;
        const n = avisosCargados.find((x) => x.id_notificacion === Number(item.dataset.aviso));
        await API.put(`/notificaciones/${n.id_notificacion}/leida`).catch(() => {});
        // Los enlaces de los avisos son páginas del propio sitio (los arma el servidor); igual se revisa.
        if (n.enlace && /^[\w-]+\.html(\?[\w=&-]*)?(#\w+)?$/.test(n.enlace)) location.href = n.enlace;
        else { await actualizarAvisos(); dibujar(); }
    });
    document.addEventListener('click', (e) => {
        if (!panel.hidden && !panel.contains(e.target) && !boton.contains(e.target)) { panel.hidden = true; boton.setAttribute('aria-expanded', 'false'); }
    });
    actualizarAvisos();
    setInterval(actualizarAvisos, 60000);
};

// Se usa al entrar a una pantalla privada: comprueba la sesión con el servidor y el rol.
// Si algo no está bien, redirige y devuelve null.
const exigirSesion = async (rolesPermitidos) => {
    let usuario;
    try {
        ({ usuario } = await API.get('/auth/me'));      // sin sesión válida, api.js redirige al ingreso
    } catch (error) {
        if (error.estado !== 401) mostrarMensaje(error.message, 'error');
        return null;
    }
    guardarUsuario(usuario);
    if (!rolesPermitidos.includes(usuario.rol)) { location.href = PANELES[usuario.rol]; return null; }
    pintarCabecera(usuario);
    return usuario;
};

// Ventana para que cada persona cambie su propia contraseña.
const formularioCambioClave = () => abrirModal({
    titulo: 'Cambiar mi contraseña',
    cuerpo: `
        <div class="campo"><label for="cc-actual">Contraseña actual</label><input type="password" id="cc-actual" name="clave_actual" autocomplete="current-password" required></div>
        <div class="campo"><label for="cc-nueva">Contraseña nueva</label><input type="password" id="cc-nueva" name="clave_nueva" autocomplete="new-password" required><small>Mínimo 8 caracteres, con al menos una letra y un número.</small></div>
        <div class="campo"><label for="cc-repetir">Repetir la contraseña nueva</label><input type="password" id="cc-repetir" name="repetir" autocomplete="new-password" required></div>`,
    onGuardar: async (form) => {
        const e = form.elements;
        if (e.clave_nueva.value !== e.repetir.value) throw new Error('Las contraseñas nuevas no coinciden');
        await API.put('/auth/clave', { clave_actual: e.clave_actual.value, clave_nueva: e.clave_nueva.value });
        mostrarMensaje('Contraseña actualizada', 'ok');
    }
});

const iniciarInicio = async () => {
    pintarCabecera(null);
    const usuario = await API.sesion();
    if (usuario) {
        pintarCabecera(usuario);
        document.querySelector('#acciones-portada').innerHTML = `<a class="btn" href="${PANELES[usuario.rol]}">Ir a mi panel</a>`;
    }
};

const mostrarErrorForm = (id, texto) => {
    const caja = document.querySelector(id);
    caja.textContent = texto;
    caja.hidden = !texto;
};

const iniciarLogin = async () => {
    pintarCabecera(null);
    // Primero se conectan los botones (así el formulario nunca se envía "a la vieja" con la contraseña en la dirección)...
    document.querySelector('#ver-clave').addEventListener('change', (e) => { document.querySelector('#password').type = e.target.checked ? 'text' : 'password'; });
    document.querySelector('#form-login').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        const boton = evento.currentTarget.querySelector('[type="submit"]');
        boton.disabled = true;
        mostrarErrorForm('#error-login', '');
        try {
            const { usuario: u } = await API.post('/auth/login', {
                email: document.querySelector('#email').value, password: document.querySelector('#password').value
            });
            guardarUsuario(u);
            location.href = PANELES[u.rol];
        } catch (error) {
            mostrarErrorForm('#error-login', error.message);
            boton.disabled = false;
        }
    });
    // ...y después se mira si ya hay una sesión abierta.
    const sesion = await API.sesion();
    if (sesion) { location.href = PANELES[sesion.rol]; return; }
    if (new URLSearchParams(location.search).get('aviso') === 'sesion') mostrarMensaje('Tu sesión venció o no está iniciada. Ingresá de nuevo.');
};

const iniciarRegistro = () => {
    pintarCabecera(null);
    document.querySelector('#form-registro').addEventListener('submit', async (evento) => {
        evento.preventDefault();
        const f = evento.currentTarget;
        const boton = f.querySelector('[type="submit"]');
        mostrarErrorForm('#error-registro', '');
        // Esta comprobación es solo comodidad; el servidor vuelve a validar todo.
        if (f.elements.password.value !== f.elements.repetir.value) return mostrarErrorForm('#error-registro', 'Las contraseñas no coinciden');
        boton.disabled = true;
        try {
            const r = await API.post('/auth/registro', {
                nombre: f.elements.nombre.value, apellido: f.elements.apellido.value, email: f.elements.email.value, password: f.elements.password.value
            });
            if (r.pendiente) {
                // Modo "con aprobación": la cuenta existe pero todavía no puede ingresar.
                document.querySelector('main').innerHTML = `<section class="tarjeta formulario-centrado"><h1>Cuenta creada</h1>
                    <p style="margin:12px 0">${esc(r.mensaje)}.</p><a class="btn" href="login.html">Ir a ingresar</a></section>`;
                return;
            }
            guardarUsuario(r.usuario);
            location.href = PANELES[r.usuario.rol];
        } catch (error) {
            mostrarErrorForm('#error-registro', error.message);
            boton.disabled = false;
        }
    });
};

// eventos.js busca estas funciones en window.
Object.assign(window, { iniciarInicio, iniciarLogin, iniciarRegistro });
