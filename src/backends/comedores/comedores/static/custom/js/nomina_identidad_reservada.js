// Nómina: guarda la cantidad de personas con identidad reservada (#2917).
(function () {
    const modal = document.getElementById('identidadReservadaModal');
    const form = document.getElementById('identidadReservadaForm');
    if (!modal || !form) return;

    const cantidad = document.getElementById('identidadReservadaCantidad');
    const mensaje = document.getElementById('identidadReservadaMensaje');
    const guardar = form.querySelector('[type="submit"]');
    const csrfInput = document.querySelector('[name=csrfmiddlewaretoken]');

    function mostrarError(texto) {
        mensaje.textContent = texto;
        mensaje.classList.toggle('d-none', !texto);
    }

    modal.addEventListener('show.bs.modal', function () {
        form.reset();
        mostrarError('');
    });
    modal.addEventListener('shown.bs.modal', function () { cantidad.focus(); });

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (guardar.disabled) return;
        // Un número inválido llega vacío al servidor y se guardaría como 0.
        if (cantidad.validity.badInput) {
            mostrarError('Ingresá un número entero.');
            return;
        }
        guardar.disabled = true;
        fetch(form.action, {
            method: 'POST',
            headers: {
                'X-CSRFToken': csrfInput ? csrfInput.value : '',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ personas_identidad_reservada: cantidad.value }).toString(),
        })
            .then(function (r) { return r.json(); })
            .then(function (data) {
                if (data.success) {
                    window.location.reload();
                    return;
                }
                mostrarError(data.message || 'No se pudo guardar.');
                guardar.disabled = false;
            })
            .catch(function () {
                mostrarError('No se pudo guardar. Intentá nuevamente.');
                guardar.disabled = false;
            });
    });
})();
