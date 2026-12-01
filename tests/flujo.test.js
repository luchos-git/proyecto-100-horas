// Pruebas de integración: levantan la API real y la prueban contra MySQL/MariaDB.
// Usan una base de PRUEBA (el nombre tiene que contener "test" o "prueba") porque crean y modifican datos.
//   1) Instalá la base:  MYSQL_ADDON_DB=escuela_test npm run db:datos-prueba
//   2) Corré:            MYSQL_ADDON_DB=escuela_test npm test
import { describe, it, before, after } from 'node:test';
import express from 'express';
import assert from 'node:assert/strict';
import 'dotenv/config';

const nombreBD = process.env.MYSQL_ADDON_DB || process.env.DB_NAME || '';
if (!/test|prueba/i.test(nombreBD)) {
  console.error(`Por seguridad las pruebas solo corren en una base cuyo nombre contenga "test" o "prueba" (ahora: "${nombreBD}")`);
  process.exit(1);
}
process.env.SIN_COMPROBAR_BD = '1';
const { default: app } = await import('../index.js');
const { default: pool } = await import('../config/conexion.js');
const { limitar } = await import('../middleware/limitar.js');

let servidor;
let base;
const sufijo = Date.now();
const CLAVE = 'Prueba1234';

const llamar = async (metodo, ruta, cuerpo, token, cabecerasExtra = {}) => {
  const r = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabecerasExtra },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  return { estado: r.status, datos: await r.json().catch(() => null), cabeceras: r.headers, cookies: r.headers.getSetCookie() };
};
const ingresar = async (email, password = CLAVE) => {
  const r = await llamar('POST', '/auth/login', { email, password });
  assert.equal(r.estado, 200, `login de ${email}: ${JSON.stringify(r.datos)}`);
  return r.datos.token;
};
const opciones = (correcta) => ['A', 'B', 'C', 'D'].map((t, i) => ({ texto: `Opción ${t}`, es_correcta: i === correcta }));

const e = {};   // estado compartido entre pruebas

before(async () => {
  servidor = app.listen(0);
  base = `http://localhost:${servidor.address().port}`;
});
after(async () => {
  servidor.close();
  await pool.end();
});

describe('Registro, login y roles', () => {
  it('registra un estudiante y no deja repetir el correo', async () => {
    e.emailEst1 = `est1.${sufijo}@prueba.local`;
    const r = await llamar('POST', '/auth/registro', { nombre: 'Ana', apellido: 'Pérez', email: e.emailEst1, password: CLAVE });
    assert.equal(r.estado, 201);
    assert.equal(r.datos.usuario.rol, 'estudiante');
    assert.ok(!('password_hash' in r.datos.usuario));
    e.idEst1 = r.datos.usuario.id_usuario;
    const dup = await llamar('POST', '/auth/registro', { nombre: 'Ana', apellido: 'Pérez', email: e.emailEst1, password: CLAVE });
    assert.equal(dup.estado, 409);
  });
  it('rechaza contraseñas débiles y correos inválidos', async () => {
    assert.equal((await llamar('POST', '/auth/registro', { nombre: 'X', apellido: 'Y', email: 'malcorreo', password: CLAVE })).estado, 400);
    assert.equal((await llamar('POST', '/auth/registro', { nombre: 'X', apellido: 'Y', email: `x.${sufijo}@p.local`, password: '1234' })).estado, 400);
  });
  it('no permite crear un administrador desde el registro público (el rol se ignora)', async () => {
    const r = await llamar('POST', '/auth/registro', { nombre: 'Hacker', apellido: 'X', email: `h.${sufijo}@p.local`, password: CLAVE, rol: 'administrador' });
    assert.equal(r.datos.usuario.rol, 'estudiante');
  });
  it('login correcto, incorrecto y /me', async () => {
    e.tEst1 = await ingresar(e.emailEst1);
    assert.equal((await llamar('POST', '/auth/login', { email: e.emailEst1, password: 'otraClave1' })).estado, 401);
    const me = await llamar('GET', '/auth/me', null, e.tEst1);
    assert.equal(me.datos.usuario.email, e.emailEst1);
  });
  it('sin token o con token falso no se entra', async () => {
    assert.equal((await llamar('GET', '/materias')).estado, 401);
    assert.equal((await llamar('GET', '/materias', null, 'token.falso.123')).estado, 401);
  });
  it('un estudiante no accede a las rutas de administrador ni de docente', async () => {
    assert.equal((await llamar('GET', '/usuarios', null, e.tEst1)).estado, 403);
    assert.equal((await llamar('GET', '/cuestionarios', null, e.tEst1)).estado, 403);
    assert.equal((await llamar('GET', '/resultados', null, e.tEst1)).estado, 403);
    assert.equal((await llamar('POST', '/materias', { nombre: 'Hack' }, e.tEst1)).estado, 403);
  });
});

