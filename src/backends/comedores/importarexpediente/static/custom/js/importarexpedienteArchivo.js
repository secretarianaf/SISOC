// Zona de subida: solo presentación. Muestra el nombre del archivo elegido o soltado
// y resalta la zona mientras se arrastra; el input sigue siendo el del formulario.
document.addEventListener('DOMContentLoaded', function () {
    const zona = document.getElementById('exp-drop');
    const texto = document.getElementById('exp-drop-texto');
    const input = zona ? zona.querySelector('input[type="file"]') : null;
    if (!zona || !texto || !input) return;

    const textoInicial = texto.innerHTML;
    function mostrarArchivo() {
        const archivo = input.files && input.files[0];
        zona.classList.toggle('is-ready', Boolean(archivo));
        if (archivo) {
            texto.textContent = archivo.name + ' (' + Math.max(1, Math.round(archivo.size / 1024)) + ' KB)';
        } else {
            texto.innerHTML = textoInicial;
        }
    }
    input.addEventListener('change', mostrarArchivo);
    ['dragenter', 'dragover'].forEach(function (evento) {
        input.addEventListener(evento, function () { zona.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (evento) {
        input.addEventListener(evento, function () { zona.classList.remove('is-over'); });
    });
});
