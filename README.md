# Aula de Evaluaciones – Técnica 7 José Hernández

Plataforma web para que docentes armen **evaluaciones tipo test** y estudiantes las resuelvan, con **corrección automática** y **registro de notas**. Además: **tareas con respuesta escrita** que corrige el docente, **planilla de notas tipo Excel** con nota final, **asistencia** (preceptoría y cada docente), **cursos por año, burbuja (división) y especialidad**, **materias de taller, curriculares y de prácticas profesionalizantes** (también clases **en conjunto** entre burbujas), un apartado de **Asignaciones** para la dirección y **avisos**. Proyecto de la orientación Programación de la Escuela Técnica N.º 7 José Hernández.

## 1. Qué es el sistema

Una aplicación web tradicional (no es una app móvil): el navegador pide páginas HTML y datos a un único servidor **Node.js + Express**, que guarda todo en **MySQL**.

Cumple los cuatro requisitos pedidos:

| Requisito | Dónde está |
|---|---|
| Quiz interactivo | `Public/cuestionario.html` + `js/evaluaciones.js`: una pregunta por vez, progreso, reloj, anterior/siguiente, navegador numérico, confirmación antes de entregar |
| Preguntas y respuestas | Panel del docente (`docente.html` + `js/cuestionarios.js`): crea cuestionarios, preguntas con 2 a 6 respuestas posibles (se agregan y se quitan), una correcta y puntaje |
| Registro de notas | Tabla `calificaciones`, historial del estudiante, resultados del docente, auditoría de cambios |
| Corrector automático | Procedimiento almacenado `corregir_intento` (`BDD/procedimientos.sql`) llamado en una transacción desde `services/correccion.js` |

Además de los cuatro requisitos:

| Función | Dónde está |
|---|---|
| Cursos (año, división o burbuja, especialidad) y materias por curso, tipo y especialidad | `routes/cursos.js`, `routes/materias.js`; de 1° a 3° las divisiones van con letra (1° A) y de 4° a 7° cada especialidad se parte en burbujas (7° Programación · Burbuja 1). Cada estudiante ve solo las materias de su curso (y las generales). Cada materia es de **todo el año** (todas sus divisiones o burbujas, también las que se creen después; tabla `materias_anios`), de **un curso**, **en conjunto** (varios cursos en la misma clase, tabla `materias_cursos`) o **general**, y su tipo es taller, curricular o prácticas profesionalizantes |
| Accesibilidad: tamaño de letra y modo oscuro | `Public/js/tema.js` y las variables de `Public/css/style.css`; todo está medido en `rem`, así que el sitio respeta el tamaño de letra del celular o del navegador (en iPhone, el de Ajustes con `-apple-system-body`). El botón **Aa** lo agranda (Normal, Grande, Muy grande) y **🌙** cambia a modo oscuro; si nadie lo tocó, se usa el modo del sistema. La elección queda en `localStorage` del dispositivo |
| Asignaciones (solo dirección) | `routes/asignaciones.js` + `js/asignaciones.js`: ubica a varios estudiantes a la vez en su curso (año → burbuja → especialidad), asigna materias a cada docente y cursos a cada preceptor, y avisa qué falta asignar. A estudiantes y docentes les llega un aviso |
| Panel del estudiante separado por materia | `estudiante.html` + `js/evaluaciones.js`: un botón por materia; pestañas Evaluaciones, Tareas, Mis notas y Asistencia |
| Imagen en las preguntas | Campo `imagen_url` (enlace; los de Google Drive se muestran como imagen) |
| Tareas con respuesta escrita y corrección del docente | `routes/tareas.js` + `js/tareas.js` + `tarea.html`: el estudiante escribe y/o pega el enlace a una foto; el docente pone nota, qué estuvo bien y qué mejorar, o la devuelve para rehacer |
| Avisos | `routes/notificaciones.js` + campana en la barra superior: nueva tarea o evaluación, entrega recibida, corrección, nota final |
| Planilla de notas tipo Excel y nota final | `routes/planillas.js` + `js/planilla.js`: exámenes y tareas se completan solos, el docente agrega columnas (papel, taller), pone la nota final y la descarga para Excel. Dirección y preceptoría solo consultan |
| Asistencia | `routes/asistencia.js` + `js/asistencia.js`: el preceptor toma la diaria del curso y cada docente la de su materia; resumen con porcentaje |

Cuatro roles: **administrador** (dirección: usuarios, cursos, materias, asignaciones, consulta general), **docente** (sus cuestionarios, tareas, planilla y asistencia), **preceptor/a** (asistencia diaria y notas de sus cursos, solo consulta) y **estudiante** (rinde, entrega y ve sus notas). Los permisos se controlan **en el servidor**, no solo en la pantalla.

**Archivos y fotos: por enlace.** El sistema no guarda archivos: la base gratuita de Clever Cloud tiene solo 10 MB y Render gratis borra lo subido al reiniciarse. El estudiante sube su foto a Google Drive (o similar), la comparte como "Cualquier persona con el enlace" y pega el enlace; si es una imagen, el sistema la muestra.

## 2. Qué problemas resuelve

