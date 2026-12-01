// Arma la planilla de notas como archivo de Excel (.xlsx) con formato:
// encabezado azul, filas alternadas, filtros, columnas del ancho justo, encabezado fijo y notas bajas en rojo.
import ExcelJS from 'exceljs';

const FILA_TABLA = 4;   // filas 1 y 2: título; la tabla empieza en la 4

// Ancho de columna según el texto más largo (en caracteres), con un mínimo y un máximo.
const ancho = (textos, { min = 8, max = 40 } = {}) =>
  Math.min(max, Math.max(min, ...textos.map((t) => String(t ?? '').length + 2)));

// Excel no acepta dos columnas de tabla con el mismo nombre.
const sinRepetir = (nombres) => {
  const vistos = new Map();
  return nombres.map((n) => {
    const base = String(n).trim() || 'Columna';
    const veces = (vistos.get(base) || 0) + 1;
    vistos.set(base, veces);
    return veces === 1 ? base : `${base} (${veces})`;
  });
};

const TIPO = { examen: 'examen', tarea: 'tarea', manual: 'a mano' };

export const planillaExcel = async (p) => {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Aula de Evaluaciones – Técnica 7';
  libro.created = new Date();
  const hoja = libro.addWorksheet('Notas', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });

  // La columna "Curso" solo hace falta si la materia junta varias burbujas (o es general).
  const conCurso = p.materia.cursos.length !== 1;
  const fijas = ['Apellido', 'Nombre', ...(conCurso ? ['Curso'] : []), 'Correo'];
  const notas = p.columnas.map((c) => `${c.titulo} (${TIPO[c.tipo] || c.tipo})`);
  const encabezados = sinRepetir([...fijas, ...notas, 'Promedio', 'Nota final', 'Comentario']);
  const filas = p.estudiantes.map((e) => [
    e.apellido, e.nombre, ...(conCurso ? [e.curso] : []), e.email,
    ...p.columnas.map((c) => e.notas[c.clave] ?? null),
    e.promedio ?? null, e.final?.nota ?? null, e.final?.comentario ?? null
  ]);

  // Título
  hoja.getCell('A1').value = `Planilla de notas – ${p.materia.nombre}`;
  hoja.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF1F3864' } };
  const fecha = new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  hoja.getCell('A2').value = `${p.materia.curso} · Descargada el ${fecha}`;
  hoja.getCell('A2').font = { italic: true, color: { argb: 'FF595959' } };

  if (!filas.length) {
    hoja.getCell(`A${FILA_TABLA}`).value = 'Esta materia todavía no tiene estudiantes.';
    return libro.xlsx.writeBuffer();
  }

  hoja.getRow(FILA_TABLA).values = encabezados;
  filas.forEach((f, i) => { hoja.getRow(FILA_TABLA + 1 + i).values = f; });

  const primeraNota = fijas.length + 1;                 // número de columna (empieza en 1)
  const ultimaNota = fijas.length + notas.length + 2;   // incluye Promedio y Nota final
  const ultimaFila = FILA_TABLA + filas.length;

  // Anchos: los nombres y el correo según su contenido; las notas, angostas con el título en varias líneas.
  encabezados.forEach((titulo, i) => {
    const col = hoja.getColumn(i + 1);
    const valores = filas.map((f) => f[i]);
    if (i + 1 >= primeraNota && i + 1 <= ultimaNota) {
      col.width = Math.max(11, Math.min(18, Math.ceil(titulo.length / 2) + 2));
      col.alignment = { horizontal: 'center', vertical: 'middle' };
    } else {
      col.width = ancho([titulo, ...valores], { max: titulo === 'Comentario' ? 50 : 40 });
      col.alignment = { vertical: 'middle', wrapText: titulo === 'Comentario' };
    }
  });

  // Encabezado: azul oscuro con letra blanca, en varias líneas para que entren los títulos largos.
  const encabezado = hoja.getRow(FILA_TABLA);
  encabezado.height = 45;
  encabezado.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    celda.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    celda.border = { bottom: { style: 'medium', color: { argb: 'FF1F4E79' } } };
  });
  const lineaFina = { style: 'thin', color: { argb: 'FFBFBFBF' } };
  for (let f = FILA_TABLA + 1; f <= ultimaFila; f++) {
    hoja.getRow(f).height = 18;
    for (let c = 1; c <= encabezados.length; c++) {
      hoja.getCell(f, c).border = { top: lineaFina, bottom: lineaFina, left: lineaFina, right: lineaFina };
    }
  }

  // Promedio y nota final en negrita.
  for (let f = FILA_TABLA + 1; f <= ultimaFila; f++) {
    hoja.getCell(f, ultimaNota - 1).font = { bold: true };
    hoja.getCell(f, ultimaNota).font = { bold: true };
  }

  const ultimaColumna = hoja.getCell(FILA_TABLA, encabezados.length).address.replace(/\d+$/, '');
  const tabla = `A${FILA_TABLA + 1}:${ultimaColumna}${ultimaFila}`;

  // Notas menores a 6 en rojo (las celdas vacías no cuentan). Va antes que las filas alternadas porque
  // LibreOffice aplica solo la primera regla que se cumple: por eso la primera también lleva el celeste.
  const desde = hoja.getCell(FILA_TABLA + 1, primeraNota).address;
  const hasta = hoja.getCell(ultimaFila, ultimaNota).address;
  const filaPar = `MOD(SUBTOTAL(3,$A$${FILA_TABLA + 1}:$A${FILA_TABLA + 1}),2)=0`;
  const notaBaja = `AND(ISNUMBER(${desde}),${desde}<6)`;
  const rojo = { color: { argb: 'FFC00000' }, bold: true };
  const celeste = { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDDEBF7' } };
  hoja.addConditionalFormatting({
    ref: `${desde}:${hasta}`,
    rules: [
      { type: 'expression', priority: 1, formulae: [`AND(${notaBaja},${filaPar})`], style: { font: rojo, fill: celeste } },
      { type: 'expression', priority: 2, formulae: [notaBaja], style: { font: rojo } }
    ]
  });

  // Filas alternadas (una celeste y una blanca). Se calcula con las filas visibles, así el patrón
  // se mantiene aunque se ordene o se filtre. Funciona en Excel, LibreOffice y Google Sheets.
  hoja.addConditionalFormatting({
    ref: tabla,
    rules: [{
      type: 'expression',
      priority: 3,
      formulae: [filaPar],
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDDEBF7' } } }
    }]
  });

  // Flechas de filtro en el encabezado, para buscar u ordenar estudiantes.
  hoja.autoFilter = `A${FILA_TABLA}:${ultimaColumna}${ultimaFila}`;

  // Encabezado y nombres fijos al desplazarse.
  hoja.views = [{ state: 'frozen', xSplit: 2, ySplit: FILA_TABLA }];
  return libro.xlsx.writeBuffer();
};