describe('Administrador: usuarios y materias', () => {
  it('crea docentes, lista usuarios sin hash y crea una materia con docentes', async () => {
    e.tAdmin = await ingresar('admin@prueba.tecnica7.local');
    e.emailDoc1 = `doc1.${sufijo}@prueba.local`;
    e.emailDoc2 = `doc2.${sufijo}@prueba.local`;
    const d1 = await llamar('POST', '/usuarios', { nombre: 'Marta', apellido: 'Docente Uno', email: e.emailDoc1, password: CLAVE, rol: 'docente' }, e.tAdmin);
    const d2 = await llamar('POST', '/usuarios', { nombre: 'Raúl', apellido: 'Docente Dos', email: e.emailDoc2, password: CLAVE, rol: 'docente' }, e.tAdmin);
    assert.equal(d1.estado, 201); assert.equal(d2.estado, 201);
    e.idDoc1 = d1.datos.id_usuario; e.idDoc2 = d2.datos.id_usuario;
    const lista = await llamar('GET', '/usuarios?rol=docente', null, e.tAdmin);
    assert.ok(lista.datos.length >= 2);
    assert.ok(lista.datos.every((u) => !('password_hash' in u)));
    const adm = await llamar('POST', '/usuarios', { nombre: 'A', apellido: 'B', email: `a.${sufijo}@p.local`, password: CLAVE, rol: 'administrador' }, e.tAdmin);
    assert.equal(adm.estado, 400);

    const m = await llamar('POST', '/materias', { nombre: `Materia ${sufijo}`, descripcion: 'Prueba', docentes: [e.idDoc1] }, e.tAdmin);
    assert.equal(m.estado, 201);
    e.idMateria = m.datos.id_materia;
    assert.equal((await llamar('POST', '/materias', { nombre: `Materia ${sufijo}` }, e.tAdmin)).estado, 409);
    const lm = await llamar('GET', '/materias', null, e.tAdmin);
    assert.deepEqual(lm.datos.find((x) => x.id_materia === e.idMateria).docentes.map((d) => d.id_usuario), [e.idDoc1]);
  });
  it('el docente ve solo sus materias', async () => {
    e.tDoc1 = await ingresar(e.emailDoc1);
    e.tDoc2 = await ingresar(e.emailDoc2);
    const r1 = await llamar('GET', '/materias', null, e.tDoc1);
    assert.deepEqual(r1.datos.map((m) => m.id_materia), [e.idMateria]);
    assert.equal((await llamar('GET', '/materias', null, e.tDoc2)).datos.length, 0);
  });
});