- Corregir a mano exámenes de opción múltiple: la nota sale al instante y siempre con la misma fórmula.
- Perder notas o discutir cuál fue la respuesta marcada: todo queda guardado en MySQL con fecha.
- Que un estudiante modifique o adivine el resultado: la nota se calcula en el servidor con las opciones correctas de la base y estas **nunca viajan al navegador** mientras se rinde.
- Entregas duplicadas o exámenes sin terminar: transacciones, bloqueo de filas y cierre automático cuando se acaba el tiempo.

## 3. Tecnologías

HTML5, CSS3 y JavaScript vanilla (sin frameworks) · Node.js 20+ · Express 5 · API REST · `mysql2/promise` · MySQL 8 o MariaDB · `bcryptjs` (hash bcrypt) · `jsonwebtoken` (sesión) · Render (aplicación) · Clever Cloud (base de datos).

## 4. Estructura de archivos

```
sistema-educativo/
├── BDD/                    Scripts SQL (seguros de repetir, nunca borran datos)
│   ├── escuela_jose_hernandez.sql   Tablas (21)
│   ├── vistas.sql                   vista_resultados_estudiantes, vista_estadisticas_cuestionarios, vista_asistencia_estudiantes
│   ├── procedimientos.sql           corregir_intento
│   ├── triggers.sql                 auditoría de notas y protección de respuestas
│   ├── datos_prueba.sql             (opcional) cursos, cuentas, materias, un cuestionario y una tarea de ejemplo
│   ├── clever/             los mismos .sql sin CREATE DATABASE ni USE, para importar en el phpMyAdmin de Clever (npm run db:archivos-clever los regenera)
│   └── actualizar_v2.sql … v6       solo para actualizar a mano desde phpMyAdmin (npm run db:instalar lo hace solo)
├── config/
│   ├── conexion.js         Pool mysql2, variables MYSQL_ADDON_* / DB_*, transacciones
│   ├── utiles.js           Validaciones (incluye enlaces solo http/https) y manejo de errores
│   ├── objetosBD.js        Revisa si están el procedimiento y los triggers
│   └── errorConexion.js    Explica en castellano los errores de conexión
├── middleware/
│   ├── autenticar.js       Sesión (cookie HttpOnly), protección CSRF, cuenta activa
│   ├── permisos.js         soloRoles('docente', ...)
│   └── limitar.js          Limitador de pedidos
├── routes/                 auth, usuarios, cursos, asignaciones, materias, cuestionarios, preguntas, evaluaciones, resultados,
│                           tareas, planillas, asistencia, notificaciones
├── services/               cuestionarios.js, correccion.js, acceso.js (quién ve cada materia y curso), notificaciones.js
├── Public/                 Lo que ve el navegador (Express lo sirve)
│   ├── index/login/registro/estudiante/docente/preceptor/administrador/cuestionario/resultados/tarea .html
│   ├── css/  style.css · formularios.css · paneles.css
│   └── js/   api.js · auth.js (incluye la campana de avisos) · modulos.js · eventos.js · mostrarMensaje.js · evaluaciones.js
│             cuestionarios.js · selectorFechas.js · tareas.js · planilla.js · asistencia.js · preceptor.js · admin.js · asignaciones.js
├── scripts/                instalar_bd.js · crear_admin.js · limpiar_pruebas.js
├── tests/                  flujo.test.js y ampliacion.test.js: pruebas automáticas de la API (69)
├── docs/                   DER.png/.puml · diccionario_datos.md · consultas_sql.md · THUNDER_CLIENT.md + colección importable
├── .env.example · .gitignore · package.json · render.yaml (opcional) · index.js
```

Se agregaron respecto de la propuesta inicial: `routes/resultados.js`, `services/`, `scripts/`, `tests/`, `Public/js/admin.js`, `docs/consultas_sql.md` y `render.yaml`, y dos tablas auxiliares (`docentes_materias` y `auditoria_calificaciones`), cada una con una función real (ver `docs/diccionario_datos.md`).

## 5. Desarrollo local (XAMPP)

Necesitás **Node.js 20 o más** y **XAMPP** con MySQL/MariaDB iniciado.

### 5.1 Configurar el archivo `.env`

Copiá `.env.example` como `.env` (en la misma carpeta que `package.json`). Para XAMPP los valores por defecto sirven: usuario `root`, contraseña vacía, puerto 3306. Cambiá `JWT_SECRET` por una frase larga y privada.

El `.env` está en `.gitignore`: **no lo subas a GitHub**. Las contraseñas y claves viven solo en ese archivo (local) o en las variables de Render (producción), nunca en el código.

### 5.2 Instalar la base de datos

Opción A (recomendada): con el script, que lee el `.env`:

```bash
npm install
npm run db:instalar            # tablas, vistas, procedimiento y triggers
npm run db:datos-prueba        # lo mismo + cuentas y cuestionario de ejemplo (solo para pruebas)
```

Opción B: desde phpMyAdmin → pestaña **Importar**, en este orden: `escuela_jose_hernandez.sql`, `vistas.sql`, `procedimientos.sql`, `triggers.sql` y, si querés, `datos_prueba.sql`.

Los scripts usan `CREATE TABLE IF NOT EXISTS` y `CREATE OR REPLACE VIEW`, y para el procedimiento y los triggers solo reemplazan *esos* objetos. No hay `DROP DATABASE` ni se borran datos: se pueden ejecutar de nuevo para actualizar.

### 5.3 Crear el primer administrador

No existe registro público de administradores. Se crea por consola:

