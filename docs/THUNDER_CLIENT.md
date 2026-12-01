# Probar la API con Thunder Client

Esta guía recorre **todo el flujo del sistema** con requests de Thunder Client (extensión de VS Code): registro, login, materias, cuestionarios, preguntas, publicación, intento, respuestas, entrega con corrección automática y resultados.

> Las respuestas de ejemplo de este documento son **respuestas reales** del servidor: se generaron ejecutando estos mismos requests, en este orden, contra una base MySQL/MariaDB recién instalada.

## Preparación

1. Instalá la base y los datos de prueba: `npm run db:datos-prueba` (crea los usuarios `admin@prueba.tecnica7.local` y `docente@prueba.tecnica7.local`, contraseña `Prueba1234`). Si preferís no cargar datos de prueba, creá tu administrador con `npm run crear-admin -- correo@dominio.com Clave123` y un docente desde el panel del administrador.
2. Arrancá el servidor: `npm start` (por defecto en http://localhost:3000).
3. En Thunder Client: **Collections → Import** y elegí `docs/thunder-client_coleccion.json`; en **Env → Import** elegí `docs/thunder-client_entorno.json` y activá ese entorno.
4. Ejecutá los requests **en orden**: cada uno guarda en variables lo que necesitan los siguientes (tokens e ids), como se ve en la columna "Guarda".

> Aviso honesto: los requests se probaron contra el servidor real con un script, pero el archivo de importación **no se probó dentro de Thunder Client**. Si la importación falla en tu versión, cargá los requests a mano con los datos de este documento.

## Variables del entorno

| Variable | Valor inicial | Para qué sirve |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | Dirección del servidor. Para Render: `https://tu-servicio.onrender.com` |
| `adminEmail` / `adminPassword` | `admin@prueba.tecnica7.local` / `Prueba1234` | Cuenta del administrador |
| `docenteEmail` / `docentePassword` | `docente@prueba.tecnica7.local` / `Prueba1234` | Cuenta del docente |
| `tokenAdmin`, `tokenDocente`, `tokenEstudiante` | (se completan solas) | Tokens JWT que devuelve el login |
| `idDocente`, `idMateria`, `idCuestionario`, `idPregunta1`, `idPregunta2`, `idIntento`, `idCalificacion` ... | (se completan solas) | Ids que devuelve cada request |

## Cómo se manda el token

Los requests que lo necesitan llevan este header (además de `Content-Type: application/json`):

```
Authorization: Bearer {{tokenAdmin}}      (o tokenDocente / tokenEstudiante)
```

## Los requests

### 1. Registro de estudiante

Crea una cuenta de estudiante y devuelve el token. Si el registro está cerrado (REGISTRO_ESTUDIANTES=false) responde 403.

- **Método y URL:** `POST {{baseUrl}}/api/auth/registro`
- **Token:** no
- **Headers:** `Content-Type: application/json`
- **Guarda en variables:** `tokenEstudiante` ← `json.token`, `idEstudiante` ← `json.usuario.id_usuario`

**Body (JSON):**

```json
{
  "nombre": "Lucía",
  "apellido": "Fernández",
  "email": "lucia.fernandez@ejemplo.com",
  "password": "Clave12345"
}
```

**Respuesta esperada: 201**

```json
{
  "mensaje": "Cuenta creada correctamente",
  "token": "<TOKEN_JWT>",
  "usuario": {
    "id_usuario": 9007,
    "nombre": "Lucía",
    "apellido": "Fernández",
    "email": "lucia.fernandez@ejemplo.com",
    "rol": "estudiante"
  }
}
```

### 2. Login del administrador

Usa la cuenta creada con `npm run crear-admin` (o la de prueba de datos_prueba.sql). Guarda el token en una variable.

- **Método y URL:** `POST {{baseUrl}}/api/auth/login`
- **Token:** no
- **Headers:** `Content-Type: application/json`
- **Guarda en variables:** `tokenAdmin` ← `json.token`

**Body (JSON):**

```json
{
  "email": "{{adminEmail}}",
  "password": "{{adminPassword}}"
}
```

**Respuesta esperada: 200**

```json
{
  "token": "<TOKEN_JWT>",
  "usuario": {
    "id_usuario": 9005,
    "nombre": "Directora",
    "apellido": "Escuela",
    "email": "directora@escuela.local",
    "rol": "administrador"
  }
}
```

### 3. Login del docente

Las cuentas de docente las crea el administrador (acá usamos la de prueba).

- **Método y URL:** `POST {{baseUrl}}/api/auth/login`
- **Token:** no
- **Headers:** `Content-Type: application/json`
- **Guarda en variables:** `tokenDocente` ← `json.token`, `idDocente` ← `json.usuario.id_usuario`

**Body (JSON):**

```json
{
  "email": "{{docenteEmail}}",
  "password": "{{docentePassword}}"
}
```

**Respuesta esperada: 200**

```json
{
  "token": "<TOKEN_JWT>",
  "usuario": {
    "id_usuario": 9002,
    "nombre": "Laura",
    "apellido": "Docente",
    "email": "docente@prueba.tecnica7.local",
    "rol": "docente"
  }
}
```

### 4. Login del estudiante

Inicia sesión con la cuenta registrada en el paso 1.

- **Método y URL:** `POST {{baseUrl}}/api/auth/login`
- **Token:** no
- **Headers:** `Content-Type: application/json`
- **Guarda en variables:** `tokenEstudiante` ← `json.token`

**Body (JSON):**

```json
{
  "email": "lucia.fernandez@ejemplo.com",
  "password": "Clave12345"
}
```

**Respuesta esperada: 200**

```json
{
  "token": "<TOKEN_JWT>",
  "usuario": {
    "id_usuario": 9007,
    "nombre": "Lucía",
    "apellido": "Fernández",
    "email": "lucia.fernandez@ejemplo.com",
    "rol": "estudiante"
  }
}
```

### 5. Quién soy (token)

Comprueba que el token funciona y devuelve los datos de la sesión.

- **Método y URL:** `GET {{baseUrl}}/api/auth/me`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 200**

```json
{
  "usuario": {
    "id_usuario": 9007,
    "nombre": "Lucía",
    "apellido": "Fernández",
    "email": "lucia.fernandez@ejemplo.com",
    "rol": "estudiante"
  }
}
```

### 6. Consultar usuarios (administrador)

Solo el administrador. Admite los filtros `rol`, `activo` y `q` (búsqueda por nombre, apellido o correo). Nunca devuelve contraseñas.

- **Método y URL:** `GET {{baseUrl}}/api/usuarios?rol=docente`
- **Token:** sí, `tokenAdmin`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenAdmin}}`

**Respuesta esperada: 200**

```json
[
  {
    "id_usuario": 9002,
    "nombre": "Laura",
    "apellido": "Docente",
    "email": "docente@prueba.tecnica7.local",
    "rol": "docente",
    "activo": 1,
    "creado_en": "2026-11-29 16:45:40"
  }
]
```

### 7. El estudiante NO puede consultar usuarios

Prueba de permisos: el servidor rechaza el pedido aunque el token sea válido.

- **Método y URL:** `GET {{baseUrl}}/api/usuarios`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 403**

```json
{
  "error": "No tenés permiso para hacer esto"
}
```

### 8. Crear materia

Solo el administrador. `docentes` es la lista de ids de los docentes que dictan la materia.

- **Método y URL:** `POST {{baseUrl}}/api/materias`
- **Token:** sí, `tokenAdmin`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenAdmin}}`
- **Guarda en variables:** `idMateria` ← `json.id_materia`

