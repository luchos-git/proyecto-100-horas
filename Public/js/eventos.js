// eventos.js: al cargar cada página, ejecuta la función que le corresponde (según data-pagina del <body>).
// Cada pantalla define su función iniciarXxx en su propio archivo.
const INICIADORES = {
    inicio: 'iniciarInicio', login: 'iniciarLogin', registro: 'iniciarRegistro',
    estudiante: 'iniciarEstudiante', docente: 'iniciarDocente', administrador: 'iniciarAdministrador',
    cuestionario: 'iniciarCuestionario', resultados: 'iniciarResultados', tarea: 'iniciarTarea', preceptor: 'iniciarPreceptor'
};

document.addEventListener('DOMContentLoaded', async () => {
    const iniciar = window[INICIADORES[document.body.dataset.pagina]];
    if (typeof iniciar !== 'function') return;
    try {
        await iniciar();
    } catch (error) {
        console.error(error);
        mostrarMensaje(mensajeDeError(error), 'error');
    }
});
