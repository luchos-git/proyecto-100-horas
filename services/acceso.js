// Quién puede ver o modificar cada materia y curso. Todas las rutas nuevas pasan por acá,
// así las reglas de permisos están en un solo lugar.
import { ErrorHttp } from '../config/utiles.js';

// De 1° a 3° los cursos se dividen con letras (1° A, 1° B). De 4° a 7° el año de cada especialidad
// se parte en burbujas (7° Programación · Burbuja 1 y Burbuja 2). En la tabla cursos las dos cosas van en "division".
export const usaBurbujas = (anio) => Number(anio) >= 4;

// A quién llega cada materia:
//  - materias_anios: "todo el año" (1° año, 4° año...): todos sus cursos y burbujas, también los que se creen después.
//    Si la materia tiene especialidad, solo los cursos de esa especialidad.
//  - materias_cursos: los cursos concretos. Para las de "todo el año" se completa sola (ver sincronizarAnios).
//  - ninguna fila en las dos: materia general, la ven todos los estudiantes.

// Condición SQL para las materias que ve un estudiante: las generales y las que tienen su curso.
// Lleva un solo parámetro: el id_curso del estudiante (si es NULL, solo ve las generales).
export const CONDICION_MATERIA_ESTUDIANTE = `((NOT EXISTS (SELECT 1 FROM materias_cursos mcx WHERE mcx.id_materia = m.id_materia)
    AND NOT EXISTS (SELECT 1 FROM materias_anios max WHERE max.id_materia = m.id_materia))
  OR EXISTS (SELECT 1 FROM materias_cursos mcx WHERE mcx.id_materia = m.id_materia AND mcx.id_curso <=> ?))`;

export const TIPOS_MATERIA = { taller: 'Taller', curricular: 'Curricular', practicas: 'Prácticas profesionalizantes' };

// "1° A", "4° Burbuja 2", "7° Programación · Burbuja 1"
export const nombreCurso = (c) => {
  if (!c || !c.anio) return 'General (todos los cursos)';
  if (!usaBurbujas(c.anio)) return `${c.anio}° ${c.division}${c.especialidad ? ' ' + c.especialidad : ''}`;
  return `${c.anio}°${c.especialidad ? ' ' + c.especialidad + ' ·' : ''} Burbuja ${c.division}`;
};

const enLista = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);

// "Todo 1° año", "Todo 1°, 2° y 3° año", con la especialidad si la tiene: "Todo 4° año Programación".
export const nombreAnios = (anios, especialidad) => `Todo ${enLista(anios.map((a) => `${a}°`))} año${especialidad ? ' ' + especialidad : ''}`;

// Nombre de la materia según sus cursos: "General (todos los cursos)", "1° A", "Todo 4° año",
// "1° A y B (en conjunto)" o "7° Programación · Burbujas 1 y 2 (en conjunto)".
export const nombreCursosMateria = (cursos, anios = [], especialidad = null) => {
  if (anios.length) return nombreAnios(anios, especialidad);
  if (!cursos?.length) return nombreCurso(null);
  if (cursos.length === 1) return nombreCurso(cursos[0]);
  const mismoGrupo = cursos.every((c) => c.anio === cursos[0].anio && c.especialidad === cursos[0].especialidad);
  if (mismoGrupo) {
    const { anio, especialidad: esp } = cursos[0];
    const lista = enLista(cursos.map((c) => c.division));
    if (usaBurbujas(anio)) return `${anio}°${esp ? ' ' + esp + ' ·' : ''} Burbujas ${lista} (en conjunto)`;
    return `${anio}° ${lista}${esp ? ' ' + esp : ''} (en conjunto)`;
  }
  return `${cursos.map(nombreCurso).join(' + ')} (en conjunto)`;
};

// Para las materias de "todo el año": deja en materias_cursos exactamente los cursos de esos años
// (y de su especialidad, si la tiene). Sin idMateria, lo hace con todas; con idCurso, solo para ese curso.
// Se llama al guardar una materia y al crear o cambiar un curso.
export const sincronizarAnios = async (conexion, { idMateria = null, idCurso = null } = {}) => {
  const filtroM = idMateria ? ' AND ma.id_materia = ?' : '';
  const filtroC = idCurso ? ' AND c.id_curso = ?' : '';
  const valores = [...(idMateria ? [idMateria] : []), ...(idCurso ? [idCurso] : [])];
  await conexion.query(
    `DELETE mc FROM materias_cursos mc INNER JOIN cursos c ON c.id_curso = mc.id_curso
     WHERE mc.id_materia IN (SELECT ma.id_materia FROM materias_anios ma WHERE 1 = 1${filtroM})${filtroC}`,
    valores
  );
  await conexion.query(
    `INSERT IGNORE INTO materias_cursos (id_materia, id_curso)
     SELECT DISTINCT ma.id_materia, c.id_curso
     FROM materias_anios ma
     INNER JOIN materias m ON m.id_materia = ma.id_materia
     INNER JOIN cursos c ON c.anio = ma.anio AND (m.especialidad IS NULL OR m.especialidad = '' OR c.especialidad = m.especialidad)
     WHERE 1 = 1${filtroM}${filtroC}`,
    valores
  );
};

