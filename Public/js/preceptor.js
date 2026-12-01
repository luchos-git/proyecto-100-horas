// preceptor.js: panel de preceptoría. Elegís el curso con un botón y ves la asistencia del día,
// el resumen de asistencia y las notas finales de todas las materias (solo consulta).

let cursoPreceptor = null;
let cursosPreceptor = [];

async function iniciarPreceptor() {
    const usuario = await exigirSesion(['preceptor']);
    if (!usuario) return;
    cursosPreceptor = await API.get('/cursos');
    const botones = document.querySelector('#botones-curso');
    if (!cursosPreceptor.length) {
        botones.innerHTML = '<p class="vacio">Todavía no tenés cursos a cargo.</p>';
        return;
    }
    const guardado = Number(sessionStorage.getItem('cursoPreceptor'));
    cursoPreceptor = cursosPreceptor.find((c) => c.id_curso === guardado) || cursosPreceptor[0];
    const dibujarBotones = () => {
        botones.innerHTML = cursosPreceptor.map((c) => `<button type="button" class="boton-materia ${c.id_curso === cursoPreceptor.id_curso ? 'activa' : ''}" data-curso="${c.id_curso}" aria-pressed="${c.id_curso === cursoPreceptor.id_curso}">
            ${esc(c.nombre)}<small>${c.estudiantes} ${c.estudiantes === 1 ? "estudiante" : "estudiantes"}${c.turno ? ' · ' + esc(c.turno) : ''}</small></button>`).join('');
    };
    dibujarBotones();
    let pestana = 'asistencia';
    const cargar = () => {
        if (pestana === 'asistencia') mostrarAsistencia(document.querySelector('#p-asistencia'), { curso: cursoPreceptor.id_curso });
        if (pestana === 'resumen') mostrarResumenAsistencia(document.querySelector('#p-resumen'), { curso: cursoPreceptor.id_curso });
        if (pestana === 'notas') cargarNotasCurso();
    };
    botones.addEventListener('click', (e) => {
        const b = e.target.closest('[data-curso]');
        if (!b) return;
        cursoPreceptor = cursosPreceptor.find((c) => c.id_curso === Number(b.dataset.curso));
        try { sessionStorage.setItem('cursoPreceptor', cursoPreceptor.id_curso); } catch { /* sin almacenamiento: no pasa nada */ }
        dibujarBotones();
        cargar();
    });
    activarTabs({ porDefecto: 'asistencia', alCambiar: (nombre) => { pestana = nombre; cargar(); } });
}

const cargarNotasCurso = () => intentar(async () => {
    await mostrarBoletin(document.querySelector('#p-boletin'), cursoPreceptor.id_curso);
    const materias = await API.get(`/materias?curso=${cursoPreceptor.id_curso}`);
    activarSelectorPlanilla(document.querySelector('#p-materia'), document.querySelector('#p-planilla'), materias);
});

Object.assign(window, { iniciarPreceptor });
