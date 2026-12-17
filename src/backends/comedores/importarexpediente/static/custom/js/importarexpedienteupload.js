document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('csv-upload-form');
    const btn = document.getElementById('csv-upload-btn');
    if (!form || !btn) return;

    // La principal asociada y el motivo solo aplican a los complementarios.
    const tipo = document.getElementById('id_tipo_lote');
    const soloComplementario = ['div_id_lote_principal', 'div_id_motivo_complementario']
        .map(function (id) { return document.getElementById(id); })
        .filter(Boolean);
    function actualizarCampos() {
        const esComplementario = tipo && tipo.value === 'complementario';
        soloComplementario.forEach(function (campo) {
            campo.hidden = !esComplementario;
        });
    }
    if (tipo) {
        tipo.addEventListener('change', actualizarCampos);
        actualizarCampos();
    }

    form.addEventListener('submit', function () {
        // Evitar múltiples envíos mientras se procesa
        btn.disabled = true;
        btn.classList.add('disabled');
        btn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Procesando…';
    });
});