**Body (JSON):**

```json
{
  "nombre": "Taller de Programación",
  "descripcion": "Materia creada desde Thunder Client",
  "docentes": [
    {{idDocente}}
  ]
}
```

**Respuesta esperada: 201**

```json
{
  "id_materia": 9003,
  "nombre": "Taller de Programación",
  "descripcion": "Materia creada desde Thunder Client",
  "activa": 1
}
```

### 9. Crear cuestionario

Solo docentes, y solo en una materia que dictan. Nace en estado `borrador`. Fechas y duración son opcionales.

- **Método y URL:** `POST {{baseUrl}}/api/cuestionarios`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`
- **Guarda en variables:** `idCuestionario` ← `json.id_cuestionario`

**Body (JSON):**

```json
{
  "id_materia": {{idMateria}},
  "titulo": "Repaso de HTML y CSS",
  "descripcion": "Dos preguntas de práctica",
  "duracion_minutos": 15,
  "intentos_permitidos": 2
}
```

**Respuesta esperada: 201**

```json
{
  "id_cuestionario": 9002,
  "id_materia": 9003,
  "id_docente": 9002,
  "titulo": "Repaso de HTML y CSS",
  "descripcion": "Dos preguntas de práctica",
  "estado": "borrador",
  "fecha_apertura": null,
  "fecha_cierre": null,
  "duracion_minutos": 15,
  "intentos_permitidos": 2,
  "creado_en": "2026-11-29 13:46:31",
  "materia": "Taller de Programación",
  "docente": "Laura Docente"
}
```

### 10. Crear pregunta 1 (con sus opciones)

Las opciones (de 2 a 6) se cargan junto con la pregunta; exactamente una lleva `es_correcta: true`. Con 1 opción, con 7 o con 2 correctas responde 400. En este ejemplo se usan 4.

- **Método y URL:** `POST {{baseUrl}}/api/cuestionarios/{{idCuestionario}}/preguntas`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`
- **Guarda en variables:** `idPregunta1` ← `json.id_pregunta`