```bash
npm run crear-admin -- correo@escuela.edu.ar MiClave123 "Nombre" "Apellido"
```

(La clave necesita 8 caracteres o más, con letras y números.) Con `datos_prueba.sql` ya hay cuentas de prueba (contraseña `Prueba1234`): `admin@`, `docente@`, `preceptor@`, `estudiante1@` y `estudiante2@` (7° burbuja 1), `estudiante4@` (7° burbuja 2), `estudiante3@` (6° burbuja 1) y `estudiante5@` (sin curso, para probar Asignaciones), todas `@prueba.tecnica7.local`. Las dos burbujas de 7° comparten la materia en conjunto “Prácticas Profesionalizantes (prueba)”, y “Inglés técnico (prueba)” es de todo 7° año. **No las uses en producción**: se borran con `npm run limpiar-pruebas -- --confirmar`.

### 5.4 Iniciar el servidor

```bash
npm start
```

Abrí http://localhost:3000. Para desarrollar con reinicio automático: `npm run dev`.

## 6. Cuentas y roles

| Rol | Cómo se crea | Qué puede hacer |
|---|---|---|
| Administrador | `npm run crear-admin` | Crear/editar/desactivar docentes, preceptores y estudiantes; crear cursos (año, burbuja, especialidad); crear materias (nombre obligatorio, tipo, especialidad y una burbuja, en conjunto o general); en **Asignaciones**: ubicar estudiantes en su curso, asignar materias a docentes y cursos a preceptores; filtrar estudiantes por curso, año y especialidad; **consultar** planillas, notas finales y asistencia (no las modifica); ver la auditoría de notas |
| Docente | Lo crea el administrador (pestaña Usuarios) | En **sus** materias: cuestionarios, tareas y su corrección, planilla de notas y nota final, asistencia de su hora |
| Preceptor/a | Lo crea el administrador y le asigna cursos (pestaña Asignaciones) | Tomar la asistencia diaria de sus cursos; consultar resúmenes de asistencia, notas finales y planillas de sus cursos |
| Estudiante | Se registra solo (`registro.html`; el curso **no** lo elige: se lo asigna la dirección) o lo crea el administrador | Ver evaluaciones y tareas de las materias de su curso, rendir, entregar, ver sus notas, correcciones y asistencia |

Flujo típico: el administrador crea los **cursos** (por ejemplo 1° A, o 7° Programación burbujas 1 y 2), las **materias** (de todo el año, de un curso o en conjunto, con su tipo) y, en **Asignaciones**, ubica a cada estudiante en su curso y le asigna sus materias a cada docente → el docente crea **cuestionarios** y **tareas** y los publica (los estudiantes del curso reciben un aviso) → corrige las tareas, carga notas de trabajos en papel en la **planilla** y pone la **nota final** → dirección y preceptoría la consultan.

Registro de estudiantes (variable `REGISTRO_ESTUDIANTES`): `true` (entran enseguida), **`aprobacion`** (la cuenta queda pendiente hasta que el administrador la active desde Usuarios → filtro "Desactivados" → Activar; **recomendado en el sitio publicado**) o `false` (no hay registro). Con `DOMINIOS_EMAIL_PERMITIDOS` se puede aceptar solo correos de la escuela.

Cada persona puede cambiar su contraseña con el botón **Cambiar contraseña** de la barra superior. Si olvidó la suya, el administrador le pone una nueva desde Usuarios → Editar (eso cierra las sesiones abiertas de esa cuenta).

Un usuario no se borra: se **desactiva** (así se conservan sus notas) y deja de poder ingresar de inmediato. El rol de una cuenta no se cambia: se crea otra cuenta.

## 7. Cómo funciona el corrector automático

1. El estudiante inicia un intento (`POST /api/evaluaciones/:id/iniciar`). El servidor comprueba que el cuestionario esté publicado y abierto y que queden intentos.
2. Cada respuesta se guarda en MySQL apenas se elige (`PUT /api/intentos/:id/respuestas`). El servidor verifica que la opción pertenezca a esa pregunta y que la pregunta sea del cuestionario. Se puede cambiar de opinión hasta entregar.
3. Al entregar (`POST /api/intentos/:id/entregar`) se abre una **transacción**, se bloquea la fila del intento (si llegan dos entregas a la vez, la segunda recibe 409) y se ejecuta `CALL corregir_intento(id)`.
4. El procedimiento suma el puntaje de cada pregunta cuya opción elegida es la correcta en la base. **No se descuenta por errores** y la pregunta sin responder cuenta como incorrecta.
5. `nota = (puntos_obtenidos / puntos_totales) * 10`, redondeada a 2 decimales (el porcentaje también). Ejemplo: 2 de 3 puntos → 6,67.
6. Se guarda **una única calificación** por intento y el intento pasa a `corregido`. Si algo falla, `ROLLBACK`: no queda nada a medias.

El navegador **no envía ninguna nota**: aunque alguien lo intente, el servidor la ignora.

