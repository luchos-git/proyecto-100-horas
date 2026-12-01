// selectorFechas.js: elegir desde cuándo y hasta cuándo se puede rendir un cuestionario.
// Usa listas con el nombre del mes (y no el calendario del navegador, que según el idioma de la
// computadora muestra mes/día o día/mes y confunde). Debajo muestra en palabras lo que se eligió.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const dos = (n) => String(n).padStart(2, '0');

// "2026-12-03 13:30:00" (como viene de la API) -> Date en hora local
const deTextoAFecha = (texto) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(texto || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
};
// Date -> "2026-12-03T13:30" (lo que espera la API)
const deFechaATexto = (f) => (f ? `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}` : null);
// Date -> "miércoles 3 de diciembre de 2026 a las 13:30"
const fechaEnPalabras = (f) => `${DIAS_SEMANA[f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]} de ${f.getFullYear()} a las ${dos(f.getHours())}:${dos(f.getMinutes())}`;
const duracionEnPalabras = (minutos) => {
    const d = Math.floor(minutos / 1440), h = Math.floor((minutos % 1440) / 60), m = minutos % 60;
    const partes = [];
    if (d) partes.push(`${d} ${d === 1 ? 'día' : 'días'}`);
    if (h) partes.push(`${h} ${h === 1 ? 'hora' : 'horas'}`);
    if (m) partes.push(`${m} ${m === 1 ? 'minuto' : 'minutos'}`);
    return partes.length > 1 ? partes.slice(0, -1).join(', ') + ' y ' + partes.at(-1) : partes[0] || '0 minutos';
};
// Ahora, redondeado a los próximos 5 minutos.
const proximosCincoMinutos = () => {
    const f = new Date();
    f.setSeconds(0, 0);
    f.setMinutes(Math.ceil((f.getMinutes() + 1) / 5) * 5);
    return f;
};

const MINUTOS = [...Array(12).keys()].map((i) => i * 5).concat(59);