**Body (JSON):**

```json
{
  "enunciado": "¿Qué etiqueta crea un enlace?",
  "puntaje": 2,
  "opciones": [
    {
      "texto": "<a>",
      "es_correcta": true
    },
    {
      "texto": "<p>",
      "es_correcta": false
    },
    {
      "texto": "<div>",
      "es_correcta": false
    },
    {
      "texto": "<img>",
      "es_correcta": false
    }
  ]
}
```

**Respuesta esperada: 201**

```json
{
  "id_pregunta": 9006,
  "id_cuestionario": 9002,
  "enunciado": "¿Qué etiqueta crea un enlace?",
  "puntaje": 2,
  "orden": 1,
  "opciones": [
    {
      "id_opcion": 9505,
      "id_pregunta": 9006,
      "texto": "<a>",
      "es_correcta": 1,
      "orden": 1
    },
    {
      "id_opcion": 9506,
      "id_pregunta": 9006,
      "texto": "<p>",
      "es_correcta": 0,
      "orden": 2
    },
    "…"
  ]
}
```

### 11. Crear pregunta 2 (con sus opciones)

Segunda pregunta. El campo `orden` se asigna solo.

- **Método y URL:** `POST {{baseUrl}}/api/cuestionarios/{{idCuestionario}}/preguntas`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`
- **Guarda en variables:** `idPregunta2` ← `json.id_pregunta`

**Body (JSON):**

```json
{
  "enunciado": "¿Qué propiedad CSS cambia el color del texto?",
  "puntaje": 1,
  "opciones": [
    {
      "texto": "background",
      "es_correcta": false
    },
    {
      "texto": "color",
      "es_correcta": true
    },
    {
      "texto": "font-size",
      "es_correcta": false
    },
    {
      "texto": "margin",
      "es_correcta": false
    }
  ]
}
```

**Respuesta esperada: 201**

```json
{
  "id_pregunta": 9007,
  "id_cuestionario": 9002,
  "enunciado": "¿Qué propiedad CSS cambia el color del texto?",
  "puntaje": 1,
  "orden": 2,
  "opciones": [
    {
      "id_opcion": 9509,
      "id_pregunta": 9007,
      "texto": "background",
      "es_correcta": 0,
      "orden": 1
    },
    {
      "id_opcion": 9510,
      "id_pregunta": 9007,
      "texto": "color",
      "es_correcta": 1,
      "orden": 2
    },
    "…"
  ]
}
```

### 12. Editar una pregunta (y sus opciones)

Solo mientras el cuestionario está en borrador. Si se envían `opciones`, tienen que ser otra vez 4 con una sola correcta.

- **Método y URL:** `PUT {{baseUrl}}/api/preguntas/{{idPregunta2}}`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`

