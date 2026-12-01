// api.js: todas las llamadas al servidor pasan por acá.
// Se usan rutas relativas (/api/...): el mismo servidor Express entrega la página y la API,
// así funciona igual en tu computadora y en Render sin cambiar nada.
//
// La sesión vive en una cookie HttpOnly que pone el servidor: el JavaScript de la página NO puede leerla
// (por eso no hay ningún token guardado acá). Solo se guardan en el navegador datos para mostrar (nombre y rol).

const CLAVE_USUARIO = 'aula_usuario';

const guardarUsuario = (usuario) => { try { localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario)); } catch { /* nada */ } };
const obtenerUsuario = () => { try { return JSON.parse(localStorage.getItem(CLAVE_USUARIO)); } catch { return null; } };
const borrarSesion = () => { try { localStorage.removeItem(CLAVE_USUARIO); } catch { /* nada */ } };

// sinRedirigir: para preguntar "¿hay sesión?" sin que un 401 mande a la pantalla de ingreso.
const api = async (ruta, { metodo = 'GET', cuerpo, sinRedirigir = false } = {}) => {
    let respuesta;
    try {
        respuesta = await fetch(`/api${ruta}`, {
            method: metodo,
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
    } catch {
        throw new Error('No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.');
    }
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
        // Sesión vencida, cuenta desactivada o contraseña cambiada: volvemos al ingreso.
        if (respuesta.status === 401 && !sinRedirigir && ruta !== '/auth/login') {
            borrarSesion();
            location.href = 'login.html?aviso=sesion';
        }
        const error = new Error(datos?.error || `El servidor respondió con el código ${respuesta.status}`);
        error.estado = respuesta.status;
        error.detalle = datos?.detalle;
        throw error;
    }
    return datos;
};

const API = {
    get: (ruta) => api(ruta),
    post: (ruta, cuerpo = {}) => api(ruta, { metodo: 'POST', cuerpo }),
    put: (ruta, cuerpo = {}) => api(ruta, { metodo: 'PUT', cuerpo }),
    del: (ruta) => api(ruta, { metodo: 'DELETE' }),
    // Devuelve el usuario de la sesión, o null si no hay sesión (sin redirigir).
    sesion: async () => { try { return (await api('/auth/me', { sinRedirigir: true })).usuario; } catch { return null; } }
};
