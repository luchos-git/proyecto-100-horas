// Pruebas de la ampliación: cursos y áreas, burbujas y clases en conjunto, tipo de materia, asignaciones, preceptor, materias separadas por curso, imagen en preguntas,
// tareas con corrección del docente, notificaciones, planilla de notas tipo Excel, nota final y asistencia.
// Igual que flujo.test.js: solo corre en una base cuyo nombre contenga "test" o "prueba", con los datos de prueba cargados.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import ExcelJS from 'exceljs';

const nombreBD = process.env.MYSQL_ADDON_DB || process.env.DB_NAME || '';
if (!/test|prueba/i.test(nombreBD)) {
  console.error(`Por seguridad las pruebas solo corren en una base cuyo nombre contenga "test" o "prueba" (ahora: "${nombreBD}")`);
  process.exit(1);
}
process.env.SIN_COMPROBAR_BD = '1';
const { default: app } = await import('../index.js');
const { default: pool } = await import('../config/conexion.js');

let servidor;
let base;
const s = Date.now();
const CLAVE = 'Prueba1234';
const e = {};

const llamar = async (metodo, ruta, cuerpo, token) => {
  const r = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  const textoR = await r.text();
  let datos = null;
  try { datos = JSON.parse(textoR); } catch { datos = textoR; }
  return { estado: r.status, datos, cabeceras: r.headers };
};
const ingresar = async (email) => {
  const r = await llamar('POST', '/auth/login', { email, password: CLAVE });
  assert.equal(r.estado, 200, `login de ${email}: ${JSON.stringify(r.datos)}`);
  return r.datos.token;
};
const crearUsuario = async (datos) => {
  const r = await llamar('POST', '/usuarios', { password: CLAVE, ...datos }, e.tAdmin);
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  return r.datos;
};
const avisos = async (token) => (await llamar('GET', '/notificaciones', null, token)).datos;
const opciones = (n, correcta) => [...Array(n).keys()].map((i) => ({ texto: `Opción ${i + 1}`, es_correcta: i === correcta }));

before(async () => {
  servidor = app.listen(0);
  base = `http://localhost:${servidor.address().port}`;
});
after(async () => {
  servidor.close();
  await pool.end();
});

describe('Cursos, áreas y roles', () => {
  it('el administrador crea cursos, un preceptor, docentes y estudiantes de cada curso', async () => {
    e.tAdmin = await ingresar('admin@prueba.tecnica7.local');
    const pre = await crearUsuario({ nombre: 'Pedro', apellido: 'Preceptor', email: `pre.${s}@prueba.local`, rol: 'preceptor' });
    e.idPre = pre.id_usuario;
    const cA = await llamar('POST', '/cursos', { anio: 7, division: '1ª', especialidad: `Esp A ${s}`, turno: 'Vespertino', preceptores: [e.idPre] }, e.tAdmin);
    const cB = await llamar('POST', '/cursos', { anio: 6, division: '2ª', especialidad: `Esp B ${s}` }, e.tAdmin);
    assert.equal(cA.estado, 201); assert.equal(cB.estado, 201);
    assert.match(cA.datos.nombre, /^7° Esp A \d+ · Burbuja 1$/);   // "1ª" se guarda como burbuja 1
    assert.equal(cA.datos.division, '1');
    e.cA = cA.datos.id_curso; e.cB = cB.datos.id_curso;
    assert.equal((await llamar('POST', '/cursos', { anio: 7, division: '1ª', especialidad: `Esp A ${s}` }, e.tAdmin)).estado, 409);
    assert.equal((await llamar('POST', '/cursos', { anio: 9, division: 'X' }, e.tAdmin)).estado, 400);

    const d1 = await crearUsuario({ nombre: 'Ana', apellido: 'Matemática', email: `d1.${s}@prueba.local`, rol: 'docente' });
    const d2 = await crearUsuario({ nombre: 'Beto', apellido: 'Otro', email: `d2.${s}@prueba.local`, rol: 'docente' });
    e.idD1 = d1.id_usuario; e.idD2 = d2.id_usuario;
    const e1 = await crearUsuario({ nombre: 'Uno', apellido: 'Alumno', email: `e1.${s}@prueba.local`, rol: 'estudiante', id_curso: e.cA });
    const e2 = await crearUsuario({ nombre: 'Dos', apellido: 'Alumno', email: `e2.${s}@prueba.local`, rol: 'estudiante', id_curso: e.cA });
    const e3 = await crearUsuario({ nombre: 'Tres', apellido: 'Alumno', email: `e3.${s}@prueba.local`, rol: 'estudiante', id_curso: e.cB });
    assert.equal(e1.id_curso, e.cA);
    assert.match(e1.curso, /7° Esp A .*Burbuja 1/);
    Object.assign(e, { idE1: e1.id_usuario, idE2: e2.id_usuario, idE3: e3.id_usuario });
    // El curso solo se guarda para estudiantes.
    const d3 = await crearUsuario({ nombre: 'C', apellido: 'D', email: `d3.${s}@prueba.local`, rol: 'docente', id_curso: e.cA });
    assert.equal(d3.id_curso, null);
  });
  it('el administrador filtra estudiantes por curso, año y especialidad', async () => {
    const porCurso = await llamar('GET', `/usuarios?curso=${e.cA}`, null, e.tAdmin);
    assert.deepEqual(porCurso.datos.map((u) => u.id_usuario).sort(), [e.idE1, e.idE2].sort());
    const porEsp = await llamar('GET', `/usuarios?anio=6&especialidad=${encodeURIComponent(`Esp B ${s}`)}`, null, e.tAdmin);
    assert.deepEqual(porEsp.datos.map((u) => u.id_usuario), [e.idE3]);
    const cambio = await llamar('PUT', `/usuarios/${e.idE2}`, { id_curso: e.cB }, e.tAdmin);
    assert.equal(cambio.datos.id_curso, e.cB);
    await llamar('PUT', `/usuarios/${e.idE2}`, { id_curso: e.cA }, e.tAdmin);
  });
  it('materias con curso y área; el nombre se puede repetir en otro curso pero no en el mismo', async () => {
    const mA = await llamar('POST', '/materias', { nombre: `Matemática ${s}`, id_curso: e.cA, area: 'Matemática', docentes: [e.idD1] }, e.tAdmin);
    const mB = await llamar('POST', '/materias', { nombre: `Matemática ${s}`, id_curso: e.cB, area: 'Matemática', docentes: [e.idD1] }, e.tAdmin);
    assert.equal(mA.estado, 201); assert.equal(mB.estado, 201);
    e.mA = mA.datos.id_materia; e.mB = mB.datos.id_materia;
    assert.equal((await llamar('POST', '/materias', { nombre: `Matemática ${s}`, id_curso: e.cA }, e.tAdmin)).estado, 409);
    await llamar('POST', '/materias', { nombre: `General ${s}` }, e.tAdmin);
    assert.equal((await llamar('POST', '/materias', { nombre: `General ${s}` }, e.tAdmin)).estado, 409);
    const lista = await llamar('GET', `/materias?curso=${e.cA}`, null, e.tAdmin);
    assert.deepEqual(lista.datos.map((m) => m.id_materia), [e.mA]);
    assert.equal(lista.datos[0].especialidad, 'Matemática');   // se mandó como "area" (nombre anterior)
  });
  it('cada estudiante ve solo las materias de su curso (y las generales)', async () => {
    e.tE1 = await ingresar(`e1.${s}@prueba.local`);
    e.tE2 = await ingresar(`e2.${s}@prueba.local`);
    e.tE3 = await ingresar(`e3.${s}@prueba.local`);
    e.tD1 = await ingresar(`d1.${s}@prueba.local`);
    e.tD2 = await ingresar(`d2.${s}@prueba.local`);
    e.tPre = await ingresar(`pre.${s}@prueba.local`);
    const m1 = (await llamar('GET', '/materias', null, e.tE1)).datos.map((m) => m.id_materia);
    const m3 = (await llamar('GET', '/materias', null, e.tE3)).datos.map((m) => m.id_materia);
    assert.ok(m1.includes(e.mA) && !m1.includes(e.mB));
    assert.ok(m3.includes(e.mB) && !m3.includes(e.mA));
    const cursosPre = (await llamar('GET', '/cursos', null, e.tPre)).datos.map((c) => c.id_curso);
    assert.deepEqual(cursosPre, [e.cA]);
  });
  it('el registro público NO deja elegir el curso: lo asigna el administrador', async () => {
    assert.notEqual((await llamar('GET', '/auth/cursos')).estado, 200);
    const r = await llamar('POST', '/auth/registro', { nombre: 'Nuevo', apellido: 'Registro', email: `reg.${s}@prueba.local`, password: CLAVE, id_curso: e.cB });
    assert.ok([201, 202].includes(r.estado));
    const [[u]] = await pool.query('SELECT id_curso FROM usuarios WHERE email = ?', [`reg.${s}@prueba.local`]);
    assert.equal(u.id_curso, null);
  });
});