describe('Docente: cuestionarios, preguntas y publicación', () => {
  it('crea un cuestionario solo en una materia que dicta', async () => {
    const datos = { id_materia: e.idMateria, titulo: 'Examen de prueba', descripcion: 'Tres preguntas', duracion_minutos: 30, intentos_permitidos: 1 };
    assert.equal((await llamar('POST', '/cuestionarios', datos, e.tDoc2)).estado, 403);
    assert.equal((await llamar('POST', '/cuestionarios', datos, e.tAdmin)).estado, 403);
    assert.equal((await llamar('POST', '/cuestionarios', { ...datos, titulo: 'x' }, e.tDoc1)).estado, 400);
    assert.equal((await llamar('POST', '/cuestionarios', { ...datos, fecha_apertura: '2030-01-02 10:00', fecha_cierre: '2030-01-01 10:00' }, e.tDoc1)).estado, 400);
    const r = await llamar('POST', '/cuestionarios', datos, e.tDoc1);
    assert.equal(r.estado, 201);
    assert.equal(r.datos.estado, 'borrador');
    e.idCuest = r.datos.id_cuestionario;
  });
  it('no deja publicar un cuestionario vacío', async () => {
    const r = await llamar('POST', `/cuestionarios/${e.idCuest}/publicar`, null, e.tDoc1);
    assert.equal(r.estado, 422);
    assert.ok(r.datos.detalle.some((d) => /no tiene preguntas/.test(d)));
  });
  it('rechaza al guardar una fecha de cierre que ya pasó', async () => {
    const datos = { id_materia: e.idMateria, titulo: 'Cierre pasado', intentos_permitidos: 1, fecha_cierre: '2020-03-12 18:30' };
    const r = await llamar('POST', '/cuestionarios', datos, e.tDoc1);
    assert.equal(r.estado, 400);
    assert.match(r.datos.error, /ya pasó/);
    assert.equal((await llamar('PUT', `/cuestionarios/${e.idCuest}`, { ...datos, titulo: 'Examen de prueba' }, e.tDoc1)).estado, 400);
  });
  it('valida las opciones: de 2 a 6 y una sola correcta', async () => {
    const ruta = `/cuestionarios/${e.idCuest}/preguntas`;
    const unaSola = [{ texto: 'Única', es_correcta: true }];
    assert.equal((await llamar('POST', ruta, { enunciado: 'Pregunta con 1', opciones: unaSola }, e.tDoc1)).estado, 400);
    const siete = [...'ABCDEFG'].map((t, i) => ({ texto: t, es_correcta: i === 0 }));
    assert.equal((await llamar('POST', ruta, { enunciado: 'Pregunta con 7', opciones: siete }, e.tDoc1)).estado, 400);
    const dosCorrectas = opciones(0); dosCorrectas[1].es_correcta = true;
    assert.equal((await llamar('POST', ruta, { enunciado: 'Pregunta con 2 correctas', opciones: dosCorrectas }, e.tDoc1)).estado, 400);
    const ningunaCorrecta = opciones(0).map((o) => ({ ...o, es_correcta: false }));
    assert.equal((await llamar('POST', ruta, { enunciado: 'Pregunta sin correcta', opciones: ningunaCorrecta }, e.tDoc1)).estado, 400);
    assert.equal((await llamar('POST', ruta, { enunciado: 'Puntaje cero', puntaje: 0, opciones: opciones(0) }, e.tDoc1)).estado, 400);
  });
  it('acepta preguntas de 2 y de 6 opciones, y al editar agrega y quita opciones', async () => {
    const ruta = `/cuestionarios/${e.idCuest}/preguntas`;
    const vf = await llamar('POST', ruta, { enunciado: 'Verdadero o falso', opciones: [{ texto: 'Verdadero', es_correcta: true }, { texto: 'Falso', es_correcta: false }] }, e.tDoc1);
    assert.equal(vf.estado, 201); assert.equal(vf.datos.opciones.length, 2);
    const seis = await llamar('POST', ruta, { enunciado: 'Seis opciones', opciones: [...'ABCDEF'].map((t, i) => ({ texto: t, es_correcta: i === 5 })) }, e.tDoc1);
    assert.equal(seis.estado, 201); assert.equal(seis.datos.opciones.length, 6);
    // 2 -> 5 opciones (agrega) y 6 -> 3 (quita); las que quedan conservan su id.
    const masOpciones = await llamar('PUT', `/preguntas/${vf.datos.id_pregunta}`, { opciones: [...'VWXYZ'].map((t, i) => ({ texto: t, es_correcta: i === 4 })) }, e.tDoc1);
    assert.equal(masOpciones.estado, 200); assert.equal(masOpciones.datos.opciones.length, 5);
    assert.equal(masOpciones.datos.opciones[0].id_opcion, vf.datos.opciones[0].id_opcion);
    assert.equal(masOpciones.datos.opciones[4].es_correcta, 1);
    const menos = await llamar('PUT', `/preguntas/${seis.datos.id_pregunta}`, { opciones: [...'ABC'].map((t, i) => ({ texto: t, es_correcta: i === 2 })) }, e.tDoc1);
    assert.equal(menos.estado, 200); assert.deepEqual(menos.datos.opciones.map((o) => o.orden), [1, 2, 3]);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM opciones WHERE id_pregunta = ?', [seis.datos.id_pregunta]);
    assert.equal(n, 3);
    // Se borran para no cambiar el resto de la prueba.
    for (const q of [vf, seis]) assert.equal((await llamar('DELETE', `/preguntas/${q.datos.id_pregunta}`, null, e.tDoc1)).estado, 200);
  });
  it('otro docente no puede tocar el cuestionario', async () => {
    const ruta = `/cuestionarios/${e.idCuest}/preguntas`;
    assert.equal((await llamar('POST', ruta, { enunciado: 'Intruso', opciones: opciones(0) }, e.tDoc2)).estado, 403);
    assert.equal((await llamar('GET', ruta, null, e.tDoc2)).estado, 403);
    assert.equal((await llamar('PUT', `/cuestionarios/${e.idCuest}`, { titulo: 'Robado' }, e.tDoc2)).estado, 403);
    assert.equal((await llamar('DELETE', `/cuestionarios/${e.idCuest}`, null, e.tDoc2)).estado, 403);
    assert.equal((await llamar('POST', `/cuestionarios/${e.idCuest}/publicar`, null, e.tDoc2)).estado, 403);
  });
  it('carga 3 preguntas (puntajes 2, 1 y 1; correctas A, B y C) y las edita', async () => {
    const ruta = `/cuestionarios/${e.idCuest}/preguntas`;
    const p1 = await llamar('POST', ruta, { enunciado: 'Primera pregunta', puntaje: 2, opciones: opciones(0) }, e.tDoc1);
    const p2 = await llamar('POST', ruta, { enunciado: 'Segunda pregunta', puntaje: 1, opciones: opciones(1) }, e.tDoc1);
    const p3 = await llamar('POST', ruta, { enunciado: 'Tercera pregunta', puntaje: 1, opciones: opciones(2) }, e.tDoc1);
    assert.equal(p1.estado, 201);
    assert.equal(p1.datos.opciones.length, 4);
    e.preguntas = [p1.datos, p2.datos, p3.datos];
    assert.deepEqual(e.preguntas.map((p) => p.orden), [1, 2, 3]);
    const ed = await llamar('PUT', `/preguntas/${p3.datos.id_pregunta}`, { enunciado: 'Tercera pregunta (editada)', opciones: opciones(2) }, e.tDoc1);
    assert.equal(ed.estado, 200);
    assert.equal(ed.datos.enunciado, 'Tercera pregunta (editada)');
    assert.deepEqual(ed.datos.opciones.map((o) => o.id_opcion), e.preguntas[2].opciones.map((o) => o.id_opcion), 'las opciones conservan su id');
    const extra = await llamar('POST', ruta, { enunciado: 'Pregunta para borrar', opciones: opciones(3) }, e.tDoc1);
    assert.equal((await llamar('DELETE', `/preguntas/${extra.datos.id_pregunta}`, null, e.tDoc1)).estado, 200);
  });
  it('publica y después ya no se puede modificar', async () => {
    assert.equal((await llamar('POST', `/cuestionarios/${e.idCuest}/publicar`, null, e.tDoc1)).estado, 200);
    assert.equal((await llamar('POST', `/cuestionarios/${e.idCuest}/publicar`, null, e.tDoc1)).estado, 409);
    assert.equal((await llamar('PUT', `/cuestionarios/${e.idCuest}`, { titulo: 'Cambio tardío' }, e.tDoc1)).estado, 409);
    assert.equal((await llamar('POST', `/cuestionarios/${e.idCuest}/preguntas`, { enunciado: 'Tardía', opciones: opciones(0) }, e.tDoc1)).estado, 409);
    assert.equal((await llamar('PUT', `/preguntas/${e.preguntas[0].id_pregunta}`, { puntaje: 5 }, e.tDoc1)).estado, 409);
    assert.equal((await llamar('DELETE', `/preguntas/${e.preguntas[0].id_pregunta}`, null, e.tDoc1)).estado, 409);
  });
  it('rechaza publicar si una pregunta quedó inconsistente en la base (validación del servidor)', async () => {
    const c = await llamar('POST', '/cuestionarios', { id_materia: e.idMateria, titulo: 'Inconsistente' }, e.tDoc1);
    const p = await llamar('POST', `/cuestionarios/${c.datos.id_cuestionario}/preguntas`, { enunciado: 'Pregunta rota', opciones: opciones(0) }, e.tDoc1);
    await pool.query('UPDATE opciones SET es_correcta = 0 WHERE id_pregunta = ?', [p.datos.id_pregunta]);   // simula datos dañados
    const r = await llamar('POST', `/cuestionarios/${c.datos.id_cuestionario}/publicar`, null, e.tDoc1);
    assert.equal(r.estado, 422);
    assert.ok(r.datos.detalle.some((d) => /0 correctas/.test(d)));
  });
});

