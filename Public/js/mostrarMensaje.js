// Muestra un aviso arriba de la pantalla y lo oculta solo.
// tipo: 'ok' (verde), 'error' (rojo) o vacío (neutro).
let temporizadorMensaje;
const mostrarMensaje = (texto, tipo = '') => {
    let caja = document.querySelector('#mensaje');
    if (!caja) {
        caja = document.createElement('div');
        caja.id = 'mensaje';
        caja.setAttribute('role', 'status');
        caja.setAttribute('aria-live', 'polite');
        document.body.appendChild(caja);
    }
    caja.textContent = texto;
    caja.className = tipo;
    caja.hidden = false;
    clearTimeout(temporizadorMensaje);
    temporizadorMensaje = setTimeout(() => { caja.hidden = true; }, tipo === 'error' ? 6000 : 3500);
};
