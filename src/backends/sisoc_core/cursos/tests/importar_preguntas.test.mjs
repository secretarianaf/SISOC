import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import test from "node:test";

const script = readFileSync(new URL("../static/cursos/editor.js", import.meta.url), "utf8");
const documento = { querySelectorAll: () => [] };
const interpretar = runInNewContext(script + "\ninterpretarPreguntas", { document: documento });

test("importa el ejemplo de SISOC con selección simple y múltiple", () => {
    const ejemplo = readFileSync(new URL("../static/cursos/preguntas-ejemplo.json", import.meta.url), "utf8");
    const preguntas = interpretar(ejemplo);
    assert.equal(preguntas[0].correctas, "1");
    assert.equal(preguntas[1].correctas, "1, 3");
});

test("convierte la numeración del JSON de FCH", () => {
    const pregunta = { q: "Pregunta", options: ["A", "B", "C"], multi: true, answer: ["0", "2"] };
    const preguntas = interpretar(JSON.stringify([pregunta, { ...pregunta, multi: false, answer: "1" }]));
    assert.equal(preguntas[0].correctas, "1, 3");
    assert.equal(preguntas[1].correctas, "2");
});

test("rechaza toda la importación si hay una pregunta inválida", () => {
    const pregunta = { enunciado: "Pregunta", opciones: ["A", "B"], correctas: [1] };
    assert.throws(
        () => interpretar(JSON.stringify([pregunta, { ...pregunta, correctas: [3] }])),
        /pregunta 2/
    );
    assert.throws(() => interpretar("["), /JSON válido/);
});