describe('Estudiante: resolver, entregar y corrección automática', () => {
  it('ve el cuestionario disponible, inicia el intento y no recibe las respuestas correctas', async () => {
    const disp = await llamar('GET', '/evaluaciones/disponibles', null, e.tEst1);
    const mio = disp.datos.find((c) => c.id_cuestionario === e.idCuest);
    assert.ok(mio); assert.equal(mio.cantidad_preguntas, 3); assert.equal(mio.intentos_realizados, 0);
    const ini = await llamar('POST', `/evaluaciones/${e.idCuest}/iniciar`, null, e.tEst1);
    assert.equal(ini.estado, 201);
    e.idIntento = ini.datos.id_intento;
    const otra = await llamar('POST', `/evaluaciones/${e.idCuest}/iniciar`, null, e.tEst1);
    assert.equal(otra.datos.id_intento, e.idIntento, 'reanuda el mismo intento en curso');
    const det = await llamar('GET', `/intentos/${e.idIntento}`, null, e.tEst1);
    assert.equal(det.datos.preguntas.length, 3);
    assert.ok(!JSON.stringify(det.datos).includes('es_correcta'), 'la respuesta correcta no viaja al navegador');
    assert.ok(det.datos.segundos_restantes > 0 && det.datos.segundos_restantes <= 1800);
    assert.equal(det.datos.calificacion, null);
  });
  it('guarda respuestas, valida las opciones y conserva lo guardado al recargar', async () => {
    const [p1, p2, p3] = e.preguntas;
    const ruta = `/intentos/${e.idIntento}/respuestas`;
    // opción de OTRA pregunta
    assert.equal((await llamar('PUT', ruta, { id_pregunta: p1.id_pregunta, id_opcion: p2.opciones[0].id_opcion }, e.tEst1)).estado, 400);
    // pregunta inexistente
    assert.equal((await llamar('PUT', ruta, { id_pregunta: 99999999, id_opcion: p1.opciones[0].id_opcion }, e.tEst1)).estado, 400);
    // p1 correcta (A), p2 incorrecta (A en vez de B), p3 sin responder
    assert.equal((await llamar('PUT', ruta, { id_pregunta: p1.id_pregunta, id_opcion: p1.opciones[3].id_opcion }, e.tEst1)).estado, 200);
    assert.equal((await llamar('PUT', ruta, { id_pregunta: p1.id_pregunta, id_opcion: p1.opciones[0].id_opcion }, e.tEst1)).estado, 200);   // cambia de idea
    assert.equal((await llamar('PUT', ruta, { respuestas: [{ id_pregunta: p2.id_pregunta, id_opcion: p2.opciones[0].id_opcion }] }, e.tEst1)).estado, 200);
    const det = await llamar('GET', `/intentos/${e.idIntento}`, null, e.tEst1);
    assert.equal(det.datos.respuestas[p1.id_pregunta], p1.opciones[0].id_opcion);
    assert.equal(det.datos.respuestas[p2.id_pregunta], p2.opciones[0].id_opcion);
    assert.equal(det.datos.respuestas[p3.id_pregunta], undefined);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM respuestas WHERE id_intento = ?', [e.idIntento]);
    assert.equal(total, 2, 'una sola fila por pregunta respondida');
  });
  it('otro estudiante no puede ver ni modificar el intento', async () => {
    const r = await llamar('POST', '/auth/registro', { nombre: 'Beto', apellido: 'Gómez', email: `est2.${sufijo}@prueba.local`, password: CLAVE });
    e.tEst2 = r.datos.token; e.idEst2 = r.datos.usuario.id_usuario;
    assert.equal((await llamar('GET', `/intentos/${e.idIntento}`, null, e.tEst2)).estado, 403);
    assert.equal((await llamar('PUT', `/intentos/${e.idIntento}/respuestas`, { id_pregunta: e.preguntas[0].id_pregunta, id_opcion: e.preguntas[0].opciones[0].id_opcion }, e.tEst2)).estado, 403);
    assert.equal((await llamar('POST', `/intentos/${e.idIntento}/entregar`, null, e.tEst2)).estado, 403);
  });
  it('entrega y la nota se calcula en el servidor: (2 / 4) * 10 = 5.00', async () => {
    // El navegador intenta mandar su propia nota: se ignora.
    const r = await llamar('POST', `/intentos/${e.idIntento}/entregar`, { nota: 10, puntos_obtenidos: 4 }, e.tEst1);
    assert.equal(r.estado, 200);
    const c = r.datos.calificacion;
    assert.equal(c.puntos_obtenidos, 2); assert.equal(c.puntos_totales, 4);
    assert.equal(c.porcentaje, 50); assert.equal(c.nota, 5);
    const [[intento]] = await pool.query('SELECT estado, fecha_entrega FROM intentos WHERE id_intento = ?', [e.idIntento]);
    assert.equal(intento.estado, 'corregido'); assert.ok(intento.fecha_entrega);
  });
  it('no se puede entregar dos veces ni cambiar respuestas después', async () => {
    assert.equal((await llamar('POST', `/intentos/${e.idIntento}/entregar`, null, e.tEst1)).estado, 409);
    assert.equal((await llamar('PUT', `/intentos/${e.idIntento}/respuestas`, { id_pregunta: e.preguntas[2].id_pregunta, id_opcion: e.preguntas[2].opciones[2].id_opcion }, e.tEst1)).estado, 409);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM calificaciones WHERE id_intento = ?', [e.idIntento]);
    assert.equal(total, 1);
  });
  it('respeta el máximo de intentos y oculta las correctas mientras no se cumplan las condiciones', async () => {
    const r = await llamar('POST', `/evaluaciones/${e.idCuest}/iniciar`, null, e.tEst1);
    assert.equal(r.estado, 409);
    const det = await llamar('GET', `/intentos/${e.idIntento}`, null, e.tEst1);
    assert.equal(det.datos.estado, 'corregido');
    assert.equal(det.datos.calificacion.nota, 5);
    assert.equal(det.datos.correctas_visibles, true, 'usó su único intento: ya puede ver las correctas');
  });
  it('el estudiante ve solo sus calificaciones y no los resultados del cuestionario', async () => {
    const mis = await llamar('GET', '/mis-calificaciones', null, e.tEst1);
    assert.equal(mis.datos.length, 1);
    assert.equal(mis.datos[0].nota, 5);
    assert.equal((await llamar('GET', '/mis-calificaciones', null, e.tEst2)).datos.length, 0);
    assert.equal((await llamar('GET', `/resultados/${e.idCuest}`, null, e.tEst1)).estado, 403);
  });
});