describe('Exámenes por curso e imágenes en las preguntas', () => {
  it('la imagen de una pregunta tiene que ser un enlace https', async () => {
    const q = await llamar('POST', '/cuestionarios', { id_materia: e.mA, titulo: 'Funciones', intentos_permitidos: 1 }, e.tD1);
    e.qA = q.datos.id_cuestionario;
    const ruta = `/cuestionarios/${e.qA}/preguntas`;
    assert.equal((await llamar('POST', ruta, { enunciado: 'Mirá el gráfico', imagen_url: 'javascript:alert(1)', opciones: opciones(2, 0) }, e.tD1)).estado, 400);
    const p = await llamar('POST', ruta, { enunciado: 'Mirá el gráfico', imagen_url: 'https://ejemplo.com/grafico.png', opciones: opciones(3, 1) }, e.tD1);
    assert.equal(p.estado, 201);
    assert.equal(p.datos.imagen_url, 'https://ejemplo.com/grafico.png');
  });
  it('al publicar avisa solo a los estudiantes del curso de la materia', async () => {
    assert.equal((await llamar('POST', `/cuestionarios/${e.qA}/publicar`, null, e.tD1)).estado, 200);
    assert.ok((await avisos(e.tE1)).notificaciones.some((n) => n.tipo === 'examen_nuevo'));
    assert.ok(!(await avisos(e.tE3)).notificaciones.some((n) => n.tipo === 'examen_nuevo'));
  });
  it('un estudiante de otro curso no ve ni puede rendir el examen', async () => {
    assert.ok((await llamar('GET', '/evaluaciones/disponibles', null, e.tE1)).datos.some((q) => q.id_cuestionario === e.qA));
    assert.ok(!(await llamar('GET', '/evaluaciones/disponibles', null, e.tE3)).datos.some((q) => q.id_cuestionario === e.qA));
    assert.equal((await llamar('POST', `/evaluaciones/${e.qA}/iniciar`, null, e.tE3)).estado, 404);
    const ini = await llamar('POST', `/evaluaciones/${e.qA}/iniciar`, null, e.tE1);
    assert.equal(ini.estado, 201);
    const det = await llamar('GET', `/intentos/${ini.datos.id_intento}`, null, e.tE1);
    assert.equal(det.datos.preguntas[0].imagen_url, 'https://ejemplo.com/grafico.png');
    const p = det.datos.preguntas[0];
    await llamar('PUT', `/intentos/${ini.datos.id_intento}/respuestas`, { id_pregunta: p.id_pregunta, id_opcion: p.opciones[1].id_opcion }, e.tE1);
    const ent = await llamar('POST', `/intentos/${ini.datos.id_intento}/entregar`, null, e.tE1);
    assert.equal(Number(ent.datos.calificacion?.nota ?? ent.datos.nota), 10);
  });
});