const htmlSelector = (lado) => `
    <div class="selector-fecha" data-lado="${lado}" hidden>
        <div class="campo"><label for="${lado}-dia">Día</label><select id="${lado}-dia" data-parte="dia"></select></div>
        <div class="campo"><label for="${lado}-mes">Mes</label><select id="${lado}-mes" data-parte="mes">${MESES.map((m, i) => `<option value="${i}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></div>
        <div class="campo"><label for="${lado}-anio">Año</label><select id="${lado}-anio" data-parte="anio"></select></div>
        <div class="campo campo-hora"><label for="${lado}-hora">Hora</label>
            <div class="hora-min">
                <select id="${lado}-hora" data-parte="hora" aria-label="Hora">${[...Array(24).keys()].map((h) => `<option value="${h}">${dos(h)}</option>`).join('')}</select>
                <span aria-hidden="true">:</span>
                <select id="${lado}-min" data-parte="min" aria-label="Minutos">${MINUTOS.map((m) => `<option value="${m}">${dos(m)}</option>`).join('')}</select>
            </div>
        </div>
    </div>`;

// Devuelve el HTML del bloque. Después de abrir el modal hay que llamar a activarSelectorFechas(form, c).
// Con { soloHasta: true } solo se elige el cierre (para la fecha límite de una tarea).
const htmlBloqueFechas = ({ soloHasta = false, titulo = '¿Cuándo pueden rendirlo los estudiantes?' } = {}) => `
    <fieldset class="bloque-fechas" data-verbo="${soloHasta ? 'entregarla' : 'rendirlo'}">
        <legend>${titulo}</legend>
        <div class="tramo" ${soloHasta ? 'hidden' : ''}>
            <p class="tramo-titulo">Desde</p>
            <label class="eleccion"><input type="radio" name="modo_desde" value="publicar" checked> Apenas lo publique</label>
            <label class="eleccion"><input type="radio" name="modo_desde" value="fecha"> Desde un día y hora que elijo</label>
            ${htmlSelector('desde')}
        </div>
        <div class="tramo">
            <p class="tramo-titulo" ${soloHasta ? 'hidden' : ''}>Hasta</p>
            <label class="eleccion"><input type="radio" name="modo_hasta" value="sin" checked> Sin fecha límite (queda abierto hasta que yo lo cierre)</label>
            <label class="eleccion"><input type="radio" name="modo_hasta" value="fecha"> Hasta un día y hora que elijo</label>
            ${htmlSelector('hasta')}
            <div class="atajos" hidden>
                <span>Atajos:</span>
                <button type="button" class="btn btn-sec btn-chico" data-atajo="60">1 hora</button>
                <button type="button" class="btn btn-sec btn-chico" data-atajo="120">2 horas</button>
                <button type="button" class="btn btn-sec btn-chico" data-atajo="fin-dia">Hasta el final del día</button>
                <button type="button" class="btn btn-sec btn-chico" data-atajo="10080">1 semana</button>
            </div>
        </div>
        <p class="resumen-fechas" aria-live="polite"></p>
    </fieldset>`;

const activarSelectorFechas = (form, c = null) => {
    const bloque = form.querySelector('.bloque-fechas');
    const selector = (lado) => bloque.querySelector(`.selector-fecha[data-lado="${lado}"]`);
    const parte = (lado, nombre) => selector(lado).querySelector(`[data-parte="${nombre}"]`);
    const modo = (lado) => form.elements[`modo_${lado}`].value;

    // Llena los días según el mes y el año (para no ofrecer un 31 de febrero).
    const llenarDias = (lado, diaElegido) => {
        const anio = +parte(lado, 'anio').value, mes = +parte(lado, 'mes').value;
        const cantidad = new Date(anio, mes + 1, 0).getDate();
        const dia = Math.min(diaElegido ?? +parte(lado, 'dia').value ?? 1, cantidad) || 1;
        parte(lado, 'dia').innerHTML = [...Array(cantidad).keys()].map((i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
        parte(lado, 'dia').value = dia;
    };
    const llenarAnios = (lado, anioExtra) => {
        const actual = new Date().getFullYear();
        const anios = [...new Set([actual, actual + 1, anioExtra].filter(Boolean))].sort();
        parte(lado, 'anio').innerHTML = anios.map((a) => `<option value="${a}">${a}</option>`).join('');
    };
    const poner = (lado, f) => {
        llenarAnios(lado, f.getFullYear());
        parte(lado, 'anio').value = f.getFullYear();
        parte(lado, 'mes').value = f.getMonth();
        llenarDias(lado, f.getDate());
        parte(lado, 'hora').value = f.getHours();
        const min = parte(lado, 'min');
        if (![...min.options].some((o) => +o.value === f.getMinutes())) {
            min.insertAdjacentHTML('beforeend', `<option value="${f.getMinutes()}">${dos(f.getMinutes())}</option>`);
        }
        min.value = f.getMinutes();
    };
    const leer = (lado) => {
        if (modo(lado) !== 'fecha') return null;
        return new Date(+parte(lado, 'anio').value, +parte(lado, 'mes').value, +parte(lado, 'dia').value, +parte(lado, 'hora').value, +parte(lado, 'min').value);
    };
    // Desde dónde cuentan los atajos: la apertura elegida, o ahora.
    const base = () => leer('desde') || proximosCincoMinutos();

    // Revisa lo elegido y lo explica en palabras. Devuelve el error (o null).
    const revisar = () => {
        const desde = leer('desde'), hasta = leer('hasta'), ahora = new Date();
        const resumen = bloque.querySelector('.resumen-fechas');
        let error = null, nota = '';
        if (hasta && hasta <= ahora) error = `La fecha de cierre ya pasó: elegiste el ${fechaEnPalabras(hasta)} y ahora es ${fechaEnPalabras(ahora)}.`;
        else if (desde && hasta && hasta <= desde) error = 'El cierre tiene que ser después de la apertura.';
        if (error) {
            resumen.className = 'resumen-fechas con-error';
            resumen.textContent = error;
            return error;
        }
        const verbo = bloque.dataset.verbo;
        const textoDesde = desde ? `desde el ${fechaEnPalabras(desde)}` : (verbo === 'entregarla' ? 'desde que la publiques' : 'desde que lo publiques');
        const textoHasta = hasta ? `hasta el ${fechaEnPalabras(hasta)}` : `sin fecha límite (hasta que ${verbo === 'entregarla' ? 'la' : 'lo'} cierres vos)`;
        if (desde && hasta) nota = ` Van a tener ${duracionEnPalabras(Math.round((hasta - desde) / 60000))} para entrar.`;
        else if (!desde && hasta) nota = ` Si ${verbo === 'entregarla' ? 'la' : 'lo'} publicás ahora, van a tener ${duracionEnPalabras(Math.round((hasta - ahora) / 60000))}.`;
        if (desde && desde <= ahora) nota += ' (La apertura elegida ya pasó: va a estar disponible apenas lo publiques.)';
        resumen.className = 'resumen-fechas';
        resumen.textContent = `Los estudiantes van a poder ${verbo} ${textoDesde} ${textoHasta}.${nota}`;
        return null;
    };

    const mostrar = () => {
        selector('desde').hidden = modo('desde') !== 'fecha';
        selector('hasta').hidden = modo('hasta') !== 'fecha';
        bloque.querySelector('.atajos').hidden = modo('hasta') !== 'fecha';
        revisar();
    };

    // Valores iniciales (al editar) o sugeridos.
    const apertura = deTextoAFecha(c?.fecha_apertura), cierre = deTextoAFecha(c?.fecha_cierre);
    poner('desde', apertura || proximosCincoMinutos());
    poner('hasta', cierre || new Date(base().getTime() + 60 * 60000));
    if (apertura) form.elements.modo_desde.value = 'fecha';
    if (cierre) form.elements.modo_hasta.value = 'fecha';

    bloque.addEventListener('change', (e) => {
        const lado = e.target.closest('.selector-fecha')?.dataset.lado;
        if (lado && ['mes', 'anio'].includes(e.target.dataset.parte)) llenarDias(lado);
        // Al activar el cierre por primera vez, lo sugerimos una hora después de la apertura.
        if (e.target.name === 'modo_hasta' && modo('hasta') === 'fecha' && !cierre && leer('hasta') <= base()) {
            poner('hasta', new Date(base().getTime() + 60 * 60000));
        }
        mostrar();
    });
    bloque.addEventListener('click', (e) => {
        const atajo = e.target.closest('[data-atajo]')?.dataset.atajo;
        if (!atajo) return;
        const b = base();
        if (atajo === 'fin-dia') poner('hasta', new Date(b.getFullYear(), b.getMonth(), b.getDate(), 23, 59));
        else poner('hasta', new Date(b.getTime() + Number(atajo) * 60000));
        mostrar();
    });
    mostrar();

    // Lo que usa el formulario al guardar.
    return {
        valores: () => ({ fecha_apertura: deFechaATexto(leer('desde')), fecha_cierre: deFechaATexto(leer('hasta')) }),
        error: revisar
    };
};

Object.assign(window, { htmlBloqueFechas, activarSelectorFechas, deTextoAFecha, fechaEnPalabras });