describe('Resultados, auditoría y cuentas desactivadas', () => {
  it('el docente dueño ve los resultados; otro docente no', async () => {
    const r = await llamar('GET', `/resultados/${e.idCuest}`, null, e.tDoc1);
    assert.equal(r.estado, 200);
    assert.equal(r.datos.resumen.entregas, 1);
    assert.equal(r.datos.resumen.nota_promedio, 5);
    assert.equal(r.datos.resumen.desaprobados, 1);
    assert.equal(r.datos.en_riesgo.length, 1);
    assert.equal((await llamar('GET', `/resultados/${e.idCuest}`, null, e.tDoc2)).estado, 403);
    assert.equal((await llamar('GET', `/resultados/${e.idCuest}`, null, e.tAdmin)).estado, 200);
    const gen = await llamar('GET', '/resultados', null, e.tAdmin);
    assert.ok(gen.datos.totales.entregas >= 1);
    assert.equal((await llamar('GET', '/resultados', null, e.tDoc1)).datos.cuestionarios.every((c) => c.id_docente === e.idDoc1), true);
  });
  it('modificar una nota exige motivo y queda registrado en la auditoría', async () => {
    const calif = (await llamar('GET', `/resultados/${e.idCuest}`, null, e.tDoc1)).datos.calificaciones[0];
    assert.equal((await llamar('PUT', `/calificaciones/${calif.id_calificacion}`, { nota: 6 }, e.tDoc1)).estado, 400);
    assert.equal((await llamar('PUT', `/calificaciones/${calif.id_calificacion}`, { nota: 6, observacion: 'Revisión' }, e.tDoc2)).estado, 403);
    assert.equal((await llamar('PUT', `/calificaciones/${calif.id_calificacion}`, { nota: 11, observacion: 'x' }, e.tDoc1)).estado, 400);
    const ok = await llamar('PUT', `/calificaciones/${calif.id_calificacion}`, { nota: 6, observacion: 'Pregunta 2 mal formulada' }, e.tDoc1);
    assert.equal(ok.estado, 200); assert.equal(ok.datos.nota, 6);
    const aud = await llamar('GET', '/auditoria', null, e.tAdmin);
    const fila = aud.datos.find((a) => a.id_calificacion === calif.id_calificacion);
    assert.equal(fila.nota_anterior, 5); assert.equal(fila.nota_nueva, 6);
    assert.match(fila.modificado_por, /Marta/);
    // Una sola fila: con trigger la escribe MySQL, sin trigger el servidor, nunca los dos.
    assert.equal(aud.datos.filter((a) => a.id_calificacion === calif.id_calificacion).length, 1);
    assert.equal((await llamar('GET', '/auditoria', null, e.tDoc1)).estado, 403);
  });
  it('una cuenta desactivada no puede iniciar sesión y su token deja de servir', async () => {
    const r = await llamar('DELETE', `/usuarios/${e.idEst2}`, null, e.tAdmin);
    assert.equal(r.estado, 200);
    assert.equal((await llamar('POST', '/auth/login', { email: `est2.${sufijo}@prueba.local`, password: CLAVE })).estado, 403);
    assert.equal((await llamar('GET', '/evaluaciones/disponibles', null, e.tEst2)).estado, 401);
    const adminId = (await llamar('GET', '/auth/me', null, e.tAdmin)).datos.usuario.id_usuario;
    assert.equal((await llamar('DELETE', `/usuarios/${adminId}`, null, e.tAdmin)).estado, 400, 'no puede desactivarse a sí mismo');
  });
});