describe('Tareas con respuesta escrita y corrección del docente', () => {
  it('solo un docente de la materia crea tareas; la fecha límite no puede haber pasado', async () => {
    assert.equal((await llamar('POST', '/tareas', { id_materia: e.mA, titulo: 'Intrusa', consigna: 'xxx' }, e.tD2)).estado, 403);
    assert.equal((await llamar('POST', '/tareas', { id_materia: e.mA, titulo: 'Vieja', consigna: 'xxx', fecha_limite: '2020-01-01 10:00' }, e.tD1)).estado, 400);
    assert.equal((await llamar('POST', '/tareas', { id_materia: e.mA, titulo: 'Con mal enlace', consigna: 'xxx', enlace_url: 'ftp://x' }, e.tD1)).estado, 400);
    const t = await llamar('POST', '/tareas', { id_materia: e.mA, titulo: 'Ecuaciones', consigna: 'Resolvé 2x+3=11', fecha_limite: '2099-01-01 10:00', publicar: true }, e.tD1);
    assert.equal(t.estado, 201);
    assert.equal(t.datos.estado, 'publicada');
    e.tarea = t.datos.id_tarea;
    assert.ok((await avisos(e.tE1)).notificaciones.some((n) => n.tipo === 'tarea_nueva'));
    assert.ok(!(await avisos(e.tE3)).notificaciones.some((n) => n.tipo === 'tarea_nueva'));
  });
  it('el estudiante ve la tarea de su materia; uno de otro curso no', async () => {
    assert.ok((await llamar('GET', '/tareas', null, e.tE1)).datos.some((t) => t.id_tarea === e.tarea));
    assert.ok(!(await llamar('GET', '/tareas', null, e.tE3)).datos.some((t) => t.id_tarea === e.tarea));
    assert.equal((await llamar('GET', `/tareas/${e.tarea}`, null, e.tE3)).estado, 403);
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, { respuesta: 'x' }, e.tE3)).estado, 403);
  });
  it('entrega con texto y enlace, la puede cambiar antes de la corrección y el docente recibe el aviso', async () => {
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, {}, e.tE1)).estado, 400);
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, { enlace_url: 'javascript:alert(1)' }, e.tE1)).estado, 400);
    const r = await llamar('PUT', `/tareas/${e.tarea}/entrega`, { respuesta: 'x = 3', enlace_url: 'https://drive.google.com/file/d/abc/view' }, e.tE1);
    assert.equal(r.estado, 200);
    assert.equal(r.datos.estado, 'entregada');
    e.entrega = r.datos.id_entrega;
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, { respuesta: 'x = 4' }, e.tE1)).datos.respuesta, 'x = 4');
    assert.ok((await avisos(e.tD1)).notificaciones.some((n) => n.tipo === 'entrega' && /Uno Alumno/.test(n.mensaje)));
  });
  it('el docente ve quién entregó y quién no', async () => {
    const d = await llamar('GET', `/tareas/${e.tarea}`, null, e.tD1);
    const fila = (idU) => d.datos.estudiantes.find((x) => x.id_usuario === idU);
    assert.equal(fila(e.idE1).entrega.estado, 'entregada');
    assert.equal(fila(e.idE2).entrega, null);
    assert.equal(fila(e.idE3), undefined);
    const lista = await llamar('GET', `/tareas?materia=${e.mA}`, null, e.tD1);
    assert.equal(lista.datos.find((t) => t.id_tarea === e.tarea).sin_corregir, 1);
  });
  it('la devuelve para rehacer, el estudiante la vuelve a entregar y después se corrige con nota y comentarios', async () => {
    const ruta = `/tareas/entregas/${e.entrega}/correccion`;
    assert.equal((await llamar('PUT', ruta, { devolver: true }, e.tD1)).estado, 400);
    assert.equal((await llamar('PUT', ruta, { nota: 8 }, e.tD2)).estado, 403);
    assert.equal((await llamar('PUT', ruta, { devolver: true, comentario_mejorar: 'Falta el paso 2' }, e.tD1)).datos.estado, 'devuelta');
    assert.ok((await avisos(e.tE1)).notificaciones.some((n) => n.tipo === 'devuelta'));
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, { respuesta: 'x = 4, paso 2: ...' }, e.tE1)).datos.estado, 'entregada');
    assert.equal((await llamar('PUT', ruta, { nota: 11 }, e.tD1)).estado, 400);
    const c = await llamar('PUT', ruta, { nota: 8.5, comentario_bien: 'Buen despeje', comentario_mejorar: 'Verificá el resultado' }, e.tD1);
    assert.equal(c.datos.estado, 'corregida');
    assert.equal(Number(c.datos.nota), 8.5);
    const aviso = (await avisos(e.tE1)).notificaciones.find((n) => n.tipo === 'corregida');
    assert.match(aviso.mensaje, /8,5/);
    const mia = await llamar('GET', `/tareas/${e.tarea}`, null, e.tE1);
    assert.equal(mia.datos.entrega.comentario_bien, 'Buen despeje');
    assert.equal((await llamar('PUT', `/tareas/${e.tarea}/entrega`, { respuesta: 'cambio' }, e.tE1)).estado, 409);
    assert.equal((await llamar('DELETE', `/tareas/${e.tarea}`, null, e.tD1)).estado, 409);
  });
});

