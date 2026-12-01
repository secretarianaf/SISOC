function interpretarPreguntas(texto) {
    let datos;
    try {
        datos = JSON.parse(texto.replace(/^\uFEFF/, ""));
    } catch {
        throw new Error("El archivo no contiene JSON válido.");
    }
    if (!Array.isArray(datos) || !datos.length || datos.length > 100) {
        throw new Error("El JSON debe contener una lista de entre 1 y 100 preguntas.");
    }

    return datos.map((pregunta, indice) => {
        const fch = typeof pregunta?.q === "string";
        const enunciado = fch ? pregunta.q : pregunta?.enunciado;
        const opciones = fch ? pregunta.options : pregunta?.opciones;
        const respuestas = fch && !Array.isArray(pregunta.answer) ? [pregunta.answer] :
            (fch ? pregunta.answer : pregunta?.correctas);
        const error = new Error(`Revisá el enunciado, las opciones y las respuestas de la pregunta ${indice + 1}.`);
        if (typeof enunciado !== "string" || !enunciado.trim() || enunciado.trim().length > 500 ||
            !Array.isArray(opciones) || opciones.length < 2 ||
            opciones.some((opcion) => typeof opcion !== "string" || !opcion.trim() || /[\r\n]/.test(opcion.trim())) ||
            !Array.isArray(respuestas) || !respuestas.length) {
            throw error;
        }
        const opcionesLimpias = opciones.map((opcion) => opcion.trim());
        const indices = respuestas.map((respuesta) => {
            if (fch && typeof respuesta === "string" && /^\d+$/.test(respuesta)) {
                return Number(respuesta) + 1;
            }
            if (!Number.isInteger(respuesta)) throw error;
            return respuesta + (fch ? 1 : 0);
        });
        const correctas = indices.join(", ");
        if (new Set(opcionesLimpias).size !== opciones.length || new Set(indices).size !== indices.length ||
            indices.some((numero) => numero < 1 || numero > opciones.length) || correctas.length > 50) {
            throw error;
        }
        return { enunciado: enunciado.trim(), opciones: opcionesLimpias.join("\n"), correctas };
    });
}

document.querySelectorAll("[data-curso-formset]").forEach((editor) => {
    const agregar = editor.querySelector("[data-agregar]");
    const prefijo = editor.dataset.cursoFormset;
    const total = editor.querySelector(`[name="${prefijo}-TOTAL_FORMS"]`);
    const iniciales = editor.querySelector(`[name="${prefijo}-INITIAL_FORMS"]`);
    const filas = editor.querySelector("[data-filas]");
    const maximo = Number(editor.dataset.max);
    const plantilla = editor.querySelector("template");
    const importacion = editor.querySelector("[data-importacion]");

    function agregarFila() {
        const indice = Number(total.value);
        const fragmento = plantilla.content.cloneNode(true);
        fragmento.querySelectorAll("[id], [name], [for], [aria-describedby]").forEach((elemento) => {
            ["id", "name", "for", "aria-describedby"].forEach((atributo) => {
                const valor = elemento.getAttribute(atributo);
                if (valor) elemento.setAttribute(atributo, valor.replaceAll("__prefix__", indice));
            });
        });
        const fila = fragmento.querySelector("details");
        filas.append(fragmento);
        total.value = indice + 1;
        agregar.disabled = indice + 1 >= maximo;
        return fila;
    }

    filas.addEventListener("input", (evento) => {
        if (!evento.target.matches('[name$="-titulo"], [name$="-enunciado"]')) return;
        const fila = evento.target.closest("details");
        fila.querySelector("[data-titulo-fila]").textContent =
            evento.target.value.trim() || editor.dataset.titulo;
    });
    filas.addEventListener("invalid", (evento) => {
        const fila = evento.target.closest("details");
        if (fila) fila.open = true;
    }, true);

    agregar.hidden = false;
    agregar.disabled = Number(total.value) >= maximo;
    agregar.addEventListener("click", () => {
        if (Number(total.value) >= maximo) return;
        agregarFila().querySelector("input:not([type=hidden]), textarea").focus();
    });

    if (importacion) {
        importacion.hidden = false;
        const entrada = importacion.querySelector('input[type="file"]');
        const estado = importacion.querySelector("[data-importacion-estado]");
        entrada.addEventListener("change", async () => {
            const archivo = entrada.files[0];
            if (!archivo) return;
            entrada.disabled = true;
            estado.textContent = "Leyendo preguntas…";
            try {
                if (archivo.size > 1024 * 1024) throw new Error("El JSON no puede superar 1 MB.");
                const preguntas = interpretarPreguntas(await archivo.text());
                const libres = Array.from(filas.children).slice(Number(iniciales.value)).filter(
                    (fila) => Array.from(fila.querySelectorAll("input, textarea")).every(
                        (campo) => campo.type === "checkbox" ? !campo.checked : !campo.value
                    )
                );
                if (preguntas.length > maximo - Number(total.value) + libres.length) {
                    throw new Error(`El curso admite hasta ${maximo} preguntas. No se importó ninguna.`);
                }
                preguntas.forEach((pregunta, indice) => {
                    const fila = libres[indice] ?? agregarFila();
                    Object.entries(pregunta).forEach(([campo, valor]) => {
                        fila.querySelector(`[name$="-${campo}"]`).value = valor;
                    });
                    fila.querySelector("[data-titulo-fila]").textContent = pregunta.enunciado;
                    fila.open = false;
                });
                estado.textContent = `Preguntas importadas: ${preguntas.length}. Guardá el borrador para conservarlas.`;
            } catch (error) {
                estado.textContent = error.message;
            } finally {
                entrada.value = "";
                entrada.disabled = false;
            }
        });
    }
});