describe('Casos de borde de la corrección', () => {
  const crearPublicado = async (titulo, puntajes, extra = {}) => {
    const c = await llamar('POST', '/cuestionarios', { id_materia: e.idMateria, titulo, intentos_permitidos: 3, ...extra }, e.tDoc1);
    const preguntas = [];
    for (const [i, puntaje] of puntajes.entries()) {
      const p = await llamar('POST', `/cuestionarios/${c.datos.id_cuestionario}/preguntas`, { enunciado: `Pregunta ${i + 1}`, puntaje, opciones: opciones(0) }, e.tDoc1);
      preguntas.push(p.datos);
    }
    assert.equal((await llamar('POST', `/cuestionarios/${c.datos.id_cuestionario}/publicar`, null, e.tDoc1)).estado, 200);
    return { id: c.datos.id_cuestionario, preguntas };
  };

  it('redondea a dos decimales: 2 de 3 preguntas = 6.67 y no descuenta por errores', async () => {
    const q = await crearPublicado('Redondeo', [1, 1, 1]);
    const ini = await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1);
    const idI = ini.datos.id_intento;
    await llamar('PUT', `/intentos/${idI}/respuestas`, { respuestas: [
      { id_pregunta: q.preguntas[0].id_pregunta, id_opcion: q.preguntas[0].opciones[0].id_opcion },
      { id_pregunta: q.preguntas[1].id_pregunta, id_opcion: q.preguntas[1].opciones[0].id_opcion },
      { id_pregunta: q.preguntas[2].id_pregunta, id_opcion: q.preguntas[2].opciones[3].id_opcion }   // incorrecta
    ] }, e.tEst1);
    const r = await llamar('POST', `/intentos/${idI}/entregar`, null, e.tEst1);
    assert.equal(r.datos.calificacion.nota, 6.67);
    assert.equal(r.datos.calificacion.porcentaje, 66.67);
    // Antes de usar todos los intentos, las correctas siguen ocultas
    const det = await llamar('GET', `/intentos/${idI}`, null, e.tEst1);
    assert.equal(det.datos.correctas_visibles, false);
    assert.ok(!JSON.stringify(det.datos.preguntas).includes('es_correcta'));
  });

  it('un examen sin respuestas se corrige con nota 0', async () => {
    const q = await crearPublicado('Sin respuestas', [1, 2]);
    const ini = await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1);
    const r = await llamar('POST', `/intentos/${ini.datos.id_intento}/entregar`, null, e.tEst1);
    assert.equal(r.datos.calificacion.nota, 0);
    assert.equal(r.datos.calificacion.puntos_totales, 3);
  });

  it('dos entregas simultáneas generan una sola calificación', async () => {
    const q = await crearPublicado('Entrega doble', [1]);
    const ini = await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1);
    const idI = ini.datos.id_intento;
    await llamar('PUT', `/intentos/${idI}/respuestas`, { id_pregunta: q.preguntas[0].id_pregunta, id_opcion: q.preguntas[0].opciones[0].id_opcion }, e.tEst1);
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => llamar('POST', `/intentos/${idI}/entregar`, null, e.tEst1)));
    assert.deepEqual([a.estado, b.estado, c.estado].sort(), [200, 409, 409]);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM calificaciones WHERE id_intento = ?', [idI]);
    assert.equal(total, 1);
  });

  it('cuando se acaba el tiempo el intento se entrega y corrige solo', async () => {
    const q = await crearPublicado('Con tiempo', [1, 1], { duracion_minutos: 5 });
    const ini = await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1);
    const idI = ini.datos.id_intento;
    await llamar('PUT', `/intentos/${idI}/respuestas`, { id_pregunta: q.preguntas[0].id_pregunta, id_opcion: q.preguntas[0].opciones[0].id_opcion }, e.tEst1);
    await pool.query('UPDATE intentos SET fecha_inicio = DATE_SUB(NOW(), INTERVAL 10 MINUTE) WHERE id_intento = ?', [idI]);   // simula que pasaron 10 minutos
    const tarde = await llamar('PUT', `/intentos/${idI}/respuestas`, { id_pregunta: q.preguntas[1].id_pregunta, id_opcion: q.preguntas[1].opciones[0].id_opcion }, e.tEst1);
    assert.equal(tarde.estado, 409);
    assert.match(tarde.datos.error, /tiempo/);
    const det = await llamar('GET', `/intentos/${idI}`, null, e.tEst1);
    assert.equal(det.datos.estado, 'corregido');
    assert.equal(det.datos.calificacion.nota, 5, 'solo cuenta la respuesta guardada a tiempo');
  });

  it('al cerrar el cuestionario los intentos en curso se entregan y el cuestionario con intentos no se borra', async () => {
    const q = await crearPublicado('Para cerrar', [1]);
    const ini = await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1);
    await llamar('PUT', `/intentos/${ini.datos.id_intento}/respuestas`, { id_pregunta: q.preguntas[0].id_pregunta, id_opcion: q.preguntas[0].opciones[0].id_opcion }, e.tEst1);
    assert.equal((await llamar('DELETE', `/cuestionarios/${q.id}`, null, e.tDoc1)).estado, 409);
    const cierre = await llamar('POST', `/cuestionarios/${q.id}/cerrar`, null, e.tDoc1);
    assert.equal(cierre.estado, 200);
    assert.equal(cierre.datos.entregas_automaticas, 1);
    const det = await llamar('GET', `/intentos/${ini.datos.id_intento}`, null, e.tEst1);
    assert.equal(det.datos.calificacion.nota, 10);
    assert.equal(det.datos.correctas_visibles, true, 'cerrado: ya se muestran las correctas');
    assert.equal((await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1)).estado, 404, 'ya no está disponible');
  });

  it('respeta la fecha de apertura y el cuestionario sin intentos se puede borrar', async () => {
    const q = await crearPublicado('Abre en el futuro', [1], { fecha_apertura: '2099-01-01 10:00', fecha_cierre: '2099-01-02 10:00' });
    assert.equal((await llamar('POST', `/evaluaciones/${q.id}/iniciar`, null, e.tEst1)).estado, 409);
    assert.equal((await llamar('DELETE', `/cuestionarios/${q.id}`, null, e.tDoc1)).estado, 200);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM preguntas WHERE id_cuestionario = ?', [q.id]);
    assert.equal(total, 0, 'se borraron sus preguntas en cascada');
  });
});