describe('Planilla de notas, nota final y descarga para Excel', () => {
  it('junta examen, tarea y columnas cargadas a mano, con promedio sugerido', async () => {
    const col = await llamar('POST', `/planillas/${e.mA}/columnas`, { titulo: 'TP en papel' }, e.tD1);
    assert.equal(col.estado, 201);
    e.col = col.datos.id_columna;
    assert.equal((await llamar('POST', `/planillas/${e.mA}/columnas`, { titulo: 'Intrusa' }, e.tD2)).estado, 403);
    const ruta = `/planillas/columnas/${e.col}/notas`;
    assert.equal((await llamar('PUT', ruta, { id_estudiante: e.idE1, nota: 11 }, e.tD1)).estado, 400);
    assert.equal((await llamar('PUT', ruta, { id_estudiante: e.idE3, nota: 7 }, e.tD1)).estado, 400);
    assert.equal((await llamar('PUT', ruta, { id_estudiante: e.idE1, nota: 6.5 }, e.tD1)).estado, 200);
    const p = await llamar('GET', `/planillas/${e.mA}`, null, e.tD1);
    assert.equal(p.estado, 200);
    assert.equal(p.datos.puede_editar, true);
    assert.deepEqual(p.datos.columnas.map((c) => c.tipo), ['examen', 'tarea', 'manual']);
    const fila = p.datos.estudiantes.find((x) => x.id_usuario === e.idE1);
    assert.equal(fila.notas[`c${e.qA}`], 10);
    assert.equal(fila.notas[`t${e.tarea}`], 8.5);
    assert.equal(fila.notas[`m${e.col}`], 6.5);
    assert.equal(fila.promedio, 8.33);
    assert.ok(!p.datos.estudiantes.some((x) => x.id_usuario === e.idE3));
    // Borrar una nota (vacía)
    await llamar('PUT', ruta, { id_estudiante: e.idE2, nota: 4 }, e.tD1);
    await llamar('PUT', ruta, { id_estudiante: e.idE2, nota: '' }, e.tD1);
    const p2 = await llamar('GET', `/planillas/${e.mA}`, null, e.tD1);
    assert.equal(p2.datos.estudiantes.find((x) => x.id_usuario === e.idE2).notas[`m${e.col}`], undefined);
  });
  it('la nota final la pone solo el docente; dirección y preceptoría la consultan', async () => {
    const ruta = `/planillas/${e.mA}/finales/${e.idE1}`;
    assert.equal((await llamar('PUT', ruta, { nota: 9 }, e.tAdmin)).estado, 403);
    assert.equal((await llamar('PUT', ruta, { nota: 9 }, e.tPre)).estado, 403);
    assert.equal((await llamar('PUT', ruta, { nota: 9, comentario: 'Muy buen año' }, e.tD1)).estado, 200);
    assert.ok((await avisos(e.tE1)).notificaciones.some((n) => n.tipo === 'nota_final' && /9/.test(n.mensaje)));
    const adm = await llamar('GET', `/planillas/${e.mA}`, null, e.tAdmin);
    assert.equal(adm.datos.puede_editar, false);
    assert.equal(adm.datos.estudiantes.find((x) => x.id_usuario === e.idE1).final.nota, 9);
    assert.equal((await llamar('GET', `/planillas/${e.mA}`, null, e.tPre)).estado, 200);
    assert.equal((await llamar('GET', `/planillas/${e.mB}`, null, e.tPre)).estado, 403);   // curso que no tiene a cargo
    assert.equal((await llamar('GET', `/planillas/${e.mA}`, null, e.tE1)).estado, 403);
    const bol = await llamar('GET', `/cursos/${e.cA}/boletin`, null, e.tPre);
    assert.equal(bol.datos.estudiantes.find((x) => x.id_usuario === e.idE1).finales[e.mA].nota, 9);
    assert.equal((await llamar('GET', `/cursos/${e.cA}/boletin`, null, e.tD1)).estado, 403);
  });
  it('el estudiante ve sus notas de cada materia, incluida la final', async () => {
    const r = await llamar('GET', '/mis-notas', null, e.tE1);
    const m = r.datos.find((x) => x.id_materia === e.mA);
    assert.equal(m.final.nota, 9);
    assert.equal(m.notas[`m${e.col}`], 6.5);
    assert.ok(!r.datos.some((x) => x.id_materia === e.mB));
  });
  it('las descargas CSV y Excel se abren bien y no ejecutan fórmulas escondidas en los nombres', async () => {
    const malo = await crearUsuario({ nombre: 'Malo', apellido: '=HYPERLINK("http://x")', email: `malo.${s}@prueba.local`, rol: 'estudiante', id_curso: e.cA });
    const r = await fetch(`${base}/api/planillas/${e.mA}/csv`, { headers: { Authorization: `Bearer ${e.tD1}` } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/csv/);
    const bytes = new Uint8Array(await r.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);   // BOM: Excel muestra bien las tildes
    const texto = new TextDecoder().decode(bytes);
    assert.match(texto, /'=HYPERLINK/);
    assert.match(texto, /;9;Muy buen año/);

    // La descarga en Excel (.xlsx): encabezado, filtros, filas y el nombre raro guardado como texto.
    const x = await fetch(`${base}/api/planillas/${e.mA}/xlsx`, { headers: { Authorization: `Bearer ${e.tD1}` } });
    assert.equal(x.status, 200);
    assert.match(x.headers.get('content-type'), /spreadsheetml/);
    assert.match(x.headers.get('content-disposition'), /\.xlsx"$/);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(Buffer.from(await x.arrayBuffer()));
    const hoja = libro.getWorksheet('Notas');
    assert.equal(hoja.getCell('A4').value, 'Apellido');
    assert.ok(hoja.autoFilter);
    const celdas = [];
    hoja.eachRow((fila) => fila.eachCell((c) => celdas.push(c)));
    const rara = celdas.find((c) => String(c.value).startsWith('=HYPERLINK'));
    assert.ok(rara && typeof rara.value === 'string' && !rara.formula);   // texto, no fórmula
    assert.ok(celdas.some((c) => c.value === 9));
    assert.equal((await fetch(`${base}/api/planillas/${e.mA}/xlsx`, { headers: { Authorization: `Bearer ${e.tE1}` } })).status, 403);
    await pool.query('UPDATE usuarios SET activo = 0 WHERE id_usuario = ?', [malo.id_usuario]);
  });
});

describe('Asistencia del preceptor y de cada docente', () => {
  it('el preceptor toma la asistencia diaria de su curso; guardar de nuevo no duplica', async () => {
    const hoy = (await llamar('GET', `/asistencia?curso=${e.cA}`, null, e.tPre)).datos;
    assert.equal(hoy.puede_editar, true);
    e.hoy = hoy.fecha;
    const registros = [{ id_estudiante: e.idE1, estado: 'presente' }, { id_estudiante: e.idE2, estado: 'ausente' }];
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros }, e.tPre)).estado, 200);
    registros[1].estado = 'tarde';
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros }, e.tPre)).estado, 200);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM planillas_asistencia WHERE id_curso = ? AND id_materia IS NULL AND fecha = ?', [e.cA, e.hoy]);
    assert.equal(n, 1);
    const ver = await llamar('GET', `/asistencia?curso=${e.cA}&fecha=${e.hoy}`, null, e.tPre);
    assert.equal(ver.datos.estudiantes.find((x) => x.id_usuario === e.idE2).estado, 'tarde');
  });
  it('controles: día futuro, estudiante de otro curso, curso ajeno, roles sin permiso', async () => {
    const ok = [{ id_estudiante: e.idE1, estado: 'presente' }];
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: '2099-01-01', registros: ok }, e.tPre)).estado, 400);
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros: [{ id_estudiante: e.idE3, estado: 'presente' }] }, e.tPre)).estado, 400);
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros: [{ id_estudiante: e.idE1, estado: 'feliz' }] }, e.tPre)).estado, 400);
    assert.equal((await llamar('GET', `/asistencia?curso=${e.cB}`, null, e.tPre)).estado, 403);
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros: ok }, e.tD1)).estado, 403);
    assert.equal((await llamar('PUT', '/asistencia', { id_curso: e.cA, fecha: e.hoy, registros: ok }, e.tAdmin)).estado, 403);
    assert.equal((await llamar('GET', `/asistencia?curso=${e.cA}`, null, e.tE1)).estado, 403);
    assert.equal((await llamar('GET', `/asistencia?curso=${e.cA}`, null, e.tAdmin)).datos.puede_editar, false);
  });
  it('el docente toma asistencia en su materia y ve el resumen; el estudiante ve la suya', async () => {
    const r = await llamar('PUT', '/asistencia', { id_materia: e.mA, fecha: e.hoy, registros: [{ id_estudiante: e.idE1, estado: 'ausente' }, { id_estudiante: e.idE2, estado: 'presente' }] }, e.tD1);
    assert.equal(r.estado, 200);
    assert.equal((await llamar('PUT', '/asistencia', { id_materia: e.mA, fecha: e.hoy, registros: [{ id_estudiante: e.idE1, estado: 'ausente' }] }, e.tD2)).estado, 403);
    const res = await llamar('GET', `/asistencia/resumen?materia=${e.mA}`, null, e.tD1);
    assert.equal(Number(res.datos.estudiantes.find((x) => x.id_usuario === e.idE1).totales.ausentes), 1);
    assert.deepEqual(res.datos.fechas, [e.hoy]);
    const diaria = await llamar('GET', `/asistencia/resumen?curso=${e.cA}`, null, e.tPre);
    assert.equal(Number(diaria.datos.estudiantes.find((x) => x.id_usuario === e.idE2).totales.tardes), 1);
    const mia = await llamar('GET', '/asistencia/mia', null, e.tE1);
    assert.equal(mia.datos.length, 2);
    assert.equal(Number(mia.datos.find((x) => x.id_materia === e.mA).ausentes), 1);
  });
});

