document.addEventListener("DOMContentLoaded", function () {
    const feedback = document.getElementById("revision-feedback");
    const selectoresEstado = document.querySelectorAll(".js-documento-estado");

    const escapeHtml = function (value) {
        const container = document.createElement("div");
        container.textContent = value || "";
        return container.innerHTML;
    };

    const showFeedback = function (message, kind) {
        if (!feedback) {
            return;
        }
        feedback.textContent = message;
        feedback.className = "alert mb-3";
        feedback.classList.add(kind === "error" ? "alert-danger" : "alert-success");
    };

    const setSubmitterLoading = function (submitter, isLoading) {
        if (!submitter) {
            return;
        }

        submitter.disabled = isLoading;
        const idle = submitter.querySelector(".js-submit-idle");
        const spinner = submitter.querySelector(".js-submit-spinner");

        if (idle) {
            idle.classList.toggle("d-none", isLoading);
        }
        if (spinner) {
            spinner.classList.toggle("d-none", !isLoading);
        }
    };

    // Misma correspondencia que el template para el badge de la columna Estado.
    const renderEstadoDocumento = function (documentoId, estado, etiqueta) {
        const celda = document.getElementById("estado-cell-" + documentoId);
        if (!celda || !etiqueta) {
            return;
        }
        let badgeClass = "pendiente";
        if (estado === "validado") {
            badgeClass = "validado";
        } else if (estado === "subsanar") {
            badgeClass = "no-validado";
        }
        celda.innerHTML =
            '<span class="badge-validacion ' +
            badgeClass +
            '">' +
            escapeHtml(etiqueta) +
            "</span>";
    };

    // Muestra la observación guardada sobre el editor, como al cargar la página.
    const renderObservacionGuardada = function (documentoId, observaciones) {
        const existente = document.getElementById(
            "observaciones-display-" + documentoId
        );
        if (!observaciones) {
            if (existente) {
                existente.remove();
            }
            return;
        }
        let display = existente;
        if (!display) {
            const fila = document.getElementById("observaciones-row-" + documentoId);
            const celda = fila ? fila.querySelector("td") : null;
            if (!celda) {
                return;
            }
            display = document.createElement("div");
            display.className = "ps-3";
            display.id = "observaciones-display-" + documentoId;
            celda.insertBefore(display, celda.firstChild);
        }
        display.innerHTML =
            "<strong>Observaciones:</strong> " + escapeHtml(observaciones);
    };

    selectoresEstado.forEach(function (selector) {
        const documentoId = selector.dataset.documentoId;
        const form = document.getElementById("revision-documento-" + documentoId);
        const observacionesInput = document.getElementById(
            "observaciones-" + documentoId
        );
        const observacionesRow = document.getElementById(
            "observaciones-row-" + documentoId
        );
        const botonGuardar = document.getElementById(
            "guardar-revision-inline-" + documentoId
        );
        const botonGuardarObservaciones = document.getElementById(
            "guardar-revision-observaciones-" + documentoId
        );

        const actualizarFilaRevision = function () {
            const estadoSeleccionado = selector.value;
            const mostrarObservaciones = estadoSeleccionado === "subsanar";
            const mostrarGuardarInline = estadoSeleccionado === "validado";
            const mostrarGuardarObservaciones = estadoSeleccionado === "subsanar";

            if (observacionesInput) {
                observacionesInput.required = mostrarObservaciones;
                if (!mostrarObservaciones) {
                    observacionesInput.value = "";
                }
            }

            if (observacionesRow) {
                const observacionPrevia = document.getElementById(
                    "observaciones-display-" + documentoId
                );
                observacionesRow.classList.toggle(
                    "d-none", !mostrarObservaciones && !observacionPrevia
                );
                if (observacionesInput) {
                    observacionesInput.parentElement.classList.toggle(
                        "d-none", !mostrarObservaciones
                    );
                }
            }

            if (botonGuardar) {
                botonGuardar.classList.toggle("d-none", !mostrarGuardarInline);
            }

            if (botonGuardarObservaciones) {
                botonGuardarObservaciones.classList.toggle(
                    "d-none",
                    !mostrarGuardarObservaciones
                );
            }
        };

        selector.addEventListener("change", actualizarFilaRevision);
        actualizarFilaRevision();

        if (!form) {
            return;
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();

            const estadoSeleccionado = selector.value;
            const formData = new FormData(form);
            formData.set("estado", estadoSeleccionado);
            formData.set(
                "observaciones",
                observacionesInput ? observacionesInput.value.trim() : ""
            );

            const submitter =
                event.submitter && event.submitter.form === form
                    ? event.submitter
                    : null;

            setSubmitterLoading(submitter, true);

            fetch(window.location.href, {
                method: "POST",
                headers: {
                    "X-Requested-With": "XMLHttpRequest",
                },
                body: formData,
            })
                .then(function (response) {
                    return response.json().then(function (data) {
                        if (!response.ok) {
                            throw new Error(
                                data.message || "No se pudo actualizar el documento."
                            );
                        }
                        return data;
                    });
                })
                .then(function (data) {
                    // La selección queda como borrador editable hasta finalizar:
                    // se actualiza la fila sin recargar la página.
                    const documento = (data && data.documento) || {};
                    const estadoGuardado =
                        documento.estado_visual || estadoSeleccionado;
                    const observacionesGuardadas =
                        estadoGuardado === "subsanar"
                            ? documento.observaciones || ""
                            : "";
                    selector.dataset.estadoGuardado = estadoGuardado;
                    if (observacionesInput) {
                        observacionesInput.value = observacionesGuardadas;
                        observacionesInput.dataset.observacionesGuardadas =
                            observacionesGuardadas;
                    }
                    renderEstadoDocumento(
                        documentoId,
                        estadoGuardado,
                        documento.estado_visual_display
                    );
                    renderObservacionGuardada(documentoId, observacionesGuardadas);
                    actualizarFilaRevision();
                    showFeedback(
                        (data && data.message) || "Selección guardada.",
                        "success"
                    );
                })
                .catch(function (error) {
                    showFeedback(error.message, "error");
                })
                .finally(function () {
                    setSubmitterLoading(submitter, false);
                });
        });
    });

    document
        .querySelectorAll(".js-solicitud-faltante-form")
        .forEach(function (form) {
            form.addEventListener("submit", function (event) {
                event.preventDefault();

                const categoria = form.dataset.categoria;
                const submitter = event.submitter || form.querySelector("button[type='submit']");
                const input = form.querySelector("[name='observaciones_faltante']");
                const formData = new FormData(form);

                setSubmitterLoading(submitter, true);
                fetch(window.location.href, {
                    method: "POST",
                    headers: {
                        "X-Requested-With": "XMLHttpRequest",
                    },
                    body: formData,
                })
                    .then(function (response) {
                        return response.json().then(function (data) {
                            if (!response.ok) {
                                throw new Error(
                                    data.message || "No se pudo registrar la solicitud."
                                );
                            }
                            return data;
                        });
                    })
                    .then(function (data) {
                        const badge = document.getElementById(
                            "solicitud-faltante-badge-" + categoria
                        );
                        const row = document.getElementById(
                            "solicitud-faltante-row-" + categoria
                        );
                        const observation = document.getElementById(
                            "solicitud-faltante-observacion-" + categoria
                        );

                        if (badge) badge.classList.remove("d-none");
                        if (row) row.classList.remove("d-none");
                        if (observation) {
                            observation.innerHTML =
                                "<strong>Observaciones:</strong> " +
                                escapeHtml(data.solicitud.observaciones);
                        }
                        if (input) input.value = "";
                        showFeedback(data.message, "success");
                    })
                    .catch(function (error) {
                        showFeedback(error.message, "error");
                    })
                    .finally(function () {
                        setSubmitterLoading(submitter, false);
                    });
            });
        });
});