**Body (JSON):**

```json
{
  "enunciado": "¿Qué propiedad CSS cambia el color del texto de un elemento?",
  "puntaje": 1,
  "opciones": [
    {
      "texto": "background",
      "es_correcta": false
    },
    {
      "texto": "color",
      "es_correcta": true
    },
    {
      "texto": "font-size",
      "es_correcta": false
    },
    {
      "texto": "margin",
      "es_correcta": false
    }
  ]
}
```

**Respuesta esperada: 200**

```json
{
  "id_pregunta": 9007,
  "id_cuestionario": 9002,
  "enunciado": "¿Qué propiedad CSS cambia el color del texto de un elemento?",
  "puntaje": 1,
  "orden": 2,
  "opciones": [
    {
      "id_opcion": 9509,
      "id_pregunta": 9007,
      "texto": "background",
      "es_correcta": 0,
      "orden": 1
    },
    {
      "id_opcion": 9510,
      "id_pregunta": 9007,
      "texto": "color",
      "es_correcta": 1,
      "orden": 2
    },
    "…"
  ]
}
```

### 13. Publicar cuestionario

El servidor comprueba que haya preguntas y que cada una tenga de 2 a 6 opciones y 1 correcta. Si algo falta responde 422 con la lista de problemas. Después de publicar ya no se puede editar.

- **Método y URL:** `POST {{baseUrl}}/api/cuestionarios/{{idCuestionario}}/publicar`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`

**Respuesta esperada: 200**

```json
{
  "mensaje": "Cuestionario publicado: los estudiantes ya pueden verlo"
}
```

### 14. Evaluaciones disponibles (estudiante)

Lista los cuestionarios publicados con los intentos que ya usó el estudiante.

- **Método y URL:** `GET {{baseUrl}}/api/evaluaciones/disponibles`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 200**

```json
[
  {
    "id_cuestionario": 9001,
    "titulo": "Introducción a SQL (prueba)",
    "descripcion": "Cinco preguntas sobre las consultas básicas de SQL.",
    "materia": "Bases de Datos (prueba)",
    "docente": "Laura Docente",
    "fecha_apertura": null,
    "fecha_cierre": null,
    "duracion_minutos": 15,
    "intentos_permitidos": 2,
    "abierta": 1,
    "cantidad_preguntas": 5,
    "intentos_realizados": 0,
    "id_intento_en_curso": null,
    "mejor_nota": null
  },
  {
    "id_cuestionario": 9002,
    "titulo": "Repaso de HTML y CSS",
    "descripcion": "Dos preguntas de práctica",
    "materia": "Taller de Programación",
    "docente": "Laura Docente",
    "fecha_apertura": null,
    "fecha_cierre": null,
    "duracion_minutos": 15,
    "intentos_permitidos": 2,
    "abierta": 1,
    "cantidad_preguntas": 2,
    "intentos_realizados": 0,
    "id_intento_en_curso": null,
    "mejor_nota": null
  }
]
```

### 15. Iniciar intento

Crea el intento. Si ya había uno en curso lo devuelve (200). Si no quedan intentos responde 409.

- **Método y URL:** `POST {{baseUrl}}/api/evaluaciones/{{idCuestionario}}/iniciar`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`
- **Guarda en variables:** `idIntento` ← `json.id_intento`

**Respuesta esperada: 201**

```json
{
  "id_intento": 1,
  "reanudado": false
}
```

### 16. Ver el intento en curso

Devuelve las preguntas con sus opciones **sin** indicar cuál es la correcta, el tiempo restante y las respuestas ya guardadas.

