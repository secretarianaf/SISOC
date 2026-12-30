// El detalle ya se abrió: confirmar solo los IDs entregados con la página.
(() => {
    const ids = document.getElementById("novedades-pendientes");
    const url = document.querySelector('meta[name="leer-novedades-url"]')?.content;
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content;
    if (!ids || !url || !csrf) return;
    fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({ ids: JSON.parse(ids.textContent) }),
    }).catch(() => {
        // Si no se registró la lectura, se conserva el aviso.
    });
})();