// Actualizar la confirmación persistida al volver del visor de documentos.
(function () {
    let documentoAbierto = false;
    let salioDelDetalle = false;
    document.addEventListener("click", function (event) {
        if (
            event.target instanceof Element &&
            event.target.closest("a[data-refresh-visualizacion]")
        ) {
            documentoAbierto = true;
            salioDelDetalle = false;
        }
    });
    // El selector y la observación siguen editables después de guardar (borrador
    // hasta finalizar): solo cuenta como sin guardar lo que difiere de lo guardado.
    function valorGuardado(elemento, clave) {
        return ((elemento.dataset && elemento.dataset[clave]) || "").trim();
    }
    function hayRevisionesSinGuardar() {
        const observaciones = Array.from(
            document.querySelectorAll('textarea[name="observaciones"]')
        ).some(function (textarea) {
            return (
                textarea.value.trim() !==
                valorGuardado(textarea, "observacionesGuardadas")
            );
        });
        const estados = Array.from(
            document.querySelectorAll(".js-documento-estado")
        ).some(function (selector) {
            return selector.value !== valorGuardado(selector, "estadoGuardado");
        });
        return observaciones || estados;
    }
    function registrarSalida() {
        if (documentoAbierto) {
            salioDelDetalle = true;
        }
    }
    function actualizarAlVolver() {
        if (document.visibilityState === "hidden") {
            registrarSalida();
            return;
        }
        // Sin salida real (pestaña en segundo plano) o con una revisión sin
        // guardar, se posterga la recarga para no perder lo que está en edición.
        if (!salioDelDetalle || hayRevisionesSinGuardar()) {
            return;
        }
        documentoAbierto = false;
        salioDelDetalle = false;
        window.location.reload();
    }
    window.addEventListener("blur", registrarSalida);
    window.addEventListener("focus", actualizarAlVolver);
    document.addEventListener("visibilitychange", actualizarAlVolver);
})();