Otros detalles:
- **Tiempo:** si el cuestionario tiene duración, el servidor la controla (el navegador solo muestra el reloj). Al vencer, el intento se entrega y corrige solo con lo guardado; también al cerrar el cuestionario o pasar su fecha de cierre.
- **Respuestas correctas:** el estudiante las ve recién cuando usó todos sus intentos o el docente cerró el cuestionario (así no se las pasa para el próximo intento). Docentes y administrador siempre las ven.
- **Cuestionarios publicados:** no se pueden editar (así las notas históricas siempre corresponden a las preguntas que se rindieron) y, si tienen intentos, no se pueden borrar: se cierran.
- **Ajuste de notas:** el docente puede corregir una nota indicando el motivo; el trigger `trg_calificaciones_auditoria` guarda nota anterior, nueva y quién lo hizo.
- Cada estudiante ve solo los cuestionarios y tareas de las materias de su curso (y de las materias generales).

## 8. Pruebas con Thunder Client

En `docs/THUNDER_CLIENT.md` está el recorrido completo (registro, login, materia, cuestionario, preguntas, publicación, intento, respuestas, entrega/corrección y resultados) con método, URL, headers, JSON, token y respuesta esperada. Hay una colección importable (`docs/thunder-client_coleccion.json`) y un entorno (`docs/thunder-client_entorno.json`). Las respuestas del documento son reales: se obtuvieron ejecutando esos mismos requests contra la API.

### 8.1 Rutas de la ampliación (no están en la colección de Thunder Client)

Todas exigen sesión. Entre paréntesis, quién puede usarlas (el servidor lo controla).

| Método y ruta | Para qué |
|---|---|
| `GET/POST /api/cursos`, `PUT/DELETE /api/cursos/:id` (lista: todos; cambios: administrador) | Cursos y sus preceptores |
| `GET /api/materias?curso=&tipo=`, `POST /api/materias`, `PUT /api/materias/:id` (cambios: administrador) | Materias. Cuerpo: `{ "nombre": "...", "tipo": "taller" \| "curricular" \| "practicas", "especialidad": "Programación", "cursos": [1, 2], "docentes": [5] }` (`cursos: []` = general; dos o más = en conjunto; `especialidad` vacía = formación general; se acepta también `area`, su nombre anterior) |
| `GET /api/asignaciones` (administrador) | Qué falta asignar: estudiantes sin curso, materias sin docente, cursos sin preceptor |
| `PUT /api/asignaciones/estudiantes` (administrador) | `{ "estudiantes": [7, 8], "id_curso": 2 }` (o `null` para quitar el curso) |
| `GET /api/asignaciones/docentes` · `PUT /api/asignaciones/docentes/:id` (administrador) | `{ "materias": [3, 4] }`: reemplaza las materias de ese docente |
| `GET /api/asignaciones/preceptores` · `PUT /api/asignaciones/preceptores/:id` (administrador) | `{ "cursos": [1, 2] }` |
| `GET /api/cursos/:id/estudiantes` (administrador, preceptor, docente del curso) · `GET /api/cursos/:id/boletin` (administrador, preceptor) | Estudiantes del curso · notas finales de todas sus materias |
| `GET/POST /api/tareas`, `GET/PUT/DELETE /api/tareas/:id`, `POST /api/tareas/:id/publicar` y `/cerrar` (docente de la materia; lectura también estudiante y administrador) | Tareas |
| `PUT /api/tareas/:id/entrega` (estudiante) · `PUT /api/tareas/entregas/:id/correccion` (docente) | Entregar · corregir o devolver |
| `GET /api/planillas/:idMateria`, `/xlsx` y `/csv` (docente, preceptor, administrador) | Planilla de notas. `/xlsx` descarga un Excel con formato (encabezado azul, filas alternadas, filtros para buscar estudiantes, columnas a medida, encabezado fijo y notas menores a 6 en rojo), armado con la librería `exceljs`; `/csv` es texto plano para otros programas |
| `POST /api/planillas/:idMateria/columnas`, `PUT/DELETE /api/planillas/columnas/:id`, `PUT /api/planillas/columnas/:id/notas`, `PUT /api/planillas/:idMateria/finales/:idEstudiante` (solo docente) | Columnas a mano, notas y nota final |
| `GET /api/mis-notas` (estudiante) | Su fila de la planilla en cada materia |
| `GET/PUT /api/asistencia`, `GET /api/asistencia/resumen` (preceptor: diaria; docente: su materia; administrador: consulta) · `GET /api/asistencia/mia` (estudiante) | Asistencia |
| `GET /api/notificaciones`, `PUT /api/notificaciones/:id/leida`, `PUT /api/notificaciones/leer-todas` | Avisos propios |

Ejemplos de cuerpos: tarea `{ "id_materia": 3, "titulo": "...", "consigna": "...", "enlace_url": "https://...", "fecha_limite": "2026-12-10 18:00", "publicar": true }`; entrega `{ "respuesta": "...", "enlace_url": "https://drive.google.com/..." }`; corrección `{ "nota": 8.5, "comentario_bien": "...", "comentario_mejorar": "..." }` o `{ "devolver": true, "comentario_mejorar": "..." }`; asistencia `{ "id_curso": 1, "fecha": "2026-12-01", "registros": [{ "id_estudiante": 7, "estado": "presente" }] }` (con `id_materia` en lugar de `id_curso` para la de una materia; si la materia es en conjunto, la lista trae a las dos burbujas y se guarda una planilla por burbuja). Los casos de uso completos están probados en `tests/ampliacion.test.js`.

## 9. Pruebas automáticas