describe('Burbujas, clases en conjunto, tipo de materia y asignaciones', () => {
  it('el administrador asigna estudiantes a un curso desde Asignaciones (y les llega un aviso)', async () => {
    const cA2 = await llamar('POST', '/cursos', { anio: 7, division: '2ª', especialidad: `Esp A ${s}` }, e.tAdmin);
    assert.equal(cA2.estado, 201);
    e.cA2 = cA2.datos.id_curso;
    const e4 = await crearUsuario({ nombre: 'Cuatro', apellido: 'Alumno', email: `e4.${s}@prueba.local`, rol: 'estudiante' });
    e.idE4 = e4.id_usuario;
    assert.equal(e4.id_curso, null);
    const pend = await llamar('GET', '/asignaciones', null, e.tAdmin);
    assert.ok(pend.datos.estudiantes_sin_curso >= 1);
    assert.equal((await llamar('GET', '/asignaciones', null, e.tD1)).estado, 403);
    assert.equal((await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e.idE4], id_curso: e.cA2 }, e.tPre)).estado, 403);

    const r = await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e.idE4], id_curso: e.cA2 }, e.tAdmin);
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.cambiados, 1);
    assert.equal((await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e.idE4], id_curso: e.cA2 }, e.tAdmin)).datos.sin_cambios, 1);
    // Solo estudiantes, y cursos que existan
    assert.equal((await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e.idD1], id_curso: e.cA2 }, e.tAdmin)).estado, 400);
    assert.equal((await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e.idE4], id_curso: 99999999 }, e.tAdmin)).estado, 400);
    assert.equal((await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [], id_curso: e.cA2 }, e.tAdmin)).estado, 400);
    e.tE4 = await ingresar(`e4.${s}@prueba.local`);
    const a = await avisos(e.tE4);
    assert.ok(a.notificaciones.some((n) => n.tipo === 'asignacion' && /Burbuja 2/.test(n.mensaje)));
  });

  it('materia en conjunto (dos burbujas) con tipo; el nombre no se repite en la misma burbuja', async () => {
    const m = await llamar('POST', '/materias', { nombre: `Prácticas ${s}`, cursos: [e.cA, e.cA2], tipo: 'practicas', especialidad: 'Programación' }, e.tAdmin);
    assert.equal(m.estado, 201, JSON.stringify(m.datos));
    e.mJ = m.datos.id_materia;
    assert.equal(m.datos.tipo, 'practicas');
    assert.equal(m.datos.en_conjunto, true);
    assert.match(m.datos.curso, /^7° Esp A \d+ · Burbujas 1 y 2 \(en conjunto\)$/);
    assert.deepEqual([...m.datos.ids_cursos].sort(), [e.cA, e.cA2].sort());
    assert.equal((await llamar('POST', '/materias', { nombre: 'Mal tipo', tipo: 'recreo' }, e.tAdmin)).estado, 400);
    assert.equal((await llamar('POST', '/materias', { nombre: `Prácticas ${s}`, cursos: [e.cA2] }, e.tAdmin)).estado, 409);
    assert.equal((await llamar('POST', '/materias', { nombre: 'Cursos raros', cursos: [99999999] }, e.tAdmin)).estado, 400);
    const otra = await llamar('POST', '/materias', { nombre: `Prácticas ${s}`, cursos: [e.cB], tipo: 'taller' }, e.tAdmin);
    assert.equal(otra.estado, 201);
    // Cambiar de tipo y volver a una sola burbuja también funciona
    const cambio = await llamar('PUT', `/materias/${otra.datos.id_materia}`, { tipo: 'curricular', cursos: [e.cB] }, e.tAdmin);
    assert.equal(cambio.datos.tipo, 'curricular');
    assert.equal(cambio.datos.en_conjunto, false);
    assert.equal((await llamar('PUT', `/materias/${otra.datos.id_materia}`, { cursos: [e.cA] }, e.tAdmin)).estado, 409);
    const taller = await llamar('GET', '/materias?tipo=practicas', null, e.tAdmin);
    assert.ok(taller.datos.every((x) => x.tipo === 'practicas') && taller.datos.some((x) => x.id_materia === e.mJ));
  });

  it('el administrador asigna materias al docente desde Asignaciones (y le llega un aviso)', async () => {
    const r = await llamar('PUT', `/asignaciones/docentes/${e.idD2}`, { materias: [e.mJ] }, e.tAdmin);
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.nuevas, 1);
    const lista = await llamar('GET', '/asignaciones/docentes', null, e.tAdmin);
    assert.deepEqual(lista.datos.find((d) => d.id_usuario === e.idD2).materias, [e.mJ]);
    assert.equal((await llamar('PUT', `/asignaciones/docentes/${e.idE1}`, { materias: [e.mJ] }, e.tAdmin)).estado, 404);
    assert.equal((await llamar('PUT', `/asignaciones/docentes/${e.idD2}`, { materias: [99999999] }, e.tAdmin)).estado, 400);
    assert.ok((await avisos(e.tD2)).notificaciones.some((n) => n.tipo === 'asignacion' && n.mensaje.includes(`Prácticas ${s}`)));
    const suyas = (await llamar('GET', '/materias', null, e.tD2)).datos;
    assert.deepEqual(suyas.map((x) => x.id_materia), [e.mJ]);
    assert.equal(suyas[0].tipo_nombre, 'Prácticas profesionalizantes');
  });

  it('los estudiantes de las dos burbujas ven la materia en conjunto; los de otro curso no', async () => {
    const ve = async (t) => (await llamar('GET', '/materias', null, t)).datos.map((x) => x.id_materia);
    assert.ok((await ve(e.tE1)).includes(e.mJ));
    assert.ok((await ve(e.tE4)).includes(e.mJ));
    assert.ok(!(await ve(e.tE3)).includes(e.mJ));
    assert.ok(!(await ve(e.tE4)).includes(e.mA));   // la Matemática de 7° 1ª no la ve la 2ª
    assert.equal((await llamar('GET', `/planillas/${e.mJ}`, null, e.tE3)).estado, 403);
    // Una tarea publicada en la materia en conjunto avisa a las dos burbujas
    const t = await llamar('POST', '/tareas', { id_materia: e.mJ, titulo: 'Informe de prácticas', consigna: 'Contá qué hiciste', publicar: true }, e.tD2);
    assert.equal(t.estado, 201, JSON.stringify(t.datos));
    assert.ok((await avisos(e.tE4)).notificaciones.some((n) => n.mensaje.includes('Informe de prácticas')));
    assert.ok((await avisos(e.tE1)).notificaciones.some((n) => n.mensaje.includes('Informe de prácticas')));
    assert.ok(!(await avisos(e.tE3)).notificaciones.some((n) => n.mensaje.includes('Informe de prácticas')));
  });

  it('la planilla de notas de una materia en conjunto junta las dos burbujas', async () => {
    const p = await llamar('GET', `/planillas/${e.mJ}`, null, e.tD2);
    assert.equal(p.estado, 200);
    const ids = p.datos.estudiantes.map((x) => x.id_usuario);
    assert.ok(ids.includes(e.idE1) && ids.includes(e.idE2) && ids.includes(e.idE4) && !ids.includes(e.idE3));
    assert.ok(p.datos.estudiantes.some((x) => /Burbuja 2/.test(x.curso)));
    assert.match(p.datos.materia.curso, /en conjunto/);
  });

  it('asistencia en conjunto: una sola lista, se guarda una planilla por burbuja', async () => {
    const g = await llamar('GET', `/asistencia?materia=${e.mJ}&fecha=${e.hoy}`, null, e.tD2);
    assert.equal(g.estado, 200, JSON.stringify(g.datos));
    assert.equal(g.datos.en_conjunto, true);
    assert.deepEqual(g.datos.estudiantes.map((x) => x.id_usuario).sort(), [e.idE1, e.idE2, e.idE4].sort());
    const registros = [
      { id_estudiante: e.idE1, estado: 'presente' }, { id_estudiante: e.idE2, estado: 'ausente' }, { id_estudiante: e.idE4, estado: 'tarde' }
    ];
    const r = await llamar('PUT', '/asistencia', { id_materia: e.mJ, fecha: e.hoy, registros }, e.tD2);
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.planillas.length, 2);
    assert.equal((await llamar('PUT', '/asistencia', { id_materia: e.mJ, fecha: e.hoy, registros }, e.tD2)).estado, 200);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM planillas_asistencia WHERE id_materia = ? AND fecha = ?', [e.mJ, e.hoy]);
    assert.equal(n, 2);
    const otro = [...registros, { id_estudiante: e.idE3, estado: 'presente' }];
    assert.equal((await llamar('PUT', '/asistencia', { id_materia: e.mJ, fecha: e.hoy, registros: otro }, e.tD2)).estado, 400);
    const rep = [...registros, { id_estudiante: e.idE1, estado: 'ausente' }];
    assert.equal((await llamar('PUT', '/asistencia', { id_materia: e.mJ, fecha: e.hoy, registros: rep }, e.tD2)).estado, 400);
    const leida = await llamar('GET', `/asistencia?materia=${e.mJ}&fecha=${e.hoy}`, null, e.tD2);
    assert.equal(leida.datos.estudiantes.find((x) => x.id_usuario === e.idE4).estado, 'tarde');
    const res = await llamar('GET', `/asistencia/resumen?materia=${e.mJ}`, null, e.tD2);
    assert.equal(res.datos.estudiantes.find((x) => x.id_usuario === e.idE4).totales.tardes, 1);
    assert.equal(res.datos.estudiantes.find((x) => x.id_usuario === e.idE4).totales.porcentaje_asistencia, 100);
    const mia = await llamar('GET', '/asistencia/mia', null, e.tE4);
    assert.equal(mia.datos.find((x) => x.id_materia === e.mJ).tardes, 1);
  });

  it('el administrador asigna cursos al preceptor desde Asignaciones', async () => {
    const r = await llamar('PUT', `/asignaciones/preceptores/${e.idPre}`, { cursos: [e.cA, e.cA2] }, e.tAdmin);
    assert.equal(r.estado, 200);
    const suyos = (await llamar('GET', '/cursos', null, e.tPre)).datos.map((c) => c.id_curso).sort();
    assert.deepEqual(suyos, [e.cA, e.cA2].sort());
    assert.ok((await llamar('GET', `/planillas/${e.mJ}`, null, e.tPre)).estado === 200);
    assert.equal((await llamar('PUT', `/asignaciones/preceptores/${e.idD1}`, { cursos: [e.cA] }, e.tAdmin)).estado, 404);
    const prec = await llamar('GET', '/asignaciones/preceptores', null, e.tAdmin);
    assert.deepEqual(prec.datos.find((x) => x.id_usuario === e.idPre).cursos.sort(), [e.cA, e.cA2].sort());
  });
});