describe('Seguridad y uso institucional', () => {
  const claveDe = (r) => (r.cookies.find((c) => c.startsWith('aula_sesion=')) || '').split(';')[0];

  it('el login deja la sesión en una cookie HttpOnly y SameSite=Strict, y la cookie alcanza para entrar', async () => {
    const r = await llamar('POST', '/auth/login', { email: e.emailDoc1, password: CLAVE });
    const completa = r.cookies.find((c) => c.startsWith('aula_sesion='));
    assert.match(completa, /HttpOnly/i);
    assert.match(completa, /SameSite=Strict/i);
    const me = await llamar('GET', '/auth/me', null, null, { Cookie: claveDe(r) });
    assert.equal(me.estado, 200);
    assert.equal(me.datos.usuario.email, e.emailDoc1);
    assert.equal((await llamar('GET', '/auth/me')).estado, 401, 'sin cookie ni token no se entra');
  });

  it('el logout borra la cookie', async () => {
    const r = await llamar('POST', '/auth/logout');
    assert.equal(r.estado, 200);
    assert.match(r.cookies.find((c) => c.startsWith('aula_sesion=')), /Expires=Thu, 01 Jan 1970|Max-Age=0/i);
  });

  it('rechaza pedidos que modifican datos si vienen de otro sitio (CSRF)', async () => {
    const login = await llamar('POST', '/auth/login', { email: e.emailDoc1, password: CLAVE });
    const cookie = claveDe(login);
    const cuerpo = { id_materia: e.idMateria, titulo: 'Creado desde otro sitio' };
    assert.equal((await llamar('POST', '/cuestionarios', cuerpo, null, { Cookie: cookie, Origin: 'https://sitio-malicioso.example' })).estado, 403);
    assert.equal((await llamar('POST', '/cuestionarios', cuerpo, null, { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' })).estado, 403);
    const propio = await llamar('POST', '/cuestionarios', { ...cuerpo, titulo: 'Creado desde el propio sitio' }, null, { Cookie: cookie, Origin: base });
    assert.equal(propio.estado, 201);
  });

  it('envía los encabezados de seguridad y no cachea la API', async () => {
    const r = await fetch(`${base}/index.html`);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.equal((await llamar('GET', '/estado')).cabeceras.get('cache-control'), 'no-store');
  });

  it('no sirve archivos privados del proyecto', async () => {
    for (const ruta of ['/.env', '/package.json', '/index.js', '/config/conexion.js', '/BDD/datos_prueba.sql', '/..%2findex.js']) {
      const r = await fetch(`${base}${ruta}`);
      assert.equal(r.status, 404, `${ruta} devolvió ${r.status}`);
    }
  });

  it('resiste intentos de inyección SQL en login, búsquedas, ids y formularios', async () => {
    const [[antes]] = await pool.query('SELECT COUNT(*) AS n FROM usuarios');
    for (const payload of ["' OR '1'='1", "admin@prueba.tecnica7.local'--", "' OR 1=1 -- ", "x' UNION SELECT 1,2,3,4,5,6,7,8 -- "]) {
      const r = await llamar('POST', '/auth/login', { email: payload, password: payload });
      assert.ok([400, 401].includes(r.estado), `login con ${payload} devolvió ${r.estado}`);
    }
    const tokenAdmin = await ingresar('admin@prueba.tecnica7.local');
    for (const q of ["' OR 1=1 -- ", "'; DROP TABLE usuarios; -- ", '%', '" OR ""="']) {
      const r = await llamar('GET', `/usuarios?q=${encodeURIComponent(q)}`, null, tokenAdmin);
      assert.equal(r.estado, 200);
      assert.ok(r.datos.length < antes.n, `la búsqueda "${q}" no tiene que devolver a todos los usuarios`);
    }
    assert.equal((await llamar('GET', `/cuestionarios/${encodeURIComponent('1 OR 1=1')}`, null, e.tDoc1)).estado, 400);
    assert.equal((await llamar('GET', `/resultados/${encodeURIComponent('1; DROP TABLE usuarios')}`, null, e.tDoc1)).estado, 400);
    // Un nombre con código SQL se guarda como texto común
    const raro = "Robert'); DROP TABLE usuarios;--";
    const reg = await llamar('POST', '/auth/registro', { nombre: raro, apellido: 'Tables', email: `bobby.${sufijo}@prueba.local`, password: CLAVE });
    assert.equal(reg.estado, 201);
    const [[guardado]] = await pool.query('SELECT nombre FROM usuarios WHERE id_usuario = ?', [reg.datos.usuario.id_usuario]);
    assert.equal(guardado.nombre, raro);
    const [[despues]] = await pool.query('SELECT COUNT(*) AS n FROM usuarios');
    assert.ok(despues.n >= antes.n, 'la tabla usuarios sigue intacta');
  });

  it('el código HTML escrito en una pregunta se devuelve como texto (la pantalla lo escapa)', async () => {
    const c = await llamar('POST', '/cuestionarios', { id_materia: e.idMateria, titulo: 'Prueba <script>alert(1)</script>' }, e.tDoc1);
    assert.equal(c.estado, 201);
    assert.equal(c.datos.titulo, 'Prueba <script>alert(1)</script>');
  });

  it('modo de registro "false": no se pueden crear cuentas solas', async () => {
    process.env.REGISTRO_ESTUDIANTES = 'false';
    try {
      const r = await llamar('POST', '/auth/registro', { nombre: 'A', apellido: 'B', email: `cerrado.${sufijo}@prueba.local`, password: CLAVE });
      assert.equal(r.estado, 403);
    } finally { delete process.env.REGISTRO_ESTUDIANTES; }
  });

  it('modo de registro "aprobacion": la cuenta queda pendiente hasta que el administrador la activa', async () => {
    process.env.REGISTRO_ESTUDIANTES = 'aprobacion';
    const email = `pendiente.${sufijo}@prueba.local`;
    try {
      const r = await llamar('POST', '/auth/registro', { nombre: 'Pablo', apellido: 'Pendiente', email, password: CLAVE });
      assert.equal(r.estado, 202);
      assert.equal(r.datos.pendiente, true);
      assert.equal(r.cookies.length, 0, 'no abre sesión');
    } finally { delete process.env.REGISTRO_ESTUDIANTES; }
    assert.equal((await llamar('POST', '/auth/login', { email, password: CLAVE })).estado, 403);
    const lista = await llamar('GET', `/usuarios?q=${encodeURIComponent(email)}&activo=0`, null, e.tAdmin);
    assert.equal(lista.datos.length, 1);
    assert.equal((await llamar('PUT', `/usuarios/${lista.datos[0].id_usuario}`, { activo: true }, e.tAdmin)).estado, 200);
    assert.equal((await llamar('POST', '/auth/login', { email, password: CLAVE })).estado, 200);
  });

  it('puede limitar el registro a los correos de la escuela', async () => {
    process.env.DOMINIOS_EMAIL_PERMITIDOS = '@escuela.edu.ar, otra.edu.ar';
    try {
      const mal = await llamar('POST', '/auth/registro', { nombre: 'A', apellido: 'B', email: `x.${sufijo}@gmail.com`, password: CLAVE });
      assert.equal(mal.estado, 403);
      const bien = await llamar('POST', '/auth/registro', { nombre: 'Esc', apellido: 'Uela', email: `esc.${sufijo}@escuela.edu.ar`, password: CLAVE });
      assert.equal(bien.estado, 201);
    } finally { delete process.env.DOMINIOS_EMAIL_PERMITIDOS; }
  });

  it('cambiar la contraseña: valida la actual y cierra las demás sesiones', async () => {
    const email = `clave.${sufijo}@prueba.local`;
    const reg = await llamar('POST', '/auth/registro', { nombre: 'Clara', apellido: 'Clave', email, password: CLAVE });
    const viejo = reg.datos.token;
    assert.equal((await llamar('PUT', '/auth/clave', { clave_actual: 'Incorrecta1', clave_nueva: 'Nueva12345' }, viejo)).estado, 400);
    assert.equal((await llamar('PUT', '/auth/clave', { clave_actual: CLAVE, clave_nueva: CLAVE }, viejo)).estado, 400);
    assert.equal((await llamar('PUT', '/auth/clave', { clave_actual: CLAVE, clave_nueva: 'corta' }, viejo)).estado, 400);
    const ok = await llamar('PUT', '/auth/clave', { clave_actual: CLAVE, clave_nueva: 'Nueva12345' }, viejo);
    assert.equal(ok.estado, 200);
    assert.ok(claveDe(ok), 'la sesión actual recibe una cookie nueva');
    assert.equal((await llamar('GET', '/auth/me', null, viejo)).estado, 401, 'el token anterior ya no sirve');
    assert.equal((await llamar('GET', '/auth/me', null, null, { Cookie: claveDe(ok) })).estado, 200);
    assert.equal((await llamar('POST', '/auth/login', { email, password: CLAVE })).estado, 401);
    assert.equal((await llamar('POST', '/auth/login', { email, password: 'Nueva12345' })).estado, 200);
  });

  it('si el administrador restablece una contraseña, las sesiones abiertas de esa persona se cierran', async () => {
    const reg = await llamar('POST', '/auth/registro', { nombre: 'Rita', apellido: 'Reset', email: `reset.${sufijo}@prueba.local`, password: CLAVE });
    assert.equal((await llamar('GET', '/auth/me', null, reg.datos.token)).estado, 200);
    await llamar('PUT', `/usuarios/${reg.datos.usuario.id_usuario}`, { password: 'Restablecida1' }, e.tAdmin);
    assert.equal((await llamar('GET', '/auth/me', null, reg.datos.token)).estado, 401);
  });

  it('eliminar definitivamente: solo cuentas sin historial y nunca administradores', async () => {
    const nueva = await llamar('POST', '/usuarios', { nombre: 'Borrar', apellido: 'Yo', email: `borrar.${sufijo}@prueba.local`, password: CLAVE, rol: 'estudiante' }, e.tAdmin);
    const id = nueva.datos.id_usuario;
    assert.equal((await llamar('DELETE', `/usuarios/${id}?definitivo=1`, null, e.tDoc1)).estado, 403, 'un docente no puede');
    assert.equal((await llamar('DELETE', `/usuarios/${id}?definitivo=1`, null, e.tAdmin)).estado, 200);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM usuarios WHERE id_usuario = ?', [id]);
    assert.equal(n, 0);
    assert.equal((await llamar('DELETE', `/usuarios/${e.idEst1}?definitivo=1`, null, e.tAdmin)).estado, 409, 'tiene intentos: no se elimina');
    assert.equal((await llamar('DELETE', `/usuarios/${e.idDoc1}?definitivo=1`, null, e.tAdmin)).estado, 409, 'tiene cuestionarios: no se elimina');
    const adminId = (await llamar('GET', '/auth/me', null, e.tAdmin)).datos.usuario.id_usuario;
    assert.equal((await llamar('DELETE', `/usuarios/${adminId}?definitivo=1`, null, e.tAdmin)).estado, 400);
  });

  it('el limitador corta los pedidos de más y avisa cuánto esperar', async () => {
    const app2 = express();
    app2.use(limitar({ ventanaMs: 60000, max: 3, mensaje: 'Demasiados pedidos' }));
    app2.get('/', (req, res) => res.json({ ok: true }));
    const srv = app2.listen(0);
    try {
      const url = `http://localhost:${srv.address().port}/`;
      const estados = [];
      for (let i = 0; i < 5; i++) estados.push((await fetch(url)).status);
      assert.deepEqual(estados, [200, 200, 200, 429, 429]);
      assert.ok(Number((await fetch(url)).headers.get('retry-after')) > 0);
    } finally { srv.close(); }
  });
});