```bash
# Usan una base de PRUEBA (el nombre debe contener "test" o "prueba"), porque crean datos.
MYSQL_ADDON_DB=escuela_test npm run db:datos-prueba
MYSQL_ADDON_DB=escuela_test npm test
```

(En Windows/PowerShell: `$env:MYSQL_ADDON_DB="escuela_test"` y después los comandos.) Las pruebas se niegan a correr si la base no tiene "test" o "prueba" en el nombre.

## 10. Producción: Clever Cloud (base de datos) + Render (aplicación)

```
Navegador → Render (Express: Public + /api) → mysql2 → MySQL en Clever Cloud
```

La página y la API salen del **mismo** servidor, y el navegador usa rutas relativas (`fetch('/api/...')`), así que no hay que cambiar ninguna URL al desplegar.

### 10.1 Base de datos en Clever Cloud

1. En Clever Cloud creá un add-on **MySQL**. En su pestaña de información vas a ver: host, puerto, usuario, contraseña y nombre de la base (`MYSQL_ADDON_HOST`, `MYSQL_ADDON_PORT`, `MYSQL_ADDON_USER`, `MYSQL_ADDON_PASSWORD`, `MYSQL_ADDON_DB`).
2. Instalá las tablas **desde tu computadora**, sin guardar nada en el repositorio:
   - Opción A: en un `.env` local (que no se sube) poné esos cinco valores y corré `npm run db:instalar`. El script no intenta crear la base (ya existe) y trabaja sobre `MYSQL_ADDON_DB`.
   - Opción B: phpMyAdmin del add-on → Importar los cuatro archivos de `BDD/` en orden (si falla por las líneas `CREATE DATABASE`/`USE`, borralas del archivo antes de importar).
3. Creá tu administrador: `npm run crear-admin -- ...` con ese mismo `.env` local.
4. Los datos de prueba (`datos_prueba.sql`) tienen una contraseña conocida: no los dejes en la base real. Si los cargás para probar, borralos después (sección 12). `npm run db:datos-prueba` ya se niega a cargarlos en una base remota salvo que agregues `--permitir-remota`.

Tené en cuenta que los planes gratuitos permiten pocas conexiones simultáneas: por eso el pool usa 3 por defecto (`DB_CONNECTION_LIMIT`). Si tu plan tiene otro límite, ajustalo.

> **Si el usuario de Clever Cloud no puede crear los triggers.** En MySQL 8 con registro binario (lo habitual en bases administradas), un usuario sin privilegio SUPER recibe el error 1419 al crear triggers. Se reprodujo en un MySQL 8.0 con un usuario con permisos solo sobre su base: las tablas, las vistas y el procedimiento se crean, y los 4 triggers no. `npm run db:instalar` lo avisa y **sigue**; el sistema funciona igual porque el servidor registra la auditoría de notas y valida las respuestas por su cuenta (y si tampoco se pudiera crear el procedimiento, hace la corrección con el mismo cálculo). Al arrancar, el registro (logs) del servidor dice qué objetos faltan. Las pruebas pasan en los tres casos: con todo, sin triggers y sin triggers ni procedimiento. En el Clever Cloud real (1 de diciembre de 2026, base en Montreal) los 4 triggers sí se crearon sin error.
>
> Si importás desde phpMyAdmin en lugar de usar el script, `triggers.sql` puede cortar con ese error: es esperable, no hace falta más.

### 10.2 Aplicación en Render

1. Subí el proyecto a GitHub (sin `.env` ni `node_modules`; ya están en `.gitignore`).
2. En Render: **New + → Web Service**, elegí el repositorio.
3. Configuración:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. En **Environment** cargá las variables (los valores salen de Clever Cloud):

| Variable | Valor |
|---|---|
| `MYSQL_ADDON_HOST`, `MYSQL_ADDON_PORT`, `MYSQL_ADDON_USER`, `MYSQL_ADDON_PASSWORD`, `MYSQL_ADDON_DB` | los de Clever Cloud |
| `JWT_SECRET` | una frase larga y privada (obligatorio: en Render el servidor **no arranca** con la clave de ejemplo) |
| `REGISTRO_ESTUDIANTES` | `aprobacion` (recomendado), `true` o `false` |
| `DOMINIOS_EMAIL_PERMITIDOS` | (opcional) por ejemplo `escuela.edu.ar` |
| `NODE_VERSION` | `20` (opcional) |

   Render define `PORT` solo; el servidor lo usa (`process.env.PORT`). El archivo `render.yaml` es un atajo opcional con esta misma configuración.
5. Cuando termine el despliegue, abrí la URL y entrá con el administrador que creaste.
6. Comprobá la conexión en `https://TU-SERVICIO.onrender.com/api/estado`: tiene que decir "conectada a MySQL".

En el plan gratuito de Render el servicio se "duerme" si no se usa y tarda unos segundos en despertar.

## 11. Seguridad