describe('Notificaciones y eliminación de cuentas con historial', () => {
  it('se marcan como leídas, de a una o todas, y nadie toca las de otro', async () => {
    const a = await avisos(e.tE1);
    assert.ok(a.sin_leer >= 4);
    const una = a.notificaciones[0].id_notificacion;
    await llamar('PUT', `/notificaciones/${una}/leida`, null, e.tE2);   // de otro: no hace nada
    assert.equal((await avisos(e.tE1)).sin_leer, a.sin_leer);
    await llamar('PUT', `/notificaciones/${una}/leida`, null, e.tE1);
    assert.equal((await avisos(e.tE1)).sin_leer, a.sin_leer - 1);
    await llamar('PUT', '/notificaciones/leer-todas', null, e.tE1);
    assert.equal((await avisos(e.tE1)).sin_leer, 0);
  });
  it('una cuenta con tareas, notas o asistencia no se elimina definitivamente', async () => {
    assert.equal((await llamar('DELETE', `/usuarios/${e.idE2}?definitivo=1`, null, e.tAdmin)).estado, 409);
    assert.equal((await llamar('DELETE', `/cursos/${e.cA}`, null, e.tAdmin)).estado, 409);
  });
});

describe('Divisiones con letra (1° a 3°), burbujas (4° a 7°) y materias de todo el año', () => {
  it('de 1° a 3° la división es una letra; de 4° a 7°, el número de burbuja', async () => {
    const letra = await llamar('POST', '/cursos', { anio: 2, division: 'z', especialidad: 'No va' }, e.tAdmin);
    assert.equal(letra.estado, 201, JSON.stringify(letra.datos));
    assert.equal(letra.datos.division, 'Z');
    assert.equal(letra.datos.especialidad, '');           // en el ciclo básico no hay especialidad
    assert.equal(letra.datos.nombre, '2° Z');
    e.c2Z = letra.datos.id_curso;
    assert.equal((await llamar('POST', '/cursos', { anio: 2, division: '1' }, e.tAdmin)).estado, 400);
    assert.equal((await llamar('POST', '/cursos', { anio: 5, division: 'B', especialidad: `Esp A ${s}` }, e.tAdmin)).estado, 400);
    const burbuja = await llamar('POST', '/cursos', { anio: 5, division: 'Burbuja 2', especialidad: `Esp A ${s}` }, e.tAdmin);
    assert.equal(burbuja.estado, 201);
    assert.equal(burbuja.datos.division, '2');
    // Cambiar solo el turno no obliga a reescribir la división
    assert.equal((await llamar('PUT', `/cursos/${burbuja.datos.id_curso}`, { turno: 'Tarde' }, e.tAdmin)).estado, 200);
    assert.equal((await llamar('PUT', `/cursos/${burbuja.datos.id_curso}`, { anio: 1 }, e.tAdmin)).estado, 400);
    assert.equal((await llamar('DELETE', `/cursos/${burbuja.datos.id_curso}`, null, e.tAdmin)).estado, 200);
  });

  it('una materia de todo el año llega a todas sus burbujas, también a las que se crean después', async () => {
    const m = await llamar('POST', '/materias', { nombre: `Inglés ${s}`, anios: [7], especialidad: `Esp A ${s}` }, e.tAdmin);
    assert.equal(m.estado, 201, JSON.stringify(m.datos));
    e.mAnio = m.datos.id_materia;
    assert.deepEqual(m.datos.anios, [7]);
    assert.equal(m.datos.curso, `Todo 7° año Esp A ${s}`);
    assert.deepEqual([...m.datos.ids_cursos].sort(), [e.cA, e.cA2].sort());
    const ve = async (t) => (await llamar('GET', '/materias', null, t)).datos.map((x) => x.id_materia);
    assert.ok((await ve(e.tE1)).includes(e.mAnio));
    assert.ok((await ve(e.tE4)).includes(e.mAnio));
    assert.ok(!(await ve(e.tE3)).includes(e.mAnio));      // 6° no
    // Nueva burbuja de 7°: entra sola y su estudiante ve la materia
    const c3 = await llamar('POST', '/cursos', { anio: 7, division: '3', especialidad: `Esp A ${s}` }, e.tAdmin);
    assert.equal(c3.estado, 201);
    const e5 = await crearUsuario({ nombre: 'Cinco', apellido: 'Alumno', email: `e5.${s}@prueba.local`, rol: 'estudiante', id_curso: c3.datos.id_curso });
    const tE5 = await ingresar(`e5.${s}@prueba.local`);
    assert.ok((await ve(tE5)).includes(e.mAnio));
    const p = await llamar('GET', `/planillas/${e.mAnio}`, null, e.tAdmin);
    assert.ok(p.datos.estudiantes.some((x) => x.id_usuario === e5.id_usuario));
    // Una burbuja de otra especialidad no entra
    const otra = await llamar('POST', '/cursos', { anio: 7, division: '1', especialidad: `Esp B ${s}` }, e.tAdmin);
    assert.ok(!(await llamar('GET', '/materias', null, e.tAdmin)).datos.find((x) => x.id_materia === e.mAnio).ids_cursos.includes(otra.datos.id_curso));
    // La burbuja nueva se puede borrar aunque esté en la materia de todo el año (sale de ella)
    await llamar('PUT', '/asignaciones/estudiantes', { estudiantes: [e5.id_usuario], id_curso: null }, e.tAdmin);
    assert.equal((await llamar('DELETE', `/cursos/${c3.datos.id_curso}`, null, e.tAdmin)).estado, 200);
    assert.equal((await llamar('DELETE', `/cursos/${otra.datos.id_curso}`, null, e.tAdmin)).estado, 200);
    // No se repite el nombre en el mismo año
    assert.equal((await llamar('POST', '/materias', { nombre: `Inglés ${s}`, cursos: [e.cA] }, e.tAdmin)).estado, 409);
  });

  it('una materia de un año sin cursos todavía no es general: no la ve nadie hasta que se crea el curso', async () => {
    const m = await llamar('POST', '/materias', { nombre: `Tecnología ${s}`, anios: [3], especialidad: '' }, e.tAdmin);
    assert.equal(m.estado, 201);
    assert.equal(m.datos.general, false);
    const ve = async (t) => (await llamar('GET', '/materias', null, t)).datos.map((x) => x.id_materia);
    assert.ok(!(await ve(e.tE1)).includes(m.datos.id_materia));
    // Pasarla a cursos concretos borra el año
    const cambio = await llamar('PUT', `/materias/${m.datos.id_materia}`, { cursos: [e.c2Z] }, e.tAdmin);
    assert.deepEqual(cambio.datos.anios, []);
    assert.deepEqual(cambio.datos.ids_cursos, [e.c2Z]);
    assert.equal(cambio.datos.curso, '2° Z');
    assert.equal((await llamar('POST', '/materias', { nombre: 'Años raros', anios: [9] }, e.tAdmin)).estado, 400);
  });
});

