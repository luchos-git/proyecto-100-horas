import express from 'express';
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from './config/conexion.js';
import { manejarErrores } from './config/utiles.js';
import { autenticar, protegerOrigen } from './middleware/autenticar.js';
import { limitar } from './middleware/limitar.js';
import authRutas from './routes/auth.js';
import usuariosRutas from './routes/usuarios.js';
import materiasRutas from './routes/materias.js';
import cuestionariosRutas from './routes/cuestionarios.js';
import preguntasRutas from './routes/preguntas.js';
import evaluacionesRutas from './routes/evaluaciones.js';
import resultadosRutas from './routes/resultados.js';
import cursosRutas from './routes/cursos.js';
import asignacionesRutas from './routes/asignaciones.js';
import tareasRutas from './routes/tareas.js';
import planillasRutas, { armarPlanilla } from './routes/planillas.js';
import asistenciaRutas from './routes/asistencia.js';
import notificacionesRutas from './routes/notificaciones.js';
import { soloRoles } from './middleware/permisos.js';
import { CONDICION_MATERIA_ESTUDIANTE, conCursos } from './services/acceso.js';

// Un solo servidor Express entrega la página (carpeta Public) y la API (/api).
const app = express();
const PORT = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Render usa un proxy: necesario para ver la IP real de quien se conecta.
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Encabezados de seguridad. La política de contenido (CSP) solo deja cargar scripts y estilos del propio sitio:
// aunque alguien lograra meter código en una pregunta, el navegador no lo ejecutaría. Las imágenes pueden venir
// de enlaces https (Drive, etc.), porque las preguntas y tareas usan imágenes por enlace.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https:",
  "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"
].join('; ');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');   // solo HTTPS (Render)
  next();
});

// Permite leer los datos JSON que envía el navegador.
app.use(express.json({ limit: '1mb' }));
// Publicamos HTML, CSS y JavaScript de la carpeta Public.
app.use(express.static(path.join(__dirname, 'Public')));

// Todo lo de /api: sin caché, solo pedidos del propio sitio para modificar datos y con un tope general por IP
// (amplio, porque una escuela entera puede salir por la misma IP).
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use('/api', protegerOrigen);
app.use('/api', limitar({ ventanaMs: 15 * 60 * 1000, max: 6000, mensaje: 'Demasiados pedidos desde esta red. Esperá unos minutos' }));

app.get('/api/estado', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ mensaje: 'API del Aula de Evaluaciones conectada a MySQL' });
  } catch {
    res.status(503).json({ error: 'La API funciona, pero no se pudo conectar a MySQL' });
  }
});

app.use('/api/auth', authRutas);
// Todo lo que sigue exige sesión iniciada; cada ruta además valida el rol y la propiedad del recurso.
app.use('/api', autenticar);
app.use('/api/usuarios', usuariosRutas);
app.use('/api/materias', materiasRutas);
app.use('/api/cuestionarios', cuestionariosRutas);
app.use('/api', preguntasRutas);
app.use('/api', evaluacionesRutas);
app.use('/api', resultadosRutas);
app.use('/api/cursos', cursosRutas);
app.use('/api/tareas', tareasRutas);
app.use('/api/planillas', planillasRutas);
app.use('/api/asistencia', asistenciaRutas);
app.use('/api/notificaciones', notificacionesRutas);
app.use('/api/asignaciones', soloRoles('administrador'), asignacionesRutas);

// GET /api/mis-notas: el estudiante ve su fila de la planilla en cada materia (exámenes, tareas, notas a mano y nota final).
app.get('/api/mis-notas', soloRoles('estudiante'), async (req, res, next) => {
  try {
    const [materias] = await pool.query(
      `SELECT m.id_materia, m.nombre, m.especialidad, m.tipo FROM materias m
       WHERE m.activa = 1 AND ${CONDICION_MATERIA_ESTUDIANTE} ORDER BY m.tipo, m.especialidad IS NULL, m.especialidad, m.nombre`, [req.usuario.id_curso]
    );
    await conCursos(pool, materias);
    const resultado = [];
    for (const m of materias) {
      const p = await armarPlanilla(pool, m, { idEstudiante: req.usuario.id_usuario });
      resultado.push({ id_materia: m.id_materia, materia: m.nombre, especialidad: m.especialidad, tipo: m.tipo, tipo_nombre: m.tipo_nombre, columnas: p.columnas, ...p.estudiantes[0] });
    }
    res.json(resultado);
  } catch (error) { next(error); }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Esa ruta de la API no existe' }));
app.use(manejarErrores);

export default app;

// Iniciamos el servidor (Render indica el puerto en process.env.PORT).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => console.log(`Servidor listo en http://localhost:${PORT}`));
}