| Medida | Cómo está resuelta |
|---|---|
| Contraseñas | Hash **bcrypt**. Mínimo 8 caracteres con letra y número. Nunca se guardan ni se devuelven en claro |
| Sesión | Cookie **HttpOnly** (el JavaScript de la página no puede leerla), **SameSite=Strict** y **Secure** en HTTPS. No hay ningún token en `localStorage` |
| Sesiones y contraseña | El token lleva una "huella" de la contraseña: si la persona la cambia, o el administrador la restablece, las demás sesiones abiertas dejan de servir. Una cuenta desactivada también queda afuera en el acto |
| CSRF | `SameSite=Strict` + el servidor rechaza pedidos que modifican datos si el encabezado `Origin` no es el propio sitio |
| Inyección SQL | Todas las consultas son parametrizadas; los comodines `%` y `_` de las búsquedas se tratan como texto. Hay pruebas automáticas con cargas de ataque (`' OR 1=1 --`, `DROP TABLE`, `UNION SELECT`...) |
| Inyección de HTML (XSS) | Todo texto que se muestra se escapa, y la política de contenido (CSP) solo permite scripts, estilos e imágenes del propio sitio |
| Encabezados | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS en HTTPS, `Cache-Control: no-store` en la API, sin `X-Powered-By` |
| Permisos | Rol y propiedad del recurso se validan en el servidor (un docente no toca cuestionarios ajenos; un estudiante no ve notas de otros) |
| Respuestas correctas | No viajan al navegador mientras se rinde |
| Fuerza bruta | 10 logins fallidos cada 15 minutos por IP **y correo** (no se bloquea a un aula entera que comparte IP); topes generales por IP, amplios |
| Registro | Modos `true` / `aprobacion` / `false` y filtro opcional por dominio de correo |
| Datos de prueba | `db:datos-prueba` se niega a cargarse en una base remota salvo que lo pidas con `--permitir-remota`; `limpiar-pruebas` los borra |
| Producción | En Render el servidor no arranca sin un `JWT_SECRET` propio. Los intentos fallidos y las eliminaciones de cuentas quedan en el registro (logs) de Render con la marca `[seguridad]` |
| Secretos | `.env` fuera de GitHub; la carpeta `Public` no contiene claves; los archivos del servidor no se sirven (se probó) |
| Dependencias | `npm audit` sin vulnerabilidades conocidas al momento de la entrega (volvé a correrlo antes de publicar) |

**Límites que conviene conocer**
- Los topes de pedidos están en la memoria del servidor: si Render corre varias copias, cada una cuenta por separado.
- El filtro por dominio de correo solo mira el texto: no prueba que la persona sea dueña de esa casilla (no se envían correos de verificación). Por eso se recomienda `aprobacion`.
- No hay recuperación de contraseña por correo, ni doble factor, ni copias de seguridad propias: revisá las copias que ofrece tu plan de Clever Cloud.
- No se hizo una auditoría de seguridad profesional ni pruebas de penetración externas, solo las pruebas automáticas descriptas abajo.

## 12. Trabajar con la base real (Clever Cloud) y borrar las cuentas de prueba

Se puede desarrollar y probar directamente contra la base publicada. Flujo recomendado:

1. Instalá la estructura: `npm run db:instalar` (con las variables `MYSQL_ADDON_*` de Clever en tu `.env`).
2. Creá tu administrador real: `npm run crear-admin -- correo clave "Nombre" "Apellido"`.
3. Para probar, creá cuentas falsas desde el panel con correos que terminen en **`@prueba.local`** (por ejemplo `docente@prueba.local`). Si querés las cuentas ya armadas: `npm run db:datos-prueba -- --permitir-remota` (cuentas `@prueba.tecnica7.local`, contraseña `Prueba1234`).
4. A las materias de prueba ponéles un nombre que termine en **`(prueba)`**, para que la limpieza también las borre.
5. Antes de entregar o de abrirlo a otras personas, limpiá:
   - `npm run limpiar-pruebas` → **solo muestra** qué se borraría (cuentas, cuestionarios, intentos, calificaciones).
   - `npm run limpiar-pruebas -- --confirmar` → borra de verdad, en una transacción, con todo lo que dependa de esas cuentas (respuestas, notas y auditoría incluidas).
   - Otros correos de prueba: `--patron "%@mis-pruebas.com"` (se puede repetir). Los administradores no se borran salvo `--incluir-admins`, y nunca el último activo.
6. Cuentas sueltas sin historial también se pueden borrar desde el panel: Usuarios → **Eliminar** (si la cuenta ya rindió o creó cuestionarios, solo se puede desactivar; para eso está el script).
7. Cambiá la contraseña del administrador y poné `REGISTRO_ESTUDIANTES=aprobacion` (o `false`) en Render.

Si el plan lo permite, conviene tener **dos bases**: una para pruebas y otra para el uso real, así lo real nunca se mezcla con lo de prueba.

## 13. Uso institucional: lo que hay que saber

**Qué hace y qué no hace este sistema**
- Es **independiente**: tiene sus propias cuentas. **No se conecta a servidores, cuentas ni bases de la escuela** y no obtiene nada de ellos. Conectarse a esos sistemas sin autorización no corresponde (ni se probó nada contra ellos): si la escuela lo quiere, tiene que habilitarlo ella.
- No identifica estudiantes adivinando por el nombre de usuario (no sería confiable). El rol lo asigna una persona: el administrador crea la cuenta o aprueba el registro.
- **Integración con las cuentas escolares** (por ejemplo Google Workspace o Microsoft 365, que usan el estándar OAuth/OpenID Connect): sería la mejor forma de saber quién es cada persona, pero requiere que el área de sistemas de la escuela la autorice por escrito y entregue las credenciales de la aplicación. **No está implementada ni probada**; quedaría como una ampliación futura.