describe('Resultados generales por año y por curso', () => {
  it('el administrador ve los resultados de toda la escuela, de un año o de un curso, con un resumen por curso', async () => {
    const todo = await llamar('GET', '/resultados', null, e.tAdmin);
    assert.equal(todo.estado, 200);
    assert.equal(todo.datos.seleccion, null);
    const suma = (lista, campo) => lista.reduce((n, c) => n + Number(c[campo]), 0);
    assert.ok(suma(todo.datos.por_curso, 'entregas') <= Number(todo.datos.totales.entregas));

    const anio = await llamar('GET', '/resultados?anio=7', null, e.tAdmin);
    assert.equal(anio.estado, 200, JSON.stringify(anio.datos));
    assert.equal(anio.datos.seleccion.nombre, '7° año');
    assert.ok(anio.datos.por_curso.length >= 2 && anio.datos.por_curso.every((c) => c.anio === 7));
    assert.equal(Number(anio.datos.totales.estudiantes), suma(anio.datos.por_curso, 'estudiantes'));
    assert.equal(Number(anio.datos.totales.entregas), suma(anio.datos.por_curso, 'entregas'));

    const curso = await llamar('GET', `/resultados?curso=${e.cA}`, null, e.tAdmin);
    assert.equal(curso.datos.por_curso.length, 1);
    assert.equal(curso.datos.por_curso[0].id_curso, e.cA);
    assert.equal(Number(curso.datos.totales.entregas), Number(curso.datos.por_curso[0].entregas));
    // Las estadísticas de cada cuestionario cuentan solo a los estudiantes de ese curso
    for (const c of curso.datos.cuestionarios) {
      const general = todo.datos.cuestionarios.find((x) => x.id_cuestionario === c.id_cuestionario);
      assert.ok(Number(c.entregas) <= Number(general.entregas));
      assert.ok(typeof c.cursos_materia === 'string');
    }
    // Un curso de 6° no ve los cuestionarios de las materias que son solo de 7°
    const seis = await llamar('GET', `/resultados?curso=${e.cB}`, null, e.tAdmin);
    const materiasDe7 = (await llamar('GET', `/materias?curso=${e.cA}`, null, e.tAdmin)).datos.filter((m) => !m.general && !m.ids_cursos.includes(e.cB)).map((m) => m.id_materia);
    assert.ok(seis.datos.cuestionarios.every((c) => !materiasDe7.includes(c.id_materia)));

    assert.equal((await llamar('GET', '/resultados?anio=9', null, e.tAdmin)).estado, 400);
    assert.equal((await llamar('GET', '/resultados?curso=99999999', null, e.tAdmin)).estado, 404);
    const aud = await llamar('GET', '/auditoria?anio=7', null, e.tAdmin);
    assert.equal(aud.estado, 200);
    assert.ok(aud.datos.every((a) => /^7°/.test(a.curso)));
    assert.equal((await llamar('GET', '/auditoria', null, e.tD1)).estado, 403);
  });

  it('el detalle de un cuestionario dice el curso de cada estudiante', async () => {
    const todo = await llamar('GET', '/resultados', null, e.tAdmin);
    const conEntregas = todo.datos.cuestionarios.find((c) => Number(c.entregas) > 0);
    assert.ok(conEntregas, 'hace falta al menos un cuestionario con entregas');
    const det = await llamar('GET', `/resultados/${conEntregas.id_cuestionario}`, null, e.tAdmin);
    assert.equal(det.estado, 200);
    assert.ok(det.datos.calificaciones.length > 0 && det.datos.calificaciones.every((k) => typeof k.curso === 'string' && k.curso.length > 0));
  });
});