// Agrega a cada materia { cursos, ids_cursos, anios, general, curso: 'nombre', en_conjunto }.
export const conCursos = async (conexion, materias) => {
  if (!materias.length) return materias;
  const [filas] = await conexion.query(
    `SELECT mc.id_materia, c.id_curso, c.anio, c.division, c.especialidad, c.turno, c.activo
     FROM materias_cursos mc INNER JOIN cursos c ON c.id_curso = mc.id_curso
     WHERE mc.id_materia IN (?) ORDER BY c.anio, c.especialidad, c.division`,
    [materias.map((m) => m.id_materia)]
  );
  const [filasAnios] = await conexion.query('SELECT id_materia, anio FROM materias_anios WHERE id_materia IN (?) ORDER BY anio', [materias.map((m) => m.id_materia)]);
  for (const m of materias) {
    const cursos = filas.filter((f) => f.id_materia === m.id_materia).map(({ id_materia, ...c }) => ({ ...c, nombre: nombreCurso(c) }));
    m.cursos = cursos;
    m.ids_cursos = cursos.map((c) => c.id_curso);
    m.anios = filasAnios.filter((f) => f.id_materia === m.id_materia).map((f) => f.anio);
    m.general = !cursos.length && !m.anios.length;
    m.curso = nombreCursosMateria(cursos, m.anios, m.especialidad);
    m.en_conjunto = cursos.length > 1;
    if (m.tipo) m.tipo_nombre = TIPOS_MATERIA[m.tipo];
  }
  return materias;
};

// Devuelve la materia (con sus cursos) si el usuario puede verla; con { editar: true } exige que sea docente de esa materia.
export const accesoMateria = async (conexion, usuario, idMateria, { editar = false } = {}) => {
  const [[m]] = await conexion.query('SELECT id_materia, nombre, especialidad, tipo, activa FROM materias WHERE id_materia = ?', [idMateria]);
  if (!m) throw new ErrorHttp(404, 'La materia no existe');
  await conCursos(conexion, [m]);
  const { rol, id_usuario: yo } = usuario;
  let puede = false;
  if (rol === 'docente') {
    const [[d]] = await conexion.query('SELECT COUNT(*) AS n FROM docentes_materias WHERE id_docente = ? AND id_materia = ?', [yo, idMateria]);
    puede = d.n > 0;
  } else if (editar) {
    puede = false;
  } else if (rol === 'administrador') {
    puede = true;
  } else if (rol === 'preceptor') {
    const [[p]] = await conexion.query(
      'SELECT COUNT(*) AS n FROM preceptores_cursos pc INNER JOIN materias_cursos mc ON mc.id_curso = pc.id_curso WHERE pc.id_preceptor = ? AND mc.id_materia = ?', [yo, idMateria]
    );
    puede = p.n > 0;
  } else if (rol === 'estudiante') {
    puede = m.activa === 1 && (m.general || m.ids_cursos.includes(usuario.id_curso));
  }
  if (!puede) throw new ErrorHttp(403, editar ? 'Solo los docentes de esa materia pueden modificarla' : 'No tenés acceso a esa materia');
  return m;
};

// Curso: el administrador ve todos; el preceptor, los suyos; el docente, los de sus materias.
export const accesoCurso = async (conexion, usuario, idCurso) => {
  const [[c]] = await conexion.query('SELECT * FROM cursos WHERE id_curso = ?', [idCurso]);
  if (!c) throw new ErrorHttp(404, 'El curso no existe');
  const { rol, id_usuario: yo } = usuario;
  let puede = rol === 'administrador';
  if (rol === 'preceptor') {
    const [[p]] = await conexion.query('SELECT COUNT(*) AS n FROM preceptores_cursos WHERE id_preceptor = ? AND id_curso = ?', [yo, idCurso]);
    puede = p.n > 0;
  } else if (rol === 'docente') {
    const [[d]] = await conexion.query(
      'SELECT COUNT(*) AS n FROM docentes_materias dm INNER JOIN materias_cursos mc ON mc.id_materia = dm.id_materia WHERE dm.id_docente = ? AND mc.id_curso = ?', [yo, idCurso]
    );
    puede = d.n > 0;
  }
  if (!puede) throw new ErrorHttp(403, 'No tenés acceso a ese curso');
  return c;
};

// Estudiantes activos que cursan una materia: los de sus cursos, o todos si es una materia general.
// Vienen ordenados por curso y apellido, con el nombre del curso (sirve en las clases en conjunto).
export const estudiantesDeMateria = async (conexion, materia) => {
  const [filas] = await conexion.query(
    `SELECT u.id_usuario, u.nombre, u.apellido, u.email, u.id_curso, c.anio, c.division, c.especialidad
     FROM usuarios u LEFT JOIN cursos c ON c.id_curso = u.id_curso
     WHERE u.rol = 'estudiante' AND u.activo = 1 AND (
       (NOT EXISTS (SELECT 1 FROM materias_cursos mc WHERE mc.id_materia = ?)
         AND NOT EXISTS (SELECT 1 FROM materias_anios ma WHERE ma.id_materia = ?))
       OR u.id_curso IN (SELECT mc.id_curso FROM materias_cursos mc WHERE mc.id_materia = ?))
     ORDER BY c.anio IS NULL, c.anio, c.especialidad, c.division, u.apellido, u.nombre`,
    [materia.id_materia, materia.id_materia, materia.id_materia]
  );
  return filas.map(({ anio, division, especialidad, ...e }) => ({ ...e, curso: e.id_curso ? nombreCurso({ anio, division, especialidad }) : 'Sin curso' }));
};

export const estudiantesDeCurso = async (conexion, idCurso) => {
  const [filas] = await conexion.query(
    "SELECT id_usuario, nombre, apellido, email FROM usuarios WHERE rol = 'estudiante' AND activo = 1 AND id_curso = ? ORDER BY apellido, nombre",
    [idCurso]
  );
  return filas;
};