**Datos personales**
- El sistema guarda nombre, apellido, correo, contraseña cifrada, intentos y notas. Son datos de estudiantes, y puede haber menores de edad.
- Antes de cargar alumnos reales la escuela tiene que autorizarlo, informar el uso de los datos y decidir dónde se alojan (Render y Clever Cloud son servicios externos: verificá en qué región quedan). En Argentina rige la Ley 25.326 de Protección de los Datos Personales. Esto no es asesoramiento legal: consultalo con la dirección o con quien corresponda en la escuela.

**Lista de control antes de usarlo con alumnos reales**
1. Autorización de la dirección y revisión del área de sistemas de la escuela.
2. Alojamiento definitivo decidido (¿institucional o el actual?) y copias de seguridad configuradas.
3. Responsable del sistema (quién administra, quién da de alta y baja).
4. Registro en modo `aprobacion` o `false`, y `JWT_SECRET` propio.
5. Cuentas de prueba borradas (`npm run limpiar-pruebas`) y contraseñas del administrador cambiadas.
6. Prueba con un grupo chico antes de usarlo en una evaluación importante.
7. Política para dar de baja cuentas de egresados y para conservar o borrar las notas.

## 14. Qué se probó (y qué no)

Se ejecutó sobre MariaDB 10.11 y, después, sobre **MySQL 8.0** configurado como una base administrada (registro binario activado, `ONLY_FULL_GROUP_BY` y un usuario con permisos solo sobre su base, sin SUPER). **Publicación real (1 de diciembre de 2026):** base en Clever Cloud (Montreal, Canadá) y servidor en Render (Virginia, EE. UU.). `npm run db:instalar` creó las 21 tablas (ahora son 22, con `materias_anios`), las 3 vistas, el procedimiento y los 4 triggers; después se creó el administrador, se borraron las cuentas de prueba y el inicio de sesión funcionó en el sitio publicado.

La ampliación (cursos, tareas, planilla, asistencia, avisos) se probó en MySQL 8.0:

- **Letra y modo oscuro** (recorrido en Chrome, computadora y celular): con el sistema en modo oscuro el sitio arranca oscuro; 🌙/☀️ cambia y lo guarda; **Aa** pasa a Grande y Muy grande (la letra base sube a 20 px) sin errores de JavaScript.
- **2 pruebas de Resultados generales por año y por curso** (`npm test` corre 81 en total): con un año o un curso elegido, los totales y las estadísticas de cada cuestionario cuentan solo a esos estudiantes y coinciden con la suma del resumen por curso; un curso de 6° no ve los cuestionarios de materias que son solo de 7°; los cambios de notas se filtran igual; año o curso inexistente da error; el detalle de un cuestionario dice el curso de cada estudiante. Recorrido en Chrome de la pantalla (toda la escuela, un año, un curso y el detalle), sin errores de JavaScript.
- **3 pruebas de divisiones, burbujas y materias de todo el año**: de 1° a 3° la división es una letra y no lleva especialidad; de 4° a 7° se escribe el número de burbuja ("1ª" y "Burbuja 2" se guardan como 1 y 2) y se rechaza una letra; una materia de todo 7° año llega a sus dos burbujas, a una tercera creada después (y a su estudiante), no a 6° ni a otra especialidad; esa burbuja se puede borrar; una materia de un año sin cursos no se vuelve general. **Actualización v6**: una base con cursos "1ª"/"2ª" se actualizó con `npm run db:instalar` (pasaron a 1 y 2; el que chocaba con uno existente quedó igual) y también con `actualizar_v6.sql`. Recorrido en Chrome de los formularios de curso, materia y Asignaciones, sin errores de JavaScript. No se probó en MariaDB 10.4 (XAMPP).
- **7 pruebas de burbujas, clases en conjunto y Asignaciones** (`tests/ampliacion.test.js`, `npm test` corre 76 en total): asignar estudiantes a un curso (solo estudiantes, solo cursos que existen, solo el administrador) con aviso; materia en conjunto con tipo; nombre repetido en la misma burbuja rechazado; asignar materias al docente con aviso; las dos burbujas ven la materia en conjunto y otro curso no; una tarea publicada avisa a las dos burbujas; planilla con las dos burbujas; asistencia en conjunto (una lista, una planilla por burbuja, sin duplicar al volver a guardar, rechaza estudiantes de otro curso o repetidos); asignar cursos al preceptor; el registro público ya no deja elegir curso.
- **Actualización v4**: dos bases con la versión anterior (una con 32 materias, 14 de ellas con curso; otra con una materia "real" sin curso) se actualizaron con `npm run db:instalar`: el curso de cada materia pasó a `materias_cursos` sin perder ninguno, y volver a correrlo no cambia nada. También se instaló una base desde cero y `limpiar-pruebas` funcionó con la tabla nueva.
- **Recorrido en Chrome** de Asignaciones (computadora y celular), materia en conjunto, botones del estudiante agrupados por tipo, asistencia y planilla en conjunto, preceptoría y registro sin curso, sin errores de JavaScript.