- **Método y URL:** `GET {{baseUrl}}/api/intentos/{{idIntento}}`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`
- **Guarda en variables:** `idPreg1` ← `json.preguntas[0].id_pregunta`, `idOpcion1` ← `json.preguntas[0].opciones[0].id_opcion`, `idPreg2` ← `json.preguntas[1].id_pregunta`, `idOpcion2` ← `json.preguntas[1].opciones[0].id_opcion`

**Respuesta esperada: 200**

```json
{
  "id_intento": 1,
  "estado": "en_curso",
  "numero_intento": 1,
  "fecha_inicio": "2026-11-29 13:46:31",
  "fecha_entrega": null,
  "estudiante": "Lucía Fernández",
  "cuestionario": {
    "id_cuestionario": 9002,
    "titulo": "Repaso de HTML y CSS",
    "descripcion": "Dos preguntas de práctica",
    "materia": "Taller de Programación",
    "docente": "Laura Docente",
    "estado": "publicado",
    "duracion_minutos": 15,
    "intentos_permitidos": 2
  },
  "segundos_restantes": 900,
  "preguntas": [
    {
      "id_pregunta": 9006,
      "enunciado": "¿Qué etiqueta crea un enlace?",
      "puntaje": 2,
      "orden": 1,
      "opciones": [
        {
          "id_opcion": 9505,
          "texto": "<a>",
          "orden": 1
        },
        {
          "id_opcion": 9506,
          "texto": "<p>",
          "orden": 2
        },
        "…"
      ]
    },
    {
      "id_pregunta": 9007,
      "enunciado": "¿Qué propiedad CSS cambia el color del texto de un elemento?",
      "puntaje": 1,
      "orden": 2,
      "opciones": [
        {
          "id_opcion": 9509,
          "texto": "background",
          "orden": 1
        },
        {
          "id_opcion": 9510,
          "texto": "color",
          "orden": 2
        },
        "…"
      ]
    }
  ],
  "respuestas": {},
  "calificacion": null,
  "correctas_visibles": false
}
```

### 17. Guardar respuesta 1

Guarda (o cambia) la respuesta de una pregunta. También acepta `{ "respuestas": [ ... ] }` para varias a la vez, y `id_opcion: null` para borrarla.

- **Método y URL:** `PUT {{baseUrl}}/api/intentos/{{idIntento}}/respuestas`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Body (JSON):**

```json
{
  "id_pregunta": {{idPreg1}},
  "id_opcion": {{idOpcion1}}
}
```

**Respuesta esperada: 200**

```json
{
  "guardadas": 1
}
```

### 18. Guardar respuesta 2 (incorrecta a propósito)

Elegimos la primera opción de la pregunta 2, que no es la correcta.

- **Método y URL:** `PUT {{baseUrl}}/api/intentos/{{idIntento}}/respuestas`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Body (JSON):**

```json
{
  "id_pregunta": {{idPreg2}},
  "id_opcion": {{idOpcion2}}
}
```

**Respuesta esperada: 200**

```json
{
  "guardadas": 1
}
```

### 19. Entregar y corregir

La corrección se hace en el servidor con el procedimiento almacenado `corregir_intento`. No hay que enviar ninguna nota. Una segunda entrega responde 409. Acá: 2 de 3 puntos → nota 6,67.

- **Método y URL:** `POST {{baseUrl}}/api/intentos/{{idIntento}}/entregar`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 200**

```json
{
  "mensaje": "Examen entregado y corregido",
  "id_intento": 1,
  "calificacion": {
    "id_calificacion": 1,
    "id_intento": 1,
    "puntos_obtenidos": 2,
    "puntos_totales": 3,
    "porcentaje": 66.67,
    "nota": 6.67,
    "fecha_correccion": "2026-11-29 13:46:31"
  }
}
```

### 20. Entregar por segunda vez (rechazado)

Prueba de seguridad: no se puede entregar dos veces ni crear dos calificaciones.

- **Método y URL:** `POST {{baseUrl}}/api/intentos/{{idIntento}}/entregar`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 409**

```json
{
  "error": "Este examen ya fue entregado. No se puede entregar dos veces"
}
```

### 21. Mis calificaciones

El estudiante ve solo las suyas (historial completo).

- **Método y URL:** `GET {{baseUrl}}/api/mis-calificaciones`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 200**

```json
[
  {
    "id_calificacion": 1,
    "id_intento": 1,
    "materia": "Taller de Programación",
    "id_cuestionario": 9002,
    "cuestionario": "Repaso de HTML y CSS",
    "numero_intento": 1,
    "fecha_inicio": "2026-11-29 13:46:31",
    "fecha_entrega": "2026-11-29 13:46:31",
    "puntos_obtenidos": 2,
    "puntos_totales": 3,
    "porcentaje": 66.67,
    "nota": 6.67,
    "fecha_correccion": "2026-11-29 13:46:31",
    "observacion": null,
    "promedio_cuestionario": 6.67
  }
]
```

### 22. Detalle del intento corregido

Con el intento corregido devuelve la calificación. Las respuestas correctas se muestran solo cuando el estudiante usó todos sus intentos o el docente cerró el cuestionario (acá todavía le queda un intento, por eso no aparecen).

- **Método y URL:** `GET {{baseUrl}}/api/intentos/{{idIntento}}`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 200**

```json
{
  "id_intento": 1,
  "estado": "corregido",
  "numero_intento": 1,
  "fecha_inicio": "2026-11-29 13:46:31",
  "fecha_entrega": "2026-11-29 13:46:31",
  "estudiante": "Lucía Fernández",
  "cuestionario": {
    "id_cuestionario": 9002,
    "titulo": "Repaso de HTML y CSS",
    "descripcion": "Dos preguntas de práctica",
    "materia": "Taller de Programación",
    "docente": "Laura Docente",
    "estado": "publicado",
    "duracion_minutos": 15,
    "intentos_permitidos": 2
  },
  "segundos_restantes": null,
  "preguntas": [
    {
      "id_pregunta": 9006,
      "enunciado": "¿Qué etiqueta crea un enlace?",
      "puntaje": 2,
      "orden": 1,
      "opciones": [
        {
          "id_opcion": 9505,
          "texto": "<a>",
          "orden": 1
        },
        {
          "id_opcion": 9506,
          "texto": "<p>",
          "orden": 2
        },
        "…"
      ]
    },
    {
      "id_pregunta": 9007,
      "enunciado": "¿Qué propiedad CSS cambia el color del texto de un elemento?",
      "puntaje": 1,
      "orden": 2,
      "opciones": [
        {
          "id_opcion": 9509,
          "texto": "background",
          "orden": 1
        },
        {
          "id_opcion": 9510,
          "texto": "color",
          "orden": 2
        },
        "…"
      ]
    }
  ],
  "respuestas": {
    "9006": 9505,
    "9007": 9509
  },
  "calificacion": {
    "id_calificacion": 1,
    "puntos_obtenidos": 2,
    "puntos_totales": 3,
    "porcentaje": 66.67,
    "nota": 6.67,
    "fecha_correccion": "2026-11-29 13:46:31",
    "observacion": null
  },
  "correctas_visibles": false
}
```

### 23. Resultados del cuestionario (docente)

Solo el docente dueño del cuestionario o el administrador. Incluye resumen, calificaciones y estudiantes que no aprobaron.

- **Método y URL:** `GET {{baseUrl}}/api/resultados/{{idCuestionario}}`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`
- **Guarda en variables:** `idCalificacion` ← `json.calificaciones[0].id_calificacion`

