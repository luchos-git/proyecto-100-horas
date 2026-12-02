// tema.js: modo oscuro y tamaño de letra. Se carga en el <head> de cada página para que no "parpadee" al abrir.
// - Tema: si la persona no eligió, se usa el del celular o la computadora (claro u oscuro) y cambia si lo cambia el sistema.
// - Letra: "Normal" respeta el tamaño de letra configurado en el celular o el navegador; "Grande" y "Muy grande" lo agrandan.
(function () {
    var raiz = document.documentElement;
    var oscuroDelSistema = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var leer = function (clave) { try { return localStorage.getItem(clave); } catch (e) { return null; } };
    var guardar = function (clave, valor) { try { localStorage.setItem(clave, valor); } catch (e) { /* sin almacenamiento: dura hasta cerrar la página */ } };

    var aplicarTema = function () {
        raiz.dataset.tema = leer('tema') || (oscuroDelSistema && oscuroDelSistema.matches ? 'oscuro' : 'claro');
    };
    var aplicarLetra = function () {
        var letra = leer('letra');
        if (letra && letra !== 'normal') raiz.dataset.letra = letra; else delete raiz.dataset.letra;
    };
    aplicarTema();
    aplicarLetra();
    if (oscuroDelSistema && oscuroDelSistema.addEventListener) oscuroDelSistema.addEventListener('change', aplicarTema);

    var TAMANIOS = ['normal', 'grande', 'muy-grande'];
    var NOMBRES = { normal: 'Normal', grande: 'Grande', 'muy-grande': 'Muy grande' };

    window.Accesibilidad = {
        oscuro: function () { return raiz.dataset.tema === 'oscuro'; },
        cambiarTema: function () {
            guardar('tema', raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro');
            aplicarTema();
            return raiz.dataset.tema;
        },
        letra: function () { return raiz.dataset.letra || 'normal'; },
        nombreLetra: function (t) { return NOMBRES[t || raiz.dataset.letra || 'normal']; },
        // Normal → Grande → Muy grande → Normal
        cambiarLetra: function () {
            var actual = TAMANIOS.indexOf(raiz.dataset.letra || 'normal');
            var nueva = TAMANIOS[(actual + 1) % TAMANIOS.length];
            guardar('letra', nueva);
            aplicarLetra();
            return nueva;
        }
    };
})();