- **22 pruebas de la ampliación anterior** (`tests/ampliacion.test.js`): cursos y filtros por curso, año y especialidad; materias por curso; cada estudiante ve y rinde solo lo de su curso; imagen en preguntas (rechaza `javascript:`); tareas (solo el docente de la materia, fecha límite, entrega con texto y enlace, devolución, nueva entrega, corrección con comentarios, avisos); planilla (columnas automáticas y a mano, promedio, nota final solo del docente, consulta de dirección y preceptoría, descarga CSV con tildes y sin fórmulas ejecutables); asistencia (diaria y por materia, sin duplicados, día futuro, estudiante de otro curso, roles sin permiso, resumen); avisos propios; cuentas con historial que no se eliminan.
- **Recorrido completo en Chrome** con los cuatro roles (docente crea y corrige una tarea, estudiante entrega y ve la corrección, planilla, asistencia, preceptoría, administrador, registro) en tamaño computadora y celular, sin errores de JavaScript.
- **Actualización de una base existente**: una base instalada con la versión anterior (con cuentas y materias reales creadas después de los datos de prueba) se actualizó con `npm run db:instalar` sin perder datos, y los datos de prueba nuevos no tocaron la materia real.

Lo anterior a la ampliación:

- **47 pruebas automáticas de la API** (`tests/flujo.test.js`; con las de la ampliación, `npm test` corre 76): registro, login, roles, materias, cuestionarios, preguntas con 2 a 6 opciones (agregar y quitar al editar), fecha de cierre pasada rechazada al guardar, validación de publicación, publicar, iniciar, guardar respuestas, entrega, corrección (incluye redondeo 6,67), una sola calificación aunque lleguen tres entregas simultáneas, vencimiento del tiempo, cierre, historial, protección de resultados ajenos, auditoría de notas y cuentas desactivadas. Más las de seguridad: cookie HttpOnly/SameSite, rechazo de pedidos de otro origen (CSRF), encabezados, archivos privados no servidos, intentos de inyección SQL, HTML en preguntas, modos de registro, filtro por dominio, cambio de contraseña con cierre de otras sesiones, eliminación de cuentas y limitador de pedidos.
- **59 comprobaciones del frontend** (antes de la ampliación) cargando cada página en un navegador simulado (jsdom, con una "cookie jar") contra la API real: login/registro (sin token en `localStorage`), quiz interactivo con recarga, entrega, resultados, panel del docente (crear cuestionario/pregunta/publicar/ajustar nota), panel del administrador (incluye eliminar cuentas), cambio de contraseña y cierre de sesión. 0 errores de JavaScript.
- **Script `limpiar-pruebas`**: simulacro sin borrar, borrado real con todos los datos dependientes (34 cuentas, 33 cuestionarios, 24 intentos y 23 calificaciones en la base de pruebas), negativa a dejar al sistema sin administrador, y la negativa de `db:datos-prueba` a cargarse en una base remota.
- Instalación de la base desde cero con `npm run db:datos-prueba` y los 27 requests de Thunder Client ejecutados en orden.
- Las restricciones de la base (clave foránea compuesta, triggers, CHECK, doble corrección) también se probaron directamente con SQL.

**No se pudo probar:**
- La importación de la colección dentro de Thunder Client (los requests sí se probaron).
- Un navegador real en celular: el diseño es adaptable, pero se verificó el comportamiento, no el aspecto. Tampoco se probó la cookie `Secure` ni el encabezado HSTS en HTTPS real (en Render).
- Una auditoría de seguridad profesional o pruebas de penetración.
- Que las imágenes de Google Drive se vean: el entorno de pruebas no tiene acceso a Drive. Se probó que, si una imagen no carga, se muestra el aviso y el enlace. El archivo tiene que estar compartido como "Cualquier persona con el enlace".
- La ampliación en MariaDB 10.4 (la de XAMPP): se probó en MySQL 8.0; el SQL usa solo funciones que también tiene MariaDB 10.4.
- La identidad visual oficial: no se pudo acceder al sitio https://www.tecnica7.edu.ar/ (bloquea el acceso automático), así que **no se verificaron los colores ni el logotipo oficiales**. El logo (`Public/img/logo.svg`) es provisorio; para usar el oficial reemplazá ese archivo y, para los colores, cambiá las variables de `:root` al principio de `Public/css/style.css`.

## 15. Problemas frecuentes

| Síntoma | Qué revisar |
|---|---|
| `ECONNREFUSED` o "Error al conectar a la base de datos" | ¿MySQL está iniciado en XAMPP? ¿Coinciden usuario, contraseña y nombre de la base con el `.env`? |
| "Unknown database" | Corré `npm run db:instalar` |
| En Render: el servidor no arranca y pide `JWT_SECRET` | Cargá la variable en Environment |
| Las fechas aparecen corridas | Se usa la hora de Argentina (`ZONA_HORARIA=-03:00`); cambiá la variable si hace falta |
| "Demasiados intentos fallidos" (429) | Esperar unos minutos o reiniciar el servidor |
| Error 1419 "You do not have the SUPER privilege and binary logging is enabled" al instalar | Pasa con los triggers en bases administradas (Clever Cloud). Es esperable: el sistema funciona igual (ver el recuadro de la sección 10.1) |
| En los logs: "[base de datos] Faltan N trigger(s)" | Mismo caso: aviso informativo, no es un error |
| phpMyAdmin falla en `CREATE DATABASE` o `USE` (Clever Cloud) | En Clever la base ya existe con otro nombre: usá `npm run db:instalar`, o borrá esas líneas antes de importar |