**Respuesta esperada: 200**

```json
{
  "cuestionario": {
    "id_cuestionario": 9002,
    "titulo": "Repaso de HTML y CSS",
    "materia": "Taller de Programación",
    "docente": "Laura Docente",
    "estado": "publicado",
    "intentos_permitidos": 2
  },
  "resumen": {
    "entregas": 1,
    "estudiantes": 1,
    "nota_promedio": 6.67,
    "nota_maxima": 6.67,
    "nota_minima": 6.67,
    "aprobados": 1,
    "desaprobados": 0,
    "en_curso": 0
  },
  "calificaciones": [
    {
      "id_calificacion": 1,
      "id_intento": 1,
      "id_estudiante": 9007,
      "estudiante_nombre": "Lucía",
      "estudiante_apellido": "Fernández",
      "estudiante_email": "lucia.fernandez@ejemplo.com",
      "numero_intento": 1,
      "fecha_entrega": "2026-11-29 13:46:31",
      "puntos_obtenidos": 2,
      "puntos_totales": 3,
      "porcentaje": 66.67,
      "nota": 6.67,
      "observacion": null
    }
  ],
  "en_riesgo": []
}
```

### 24. Resultados del cuestionario (estudiante, rechazado)

Un estudiante no puede ver los resultados privados de otros.

- **Método y URL:** `GET {{baseUrl}}/api/resultados/{{idCuestionario}}`
- **Token:** sí, `tokenEstudiante`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenEstudiante}}`

**Respuesta esperada: 403**

```json
{
  "error": "No tenés permiso para hacer esto"
}
```

### 25. Ajustar una nota (docente)

Si cambia la nota, la observación es obligatoria. El trigger de MySQL registra el cambio en la auditoría.

- **Método y URL:** `PUT {{baseUrl}}/api/calificaciones/{{idCalificacion}}`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`

**Body (JSON):**

```json
{
  "nota": 7,
  "observacion": "Se sumó medio punto por el desarrollo de la pregunta 2"
}
```

**Respuesta esperada: 200**

```json
{
  "id_calificacion": 1,
  "id_intento": 1,
  "puntos_obtenidos": 2,
  "puntos_totales": 3,
  "porcentaje": 66.67,
  "nota": 7,
  "fecha_correccion": "2026-11-29 13:46:31",
  "observacion": "Se sumó medio punto por el desarrollo de la pregunta 2"
}
```

### 26. Auditoría de cambios de notas (administrador)

Solo el administrador.

- **Método y URL:** `GET {{baseUrl}}/api/auditoria`
- **Token:** sí, `tokenAdmin`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenAdmin}}`

**Respuesta esperada: 200**

```json
[
  {
    "id_auditoria": 1,
    "id_calificacion": 1,
    "nota_anterior": 6.67,
    "nota_nueva": 7,
    "observacion_anterior": null,
    "observacion_nueva": "Se sumó medio punto por el desarrollo de la pregunta 2",
    "modificado_en": "2026-11-29 13:46:31",
    "modificado_por": "Laura Docente",
    "estudiante": "Fernández, Lucía",
    "cuestionario": "Repaso de HTML y CSS"
  }
]
```

### 27. Cerrar cuestionario

Nadie puede empezar nuevos intentos. Los exámenes en curso se entregan y corrigen automáticamente.

- **Método y URL:** `POST {{baseUrl}}/api/cuestionarios/{{idCuestionario}}/cerrar`
- **Token:** sí, `tokenDocente`
- **Headers:** `Content-Type: application/json`, `Authorization: Bearer {{tokenDocente}}`

**Respuesta esperada: 200**

```json
{
  "mensaje": "Cuestionario cerrado",
  "entregas_automaticas": 0
}
```

## Errores frecuentes

| Código | Significa |
|---|---|
| 400 | Datos inválidos (falta un campo, 3 opciones en vez de 4, contraseña débil...) |
| 401 | Falta el token, está vencido o la cuenta está desactivada |
| 403 | Tu rol no puede hacer eso, o el recurso es de otro docente/estudiante |
| 404 | El recurso no existe |
| 409 | Conflicto de estado: ya entregado, sin intentos, cuestionario ya publicado... |
| 422 | No se puede publicar: el cuerpo trae la lista de lo que falta (`detalle`) |
| 429 | Demasiados intentos de login fallidos: esperar unos minutos |
