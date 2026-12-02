/* Tablero de DataCalle (personas en situación de calle).
   Los datos llegan ya agregados y recortados al alcance del usuario por el servidor
   (json_script "dc-tablero-datos"), sin datos de personas. Los filtros de fecha, provincia,
   municipio y lugar se aplican acá, sobre esos datos.
   Todo texto que viene de la base (provincias, municipios, etiquetas) se escapa antes de ir al HTML. */
(function () {
    "use strict";

    const fuente = document.getElementById("dc-tablero-datos");
    const fuenteAlcance = document.getElementById("dc-tablero-alcance");
    if (!fuente || !fuenteAlcance || typeof Chart === "undefined") {
        return;
    }
    const DATOS = JSON.parse(fuente.textContent);
    const ALCANCE = JSON.parse(fuenteAlcance.textContent);
    const $ = (id) => document.getElementById("dc-" + id);

    /* ---------- Etiquetas (catálogo del instrumento DataCalle) ---------- */
    const GEN = { sinDato: "Sin dato", nsnc: "NS/NC", si: "Sí", no: "No" };
    const RESIDUALES = ["nsnc", "prefiereNoResponder", "prefiereNoContestar", "sinDato"];
    const LBL = {
        franja: { r0a5: "0 a 5", r6a13: "6 a 13", r14a17: "14 a 17", r18a29: "18 a 29", r30a45: "30 a 45", r46a64: "46 a 64", r65mas: "65 y más" },
        fase: { espacio_publico: "Espacio público", dispositivo_alojamiento: "Dispositivo de alojamiento" },
        noEntrevista: {
            sinCaso: "Observada en el grupo, sin encuesta abierta", menorEdad: "Menor de 14: no se entrevista",
            noRotundo: "No quiere responder", dormida: "Está dormida", seguridad: "Hay problemas de seguridad",
            noOrientada: "No está orientada en tiempo/espacio", lugarInaccesible: "El lugar es inaccesible", otro: "Otro",
        },
        identidadGenero: {
            varon: "Varón", mujer: "Mujer", mujerTrans: "Mujer trans", varonTrans: "Varón trans", noBinarie: "No binarie",
            otra: "Otra", prefiereNoResponder: "Prefiere no responder", sinDato: "Sin dato",
        },
        tieneDocumento: { si: "Sí", no: "No", nsnc: "NS/NC", sinDato: "Sin dato" },
        documentoTipo: {
            dniArgentino: "DNI/CI argentino", documentoExtranjero: "Documento extranjero", pasaporte: "Pasaporte",
            residenciaPrecaria: "Residencia precaria", nsnc: "NS/NC",
        },
        motivoNoTieneDocumento: {
            perdidoRobado: "Lo perdió o se lo robaron", tramitando: "Está tramitando uno nuevo",
            retenidoInstitucion: "Se lo retuvo una institución", noRecuerda: "No recuerda",
            noSabeTramite: "No sabe cómo hacer el trámite", nuncaTuvo: "Nunca lo tuvo / nunca lo tramitó", nsnc: "NS/NC",
        },
        tieneDiscapacidad: { si: "Sí", no: "No", nsnc: "NS/NC", sinDato: "Sin dato" },
        certificadoDiscapacidad: { si: "Sí, vigente", no: "No", nsnc: "NS/NC" },
        motivoNoTieneCertificado: {
            noSabeComo: "No sabe cómo hacerlo", sinDiagnostico: "No tiene diagnóstico o certificado médico",
            enTramite: "Está en trámite", perdidoVencido: "Lo perdió / se le venció",
            sinAccesoSalud: "No pudo acceder al sistema de salud", negado: "Se lo negaron en una evaluación", nsnc: "NS/NC",
        },
        tieneHijos: { si: "Sí", no: "No", sinDato: "Sin dato" },
        conQuienesVive: {
            solo: "Solo/a", pareja: "Pareja / cónyuge", amigos: "Amigas/os o conocidos", otrosFamiliares: "Otros familiares",
            padreMadre: "Padre / madre", mascotas: "Mascotas", nsnc: "NS/NC",
        },
        desdeCuandoCalle: {
            menosSemana: "Menos de una semana", semanaAMes: "Entre una semana y un mes", "1a6meses": "Entre 1 y 6 meses",
            "6mesesA1anio": "Entre 6 meses y 1 año", "1a2anios": "Entre 1 y 2 años", mas2anios: "Más de 2 años",
            nsnc: "NS/NC", sinDato: "Sin dato",
        },
        primeraVezCalle: { si: "Sí, es la primera vez", no: "No, ya estuvo antes", prefiereNoContestar: "Prefiere no contestar", sinDato: "Sin dato" },
        dondeDuermeEstaNoche: {
            viaPublica: "Vía pública", dispositivoAlojamiento: "Dispositivo de alojamiento",
            viviendaNoPropia: "Vivienda/habitación no propia", pensionHotel: "Pensión/hotel por noche", nsnc: "NS/NC", sinDato: "Sin dato",
        },
        motivosCalle: {
            consumo: "Consumo de sustancias o adicciones", separacionPareja: "Separación de la pareja",
            sinPlataAlojamiento: "No tenía plata para el alojamiento", perdioTrabajo: "Perdió el trabajo", desalojo: "Desalojo",
            cambioLocalidad: "Cambió de localidad/provincia/país", finAlquiler: "Terminó el contrato de alquiler",
            violencia: "Sufrió violencia física/sexual (o sus hijos)", privacionLibertad: "Estuvo privado/a de la libertad",
            egresoHospital: "Egreso de un hospital / hospital psiquiátrico", derrumbeIncendio: "Derrumbe, incendio, vivienda inhabitable",
            egresoInstitutoNNyA: "Dejó de vivir en un instituto de NNyA", nsnc: "NS/NC",
        },
        asisteComedor: {
            todosLosDias: "Sí, todos o casi todos los días", algunasVecesSemana: "Sí, algunas veces por semana",
            ocasional: "Sí, de manera ocasional", no: "No", nsnc: "NS/NC", sinDato: "Sin dato",
        },
        procedencia: {
            siempre: "Siempre vivió en esta localidad", otraLocalidadProvincia: "De otra localidad de la provincia",
            otraProvincia: "De otra provincia", otroPais: "De otro país", nsnc: "NS/NC", sinDato: "Sin dato",
        },
        nivelEducativo: {
            nuncaAsistio: "Nunca asistió", primarioIncompleto: "Primario incompleto", primarioCompleto: "Primario completo",
            secundarioIncompleto: "Secundario incompleto", secundarioCompleto: "Secundario completo",
            terciarioIncompleto: "Terciario incompleto", terciarioCompleto: "Terciario completo",
            universitarioIncompleto: "Universitario incompleto", universitarioCompleto: "Universitario completo",
            educacionEspecial: "Educación especial", otro: "Otro", sinDato: "Sin dato",
        },
        actividadDineroUltimoMes: { si: "Sí", no: "No", nsnc: "NS/NC", sinDato: "Sin dato" },
        queActividad: {
            changas: "Changas", cuidaCoche: "Cuida coche", ventaAmbulante: "Venta ambulante", pedirDinero: "Pedir dinero",
            cartonero: "Cartonero/reciclado", construccion: "Construcción", relacionDependencia: "Trabajo en relación de dependencia",
            agricultura: "Agricultura", arteCallejero: "Arte callejero", casasParticulares: "Trabajo en casas particulares",
            cuidadoPersonas: "Cuidado de personas", trabajoSexual: "Trabajo sexual", ninguna: "Ninguna", nsnc: "NS/NC",
        },
        ingresoAdicional: { si: "Sí", no: "No", nsnc: "NS/NC", sinDato: "Sin dato" },
        tipoIngresoAdicional: {
            pensionNoContributiva: "Pensión no contributiva", programaSocial: "Programa social propio",
            programaSocialHijos: "Programa social para sus hijos/as", jubilacionContributiva: "Jubilación / pensión contributiva",
            alquilerPropiedad: "Alquiler de propiedad", nsnc: "NS/NC",
        },
        programaSocialCual: { programaLocalProvincial: "Programa local / provincial", acompanamientoSocial: "Acompañamiento Social", otros: "Otros" },
        programaSocialHijosCual: {
            auh: "Asignación Universal por Hijo (AUH)", prestacionAlimentar: "Prestación Alimentar", milDias: "Programa Mil Días",
            primerosAnios: "Programa Primeros Años", becaProgresar: "Beca Progresar",
        },
        asentamiento: {
            muebles: "Muebles / enseres", mascotas: "Mascotas", construccionPrecaria: "Construcción precaria (cartón, carpa…)",
            materialTrabajo: "Material de trabajo (carro, mercadería…)", consumoProblematico: "Indicios de consumo problemático",
            saludMental: "Indicios de alteraciones en la salud mental",
        },
        _grupos: { solas: "Persona sola", grupo: "Grupo de 2 o más personas" },
    };
    LBL._lugar = LBL.fase;
    const FRANJAS = Object.keys(LBL.franja);
    // Etiqueta de un código: la de la pantalla; si no está (opción nueva o retirada), la del catálogo del servidor
    const etiqueta = (q, c) => (LBL[q] || {})[c] || ((DATOS.etiquetas || {})[q] || {})[c] || GEN[c] || c;

    /* ---------- Datos ---------- */
    // Una fila por provincia × municipio × lugar × día (día del grupo, hora argentina)
    const FILAS = DATOS.filas || [];
    // Operativos con sus fechas: entran en un rango si se superponen con él
    const OPS = DATOS.operativos || [];
    const PRIMER_DIA = (DATOS.dias || [])[0] || "";
    const ULTIMO_DIA = (DATOS.dias || [])[1] || "";
    // Ubicación de cada municipio: promedio de los GPS de sus casos, redondeado (no ubica a nadie)
    const COORD = DATOS.coords || {};

    /* ---------- Utilidades ---------- */
    const nf = new Intl.NumberFormat("es-AR");
    const fmt = (n) => nf.format(n);
    const pct = (a, b, d = 0) => (b ? (100 * a / b).toFixed(d).replace(".", ",") + " %" : "—");
    const esc = (texto) => String(texto == null ? "" : texto).replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    })[c]);
    const fechaTxt = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "");
    const diaTxt = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
    const totalObj = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
    // Suma profunda: números y objetos
    function sumar(a, b) {
        if (typeof b === "number") {
            return (a || 0) + b;
        }
        if (b && typeof b === "object") {
            const o = Object.assign({}, a || {});
            Object.keys(b).forEach((k) => { o[k] = sumar(o[k], b[k]); });
            return o;
        }
        return a;
    }
    const NUM = ["obs", "ent", "fr", "entFr", "noent", "cat", "multi", "base", "grupos", "solas", "asent", "gruposEP", "hijos"];
    const cero = (v) => (typeof v === "number" ? 0 : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cero(x)])));
    let MOLDE = null;
    // El servidor deja todas las filas con la misma forma; sin filas, todo en 0
    function agregar(filas) {
        MOLDE = MOLDE || (FILAS.length ? Object.fromEntries(NUM.map((k) => [k, cero(FILAS[0][k])]))
            : { obs: 0, ent: 0, fr: {}, entFr: {}, noent: {}, cat: {}, multi: {}, base: {}, grupos: 0, solas: 0, asent: {}, gruposEP: 0, hijos: { total: 0, conviven: 0 } });
        const o = JSON.parse(JSON.stringify(MOLDE));
        filas.forEach((x) => NUM.forEach((k) => { o[k] = sumar(o[k], x[k]); }));
        return o;
    }
    const contarOps = (ops) => {
        const o = { finalizado: 0, en_curso: 0, planificado: 0 };
        ops.forEach((x) => { if (x.estado in o) { o[x.estado] += 1; } });
        return o;
    };
    const C = {
        teal: "#3b8681", gris: "#8a94a8", azul: "#8fa6d6", track: "#2f3d61", grilla: "rgba(255,255,255,.08)",
        gris2: "#c3cad8", tooltip: "#1c2440", borde: "#232d4f",
    };

    /* ---------- Estado y filtros ---------- */
    const state = { prov: "", muni: "", fase: "", desde: "", hasta: "", tab: "resumen" };
    const lugarOk = (x) => (!state.prov || x.p === state.prov) && (!state.muni || x.m === state.muni) && (!state.fase || x.f === state.fase);
    const filasVista = () => FILAS.filter((x) => lugarOk(x) && (!state.desde || x.dia >= state.desde) && (!state.hasta || x.dia <= state.hasta));
    const opsVista = () => OPS.filter((o) => lugarOk(o) && (!state.desde || o.hasta >= state.desde) && (!state.hasta || o.desde <= state.hasta));
    const territorio = () => (state.prov ? "m" : "p");   // apertura: por provincia o por municipio

    /* ---------- Chart.js ---------- */
    Chart.defaults.font.family = "Roboto, \"Segoe UI\", sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = C.gris2;
    const etiquetasBarras = {
        id: "dcEtiquetas",
        afterDatasetsDraw(chart, args, opts) {
            if (!opts || !opts.formato) {
                return;
            }
            const { ctx } = chart;
            ctx.save();
            ctx.font = "500 11px Roboto, \"Segoe UI\", sans-serif";
            ctx.textBaseline = "middle";
            ctx.textAlign = "left";
            ctx.fillStyle = C.gris2;
            chart.data.datasets.forEach((ds, i) => {
                const meta = chart.getDatasetMeta(i);
                if (meta.hidden) {
                    return;
                }
                meta.data.forEach((el, j) => {
                    const txt = opts.formato(ds.data[j], i, j);
                    if (txt) {
                        const { x, y } = el.getProps(["x", "y"], true);
                        ctx.fillText(txt, x + 6, y);   // el valor va a la derecha de la barra
                    }
                });
            });
            ctx.restore();
        },
    };
    const charts = {};
    const tables = {};
    function leyenda(id, items) {
        const el = $("ley-" + id);
        if (el) {
            el.innerHTML = items.map(([n, c, hueco]) => `<span><i style="${hueco ? `border:2px solid ${c}` : `background:${c}`}"></i>${esc(n)}</span>`).join("");
        }
    }
    function nota(id, html) { const el = $("n-" + id); if (el) { el.innerHTML = html; } }
    function pie(id, html) { const el = $("np-" + id); if (el) { el.innerHTML = html; } }
    function alto(id, filas, porFila = 30, extra = 24) {
        $("ch-" + id).parentElement.style.height = Math.max(110, filas * porFila + extra) + "px";
    }
    function partir(txt, max = 34) {
        if (txt.length <= max) {
            return txt;
        }
        const lineas = [""];
        txt.split(" ").forEach((w) => {
            if ((lineas[lineas.length - 1] + " " + w).trim().length > max) {
                lineas.push(w);
            } else {
                lineas[lineas.length - 1] = (lineas[lineas.length - 1] + " " + w).trim();
            }
        });
        return lineas;
    }
    function vacio(id, msg) {
        const lienzo = $("ch-" + id).parentElement;
        if (charts[id]) { charts[id].destroy(); delete charts[id]; }
        lienzo.style.height = "auto";
        lienzo.querySelector("canvas").classList.add("dc-oculto");
        if (!lienzo.querySelector(".dc-vacio")) {
            lienzo.insertAdjacentHTML("beforeend", `<p class="dc-vacio">${esc(msg)}</p>`);
        }
        tables[id] = { head: ["—"], rows: [] };
        leyenda(id, []);
    }
    function refrescarTabla(id) {
        const wrap = document.querySelector(`.dc-tablero [data-id="${id}"] .dc-tblwrap`);
        if (!wrap || wrap.classList.contains("dc-oculto") || !tables[id]) {
            return;
        }
        const t = tables[id];
        const celda = (c) => `<td>${typeof c === "number" ? fmt(c) : esc(c)}</td>`;
        wrap.innerHTML = "<table class=\"dc-tabla\"><thead><tr>" + t.head.map((h) => `<th>${esc(h)}</th>`).join("") + "</tr></thead><tbody>"
            + (t.rows.length ? t.rows.map((r) => "<tr>" + r.map(celda).join("") + "</tr>").join("") : "<tr><td>Sin datos</td></tr>")
            + "</tbody></table>";
    }
    function dibujar(id, config, tabla) {
        const lienzo = $("ch-" + id).parentElement;
        lienzo.querySelector("canvas").classList.remove("dc-oculto");
        const v = lienzo.querySelector(".dc-vacio");
        if (v) { v.remove(); }
        if (charts[id]) { charts[id].destroy(); }
        config.plugins = [etiquetasBarras];
        config.options = Object.assign({ animation: false, maintainAspectRatio: false }, config.options);
        config.options.plugins = Object.assign({ legend: { display: false } }, config.options.plugins);
        charts[id] = new Chart($("ch-" + id), config);
        tables[id] = tabla;
        refrescarTabla(id);
    }
    const ejeX = (max, extra = {}) => Object.assign({ beginAtZero: true, max, grid: { color: C.grilla }, border: { display: false }, ticks: { display: false } }, extra);
    const ejeY = () => ({ grid: { display: false }, border: { display: false }, ticks: { font: { size: 12 }, color: C.gris2 } });
    const barra = (label, data, color, extra = {}) => Object.assign({
        label, data, backgroundColor: color, borderColor: C.borde, borderWidth: 1, borderRadius: 3,
        borderSkipped: false, barPercentage: 0.8, categoryPercentage: 0.8, maxBarThickness: 24,
    }, extra);

    /* Barras de una pregunta: valor y % a la derecha; NS/NC, sin dato y "prefiere no…" al final y en gris.
       orden "natural" = el de la escala (ordinal); si no, de mayor a menor. */
    function drawCat(id, counts, lblKey, { orden = "desc", base = null, multiple = false, quien = "personas", color = null } = {}) {
        const ordenLbl = Object.keys(LBL[lblKey] || {});
        let e = Object.entries(counts || {});
        if (orden === "natural") {
            const pos = (c) => { const i = ordenLbl.indexOf(c); return i < 0 ? 999 : i; };
            e.sort((a, b) => pos(a[0]) - pos(b[0]));
        } else {
            e = e.filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
        }
        e = [...e.filter((x) => !RESIDUALES.includes(x[0])), ...e.filter((x) => RESIDUALES.includes(x[0]) && x[1] > 0)];
        const n = base !== null ? base : e.reduce((a, x) => a + x[1], 0);
        nota(id, `n = ${fmt(n)} ${esc(quien)}` + (multiple ? " · respuesta múltiple" : ""));
        pie(id, multiple && n ? "<i class=\"bi bi-info-circle\"></i>Cada persona puede marcar más de una opción: los porcentajes suman más de 100." : "");
        if (!n) {
            vacio(id, "Sin respuestas para lo elegido.");
            return;
        }
        const max = Math.max(...e.map((x) => x[1]), 1);
        const texto = (c) => etiqueta(lblKey, c);
        alto(id, e.length, e.some((x) => texto(x[0]).length > 34) ? 34 : 28);
        dibujar(id, {
            type: "bar",
            data: {
                labels: e.map((x) => partir(texto(x[0]))),
                datasets: [barra("Personas", e.map((x) => x[1]), e.map((x) => (RESIDUALES.includes(x[0]) ? C.gris : (color || C.azul))))],
            },
            options: {
                indexAxis: "y", layout: { padding: { right: 78 } }, scales: { x: ejeX(max), y: ejeY() },
                plugins: {
                    dcEtiquetas: { formato: (v) => `${fmt(v)} · ${pct(v, n)}` },
                    tooltip: { backgroundColor: C.tooltip, callbacks: { title: (c) => [].concat(c[0].label).join(" "), label: (c) => `${fmt(c.raw)} ${quien} · ${pct(c.raw, n, 1)}` } },
                },
            },
        }, { head: ["Respuesta", "Personas", "%"], rows: e.map((x) => [texto(x[0]), x[1], pct(x[1], n, 1)]).concat([["Base (n)", n, ""]]) });
    }

    /* ---------- Pestañas y secciones ---------- */
    const TABS = [
        { id: "resumen", nombre: "Resumen", filas: [
            [{ id: "mapa", titulo: "Dónde se relevó", nota: "un círculo por municipio · tamaño = personas observadas", tipo: "mapa" },
                { id: "tablaTerr", titulo: "Detalle", nota: "", tipo: "tabla" }],
            [{ id: "avance", titulo: "Avance del relevamiento", nota: "acumulado por día" }]] },
        { id: "observadas", nombre: "Personas observadas", filas: [
            [{ id: "piramide", titulo: "Edad y sexo observados" }, { id: "lugar", titulo: "Dónde se las encontró" }],
            [{ id: "asent", titulo: "Qué se observó en el lugar" }, { id: "grupos", titulo: "Solas o en grupo" }]] },
        { id: "entrevistadas", nombre: "Personas entrevistadas", filas: [
            [{ id: "noEnt", titulo: "Por qué no se entrevistó" }, { id: "edadEnt", titulo: "Edad de las entrevistadas" }],
            [{ id: "genero", titulo: "Identidad de género" }, { id: "doc", titulo: "¿Tiene documento?" }],
            [{ id: "docTipo", titulo: "Qué documento tiene" }, { id: "docMotivo", titulo: "Por qué no tiene documento" }]] },
        { id: "salud", nombre: "Salud y familia", filas: [
            [{ id: "disc", titulo: "¿Tiene alguna discapacidad?" }, { id: "cud", titulo: "Certificado de discapacidad (CUD)" }],
            [{ id: "cudMotivo", titulo: "Por qué no tiene CUD" }, { id: "hijos", titulo: "Hijos e hijas", tipo: "cifras" }],
            [{ id: "convive", titulo: "Con quién vive" }]] },
        { id: "calle", nombre: "Calle y contexto", filas: [
            [{ id: "desde", titulo: "Desde cuándo está en situación de calle" }, { id: "primera", titulo: "¿Es la primera vez?" }],
            [{ id: "duerme", titulo: "Dónde va a dormir esta noche" }, { id: "comedor", titulo: "¿Asiste a algún comedor?" }],
            [{ id: "motivos", titulo: "Motivos por los que está en la calle" }, { id: "proced", titulo: "De dónde viene" }]] },
        { id: "actividad", nombre: "Actividad e ingresos", filas: [
            [{ id: "educ", titulo: "Nivel educativo alcanzado" }, { id: "actMes", titulo: "¿Hizo alguna actividad por dinero el último mes?" }],
            [{ id: "queAct", titulo: "Qué actividad" }, { id: "ingreso", titulo: "¿Tiene algún ingreso adicional?" }],
            [{ id: "tipoIng", titulo: "Qué ingreso" }, { id: "programas", titulo: "Qué programa social", tipo: "doble" }]] },
    ];
    function htmlSeccion(s) {
        const cab = `<div class="dc-seccion-cabecera"><h2>${esc(s.titulo)} <span class="dc-nota" id="dc-n-${s.id}">${esc(s.nota || "")}</span></h2>`
            + "<button class=\"dc-btn-tabla\" type=\"button\">Tabla</button></div>";
        const tbl = "<div class=\"dc-tblwrap dc-oculto\"></div>";
        const notaPie = `<p class="dc-nota-pie" id="dc-np-${s.id}"></p>`;
        let cuerpo;
        if (s.tipo === "mapa") {
            cuerpo = `<div class="dc-chart"><div class="dc-mapa" id="dc-mapa"></div></div>${tbl}${notaPie}`;
        } else if (s.tipo === "tabla") {
            cuerpo = `<div class="dc-chart dc-tabla-scroll" id="dc-ch-${s.id}"></div>${tbl}`;
        } else if (s.tipo === "cifras") {
            cuerpo = `<div class="dc-chart"><div class="dc-cifras" id="dc-ch-${s.id}"></div></div>${tbl}${notaPie}`;
        } else if (s.tipo === "doble") {
            cuerpo = ["A", "B"].map((k) => `<div class="dc-chart"><p class="dc-nota-pie dc-nota-sub" id="dc-n-${s.id}${k}"></p>`
                + `<div class="dc-lienzo"><canvas id="dc-ch-${s.id}${k}"></canvas></div></div>`).join("<div class=\"dc-separador\"></div>") + tbl + notaPie;
        } else {
            cuerpo = `<div class="dc-chart"><div class="dc-leyenda" id="dc-ley-${s.id}"></div><div class="dc-lienzo"><canvas id="dc-ch-${s.id}"></canvas></div></div>${tbl}${notaPie}`;
        }
        return `<section class="dc-seccion" data-id="${s.id}">${cab}<div class="dc-seccion-cuerpo">${cuerpo}</div></section>`;
    }
    $("tabs").innerHTML = TABS.map((t) => `<button type="button" class="dc-tab" role="tab" data-tab="${t.id}">${esc(t.nombre)}</button>`).join("");
    $("paneles").innerHTML = TABS.map((t) => `<div class="dc-panel dc-oculto" role="tabpanel" data-panel="${t.id}">`
        + t.filas.map((f) => (f.length === 1 ? htmlSeccion(f[0]) : `<div class="dc-grilla-2">${f.map(htmlSeccion).join("")}</div>`)).join("") + "</div>").join("");

    /* ---------- Tarjetas de cifras ---------- */
    function drawKpis(a) {
        const reparto100 = (segs, total) => {
            const raw = segs.map((s) => 100 * s[1] / total);
            const b = raw.map(Math.floor);
            let falta = Math.round(raw.reduce((x, y) => x + y, 0)) - b.reduce((x, y) => x + y, 0);
            raw.map((v, i) => [v - b[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (falta > 0) { b[i] += 1; falta -= 1; } });
            return b;
        };
        const CEL = 10;
        const SEP = 2;
        const LADO = 10 * CEL + 9 * SEP;
        const waffle = (segs, total) => {
            const n = total ? reparto100(segs, total) : segs.map(() => 0);
            const seq = [];
            segs.forEach((s, i) => { for (let j = 0; j < n[i]; j += 1) { seq.push(s); } });
            let r = "";
            for (let i = 0; i < 100; i += 1) {
                const x = (i % 10) * (CEL + SEP);
                const y = (9 - Math.floor(i / 10)) * (CEL + SEP);
                const s = seq[i];
                if (!s) {
                    r += `<rect x="${x}" y="${y}" width="${CEL}" height="${CEL}" rx="2" fill="${C.track}"/>`;
                } else if (s[3]) {
                    r += `<rect x="${x + 1}" y="${y + 1}" width="${CEL - 2}" height="${CEL - 2}" rx="1.5" fill="none" stroke="${s[2]}" stroke-width="2"/>`;
                } else {
                    r += `<rect x="${x}" y="${y}" width="${CEL}" height="${CEL}" rx="2" fill="${s[2]}"/>`;
                }
            }
            return `<svg class="dc-waffle" width="${LADO}" height="${LADO}" viewBox="0 0 ${LADO} ${LADO}" role="img" aria-label="${esc(segs.map((s) => s[0] + ": " + fmt(s[1])).join(", "))}">${r}</svg>`;
        };
        const ley = (segs, total) => "<ul class=\"dc-ley\">" + segs.map((s) => `<li><i style="${s[3] ? `border:2px solid ${s[2]}` : `background:${s[2]}`}"></i>`
            + `<span>${esc(s[0])}</span><b>${fmt(s[1])}</b><em>${pct(s[1], total)}</em></li>`).join("") + "</ul>";
        const card = (valor, titulo, segs, total, pieTxt) => `<div class="dc-kpi"><div class="dc-kpi-cabeza"><b>${valor}</b><span>${esc(titulo)}</span></div>`
            + `<div class="dc-kpi-fila">${waffle(segs, total)}${ley(segs, total)}</div><div class="dc-kpi-pie">${esc(pieTxt)}</div></div>`;
        const menores = a.noent.menorEdad || 0;
        const noEntrevistadas = a.obs - a.ent - menores;
        const elegibles = a.obs - menores;
        const nOp = totalObj(a.op);
        $("kpis").innerHTML = card(fmt(a.obs), "personas observadas", [["Espacio público", a._ep, C.azul], ["Dispositivos", a._da, C.teal]], a.obs,
            "Todas las personas de cada grupo observado, se las haya entrevistado o no")
            + card(fmt(a.ent), "entrevistadas", [["Entrevistadas", a.ent, C.teal], ["No entrevistadas", noEntrevistadas, C.gris], ["Menores de 14", menores, C.gris, true]], a.obs,
                `Aceptó el ${pct(a.ent, elegibles)} de quienes se podía entrevistar (14 años o más). Los menores de 14 no se entrevistan.`)
            + card(fmt(a.grupos), a.grupos === 1 ? "grupo observado" : "grupos observados", [["Personas solas", a.solas, C.azul], ["En grupo (2 o más)", a.grupos - a.solas, C.teal]], a.grupos,
                `${a.grupos ? (a.obs / a.grupos).toFixed(1).replace(".", ",") : "—"} personas por grupo en promedio`)
            + card(fmt(nOp), nOp === 1 ? "operativo" : "operativos", [["Finalizados", a.op.finalizado, C.teal], ["En curso", a.op.en_curso, C.azul], ["Planificados", a.op.planificado, C.gris]], nOp,
                "Operativo = relevamiento cargado en SISOC (fechas, equipo y municipio)");
    }

    /* ---------- Gráficos de cada pestaña ---------- */
    function porTerritorio(filas, ops) {
        const k = territorio();
        const g = new Map();
        const grupo = (x) => {
            const key = k === "p" ? x.p : x.m + "|" + x.p;
            if (!g.has(key)) { g.set(key, { nombre: k === "p" ? x.p : x.m, filas: [], ops: [] }); }
            return g.get(key);
        };
        filas.forEach((x) => grupo(x).filas.push(x));
        ops.forEach((o) => grupo(o).ops.push(o));   // un municipio con operativo y sin personas igual aparece
        return [...g.values()].map((o) => Object.assign(o, agregar(o.filas), { op: contarOps(o.ops) }));
    }
    function drawAvance(filas) {
        const porDia = new Map();
        filas.forEach((x) => { const d = porDia.get(x.dia) || [0, 0]; d[0] += x.obs; d[1] += x.ent; porDia.set(x.dia, d); });
        const conDato = [...porDia.keys()].filter(Boolean).sort();
        if (!conDato.length) {
            vacio("avance", "Sin personas observadas en lo elegido.");
            return;
        }
        // Todos los días entre el primero y el último con datos (los días sin campo quedan planos)
        const idx = [];
        for (let d = new Date(conDato[0] + "T12:00:00"); d <= new Date(conDato[conDato.length - 1] + "T12:00:00"); d.setDate(d.getDate() + 1)) {
            idx.push(d.toISOString().slice(0, 10));
        }
        let so = 0;
        let se = 0;
        const ob = [];
        const en = [];
        idx.forEach((s) => { const v = porDia.get(s) || [0, 0]; so += v[0]; se += v[1]; ob.push(so); en.push(se); });
        leyenda("avance", [["Observadas", C.azul], ["Entrevistadas", C.teal]]);
        $("ch-avance").parentElement.style.height = "260px";
        const linea = (label, data, color) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: idx.length < 15 ? 3 : 0, pointHoverRadius: 4, tension: 0.2 });
        // Si el rango cruza de año, el eje lleva el año (dd/mm/aa): una fecha mal cargada se ve enseguida
        const conAnio = idx[0].slice(0, 4) !== idx[idx.length - 1].slice(0, 4);
        const etiquetaDia = (s) => (conAnio ? `${diaTxt(s)}/${s.slice(2, 4)}` : diaTxt(s));
        dibujar("avance", {
            type: "line",
            data: { labels: idx.map(etiquetaDia), datasets: [linea("Observadas", ob, C.azul), linea("Entrevistadas", en, C.teal)] },
            options: {
                interaction: { mode: "index", intersect: false },
                scales: {
                    x: { grid: { display: false }, ticks: { maxTicksLimit: 10, color: C.gris2 } },
                    y: { beginAtZero: true, grid: { color: C.grilla }, border: { display: false }, ticks: { color: C.gris2, precision: 0, callback: (v) => fmt(v) } },
                },
                plugins: { tooltip: { backgroundColor: C.tooltip, callbacks: { label: (c) => `${c.dataset.label}: ${fmt(c.raw)} acumuladas` } } },
            },
        }, {
            head: ["Día", "Observadas ese día", "Entrevistadas ese día", "Observadas acumuladas"],
            rows: idx.map((s, i) => [s, i]).filter(([s]) => porDia.has(s)).map(([s, i]) => [fechaTxt(s), porDia.get(s)[0], porDia.get(s)[1], ob[i]]),
        });
    }
    let mapa = null;
    let capa = null;
    function drawMapa(filas) {
        if (!window.L) {
            $("mapa").innerHTML = "<p class=\"dc-vacio\">No se pudo cargar el mapa.</p>";
            return;
        }
        if (!mapa) {
            // Sin zoom con la rueda: si no, al bajar por la página el mapa se acerca o aleja
            mapa = window.L.map("dc-mapa", { zoomSnap: 0.5, scrollWheelZoom: false });
            window.L.tileLayer("https://wms.ign.gob.ar/geoserver/gwc/service/tms/1.0.0/capabaseargenmap@EPSG%3A3857@png/{z}/{x}/{-y}.png", {
                attribution: "<a href=\"https://www.ign.gob.ar/\" target=\"_blank\" rel=\"noopener\">Instituto Geográfico Nacional</a>", minZoom: 3, maxZoom: 15,
            }).addTo(mapa);
            mapa.attributionControl.setPrefix(false);
        }
        mapa.invalidateSize();
        if (capa) { capa.remove(); }
        capa = window.L.layerGroup().addTo(mapa);
        const g = new Map();
        filas.forEach((x) => {
            const k = x.p + "|" + x.m;
            const o = g.get(k) || { p: x.p, m: x.m, obs: 0, ent: 0 };
            o.obs += x.obs;
            o.ent += x.ent;
            g.set(k, o);
        });
        const pts = [];
        let sinUbicacion = 0;
        g.forEach((o) => {
            const ll = COORD[o.p + "|" + o.m];
            if (!ll) { sinUbicacion += o.obs; return; }   // municipio sin GPS en sus casos
            pts.push(ll);
            window.L.circleMarker(ll, { radius: 4 + Math.sqrt(o.obs) * 1.3, color: C.borde, weight: 2, fillColor: C.azul, fillOpacity: 0.75 })
                .bindTooltip(`<b>${esc(o.m)}</b> · ${esc(o.p)}<br>${fmt(o.obs)} observadas · ${fmt(o.ent)} entrevistadas`).addTo(capa);
        });
        if (pts.length === 1) {
            mapa.setView(pts[0], 10);
        } else if (pts.length) {
            mapa.fitBounds(pts, { padding: [24, 24], maxZoom: 9 });
        } else {
            mapa.setView([-38.4, -63.6], 4);
        }
        pie("mapa", "<i class=\"bi bi-info-circle\"></i>El círculo va en el promedio de los GPS de los casos del municipio."
            + (sinUbicacion ? ` ${fmt(sinUbicacion)} personas observadas no están en el mapa: su municipio no tiene casos con GPS.` : ""));
        tables.mapa = { head: ["Municipio", "Provincia", "Observadas", "Entrevistadas"], rows: [...g.values()].sort((a, b) => b.obs - a.obs).map((o) => [o.m, o.p, o.obs, o.ent]) };
        refrescarTabla("mapa");
    }
    function drawTablaTerr(filas, ops) {
        const t = porTerritorio(filas, ops).sort((a, b) => b.obs - a.obs || a.nombre.localeCompare(b.nombre));
        const tot = Object.assign(agregar(filas), { op: contarOps(ops) });
        const elig = (x) => x.obs - (x.noent.menorEdad || 0);
        const head = [territorio() === "p" ? "Provincia" : "Municipio", "Operativos", "Grupos", "Observadas", "Entrevistadas", "% acepta*"];
        const fila = (x) => [x.nombre, totalObj(x.op), x.grupos, x.obs, x.ent, pct(x.ent, elig(x))];
        const celda = (c) => `<td>${typeof c === "number" ? fmt(c) : esc(c)}</td>`;
        nota("tablaTerr", territorio() === "p" ? "por provincia" : "por municipio");
        $("ch-tablaTerr").innerHTML = "<table class=\"dc-tabla\"><thead><tr>" + head.map((h) => `<th>${esc(h)}</th>`).join("") + "</tr></thead><tbody>"
            + t.map((x) => "<tr>" + fila(x).map(celda).join("") + "</tr>").join("") + "</tbody>"
            + `<tfoot><tr>${fila(Object.assign({ nombre: "Total" }, tot)).map(celda).join("")}</tr></tfoot></table>`
            + "<p class=\"dc-nota-pie\">* Sobre las personas que se podía entrevistar (14 años o más).</p>";
        tables.tablaTerr = { head, rows: t.map(fila).concat([fila(Object.assign({ nombre: "Total" }, tot))]) };
    }
    function drawPiramide(a) {
        const S = [["Varón", "varon", C.azul], ["Mujer", "mujer", C.teal], ["No se observa", "noSeObserva", C.gris]];
        const tot = FRANJAS.map((f) => totalObj(a.fr[f]));
        nota("piramide", `n = ${fmt(a.obs)} personas observadas`);
        if (!a.obs) {
            vacio("piramide", "Sin datos para lo elegido.");
            return;
        }
        leyenda("piramide", S.map((s) => [s[0], s[2]]));
        alto("piramide", FRANJAS.length, 30);
        dibujar("piramide", {
            type: "bar",
            data: { labels: FRANJAS.map((f) => LBL.franja[f]), datasets: S.map(([n, k, c]) => barra(n, FRANJAS.map((f) => (a.fr[f] || {})[k] || 0), c, { stack: "s" })) },
            options: {
                indexAxis: "y", layout: { padding: { right: 70 } },
                scales: { x: ejeX(Math.max(...tot, 1), { stacked: true }), y: Object.assign({ stacked: true }, ejeY()) },
                plugins: {
                    dcEtiquetas: { formato: (v, i, j) => (i === 2 ? `${fmt(tot[j])} · ${pct(tot[j], a.obs)}` : "") },
                    tooltip: { backgroundColor: C.tooltip, callbacks: { title: (c) => `${LBL.franja[FRANJAS[c[0].dataIndex]]} años · ${fmt(tot[c[0].dataIndex])}`, label: (c) => `${c.dataset.label}: ${fmt(c.raw)}` } },
                },
            },
        }, { head: ["Edad", ...S.map((s) => s[0]), "Total"], rows: FRANJAS.map((f, i) => [LBL.franja[f], ...S.map((s) => (a.fr[f] || {})[s[1]] || 0), tot[i]]) });
        const menores = tot[0] + tot[1] + tot[2];
        pie("piramide", `<i class="bi bi-info-circle"></i>Edad y sexo como los ve quien releva (no lo que declara la persona). Menores de 18: ${fmt(menores)} (${pct(menores, a.obs)}).`);
    }
    function drawGrupos(a) {
        drawCat("grupos", { solas: a.solas, grupo: a.grupos - a.solas }, "_grupos", { quien: "grupos" });
        pie("grupos", `<i class="bi bi-info-circle"></i>${(a.obs / Math.max(1, a.grupos)).toFixed(1).replace(".", ",")} personas por grupo en promedio.`);
    }
    function drawProcedencia(a) {
        const c = a.cat.vivioSiempreLocalidad || {};
        const d = a.cat.dondeViviaAntes || {};
        drawCat("proced", {
            siempre: c.si || 0, otraLocalidadProvincia: d.otraLocalidadProvincia || 0, otraProvincia: d.otraProvincia || 0,
            otroPais: d.otroPais || 0, nsnc: c.nsnc || 0, sinDato: c.sinDato || 0,
        }, "procedencia", { orden: "natural", base: a.ent, quien: "entrevistadas" });
    }
    function drawHijos(a) {
        const si = (a.cat.tieneHijos || {}).si || 0;
        const base = a.base.tieneHijos || 0;
        nota("hijos", `n = ${fmt(base)} entrevistadas`);
        const cifras = [[pct(si, base), "tiene hijos o hijas"], [si ? (a.hijos.total / si).toFixed(1).replace(".", ",") : "—", "hijos en promedio (de quienes tienen)"],
            [fmt(a.hijos.total), "hijos e hijas en total"], [pct(a.hijos.conviven, si), "vive con al menos un hijo/a (de quienes tienen)"]];
        $("ch-hijos").innerHTML = cifras.map(([v, t]) => `<div class="dc-cifra"><b>${esc(v)}</b><span>${esc(t)}</span></div>`).join("");
        tables.hijos = { head: ["Dato", "Valor"], rows: [["Entrevistadas con hijos", si], ["Hijos e hijas (total)", a.hijos.total], ["Viven con al menos un hijo/a", a.hijos.conviven], ["Base (n)", base]] };
        refrescarTabla("hijos");
    }
    function drawProgramas(a) {
        const dibujarUno = (k, counts, lblKey, base, quien) => {
            const id = "programas" + k;
            const e = Object.entries(counts || {}).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]);
            const lienzo = $("ch-" + id).parentElement;
            const canvas = lienzo.querySelector("canvas");
            if (!base) {   // nadie marcó esa opción en "¿qué ingreso?": se dice, en vez de dejar el hueco
                $("n-" + id).innerHTML = `${esc(quien)} · <b>todavía nadie marcó esta opción</b>, así que no hay respuestas.`;
                if (charts[id]) { charts[id].destroy(); delete charts[id]; }
                canvas.classList.add("dc-oculto");
                lienzo.style.height = "auto";
                return e;
            }
            $("n-" + id).textContent = `${quien} · n = ${fmt(base)}`;
            canvas.classList.remove("dc-oculto");
            lienzo.style.height = Math.max(80, e.length * 28 + 20) + "px";
            if (charts[id]) { charts[id].destroy(); }
            charts[id] = new Chart(canvas, {
                type: "bar",
                plugins: [etiquetasBarras],
                data: { labels: e.map((x) => partir(etiqueta(lblKey, x[0]))), datasets: [barra("Personas", e.map((x) => x[1]), C.azul)] },
                options: {
                    animation: false, maintainAspectRatio: false, indexAxis: "y", layout: { padding: { right: 78 } },
                    scales: { x: ejeX(Math.max(...e.map((x) => x[1]), 1)), y: ejeY() },
                    plugins: { legend: { display: false }, dcEtiquetas: { formato: (v) => `${fmt(v)} · ${pct(v, base)}` }, tooltip: { backgroundColor: C.tooltip } },
                },
            });
            return e;
        };
        const eA = dibujarUno("A", a.multi.programaSocialCual, "programaSocialCual", a.base.programaSocialCual || 0, "Propio (de quienes cobran un programa social)");
        const eB = dibujarUno("B", a.multi.programaSocialHijosCual, "programaSocialHijosCual", a.base.programaSocialHijosCual || 0, "Para sus hijos/as (de quienes cobran uno)");
        nota("programas", "pregunta nueva en 2026");
        pie("programas", "<i class=\"bi bi-info-circle\"></i>Se pregunta solo a quien marcó \"Programa social\" (propio o para sus hijos/as) en \"Qué ingreso\". Respuesta múltiple: los porcentajes pueden sumar más de 100.");
        tables.programas = {
            head: ["Programa", "Personas"],
            rows: eA.map((x) => [etiqueta("programaSocialCual", x[0]), x[1]]).concat(eB.map((x) => [etiqueta("programaSocialHijosCual", x[0]), x[1]])),
        };
        refrescarTabla("programas");
    }

    const DIBUJAR = {
        // Primero la tabla: su alto (todas las provincias o municipios) define el alto del mapa de al lado
        resumen: (a, f, o) => { drawTablaTerr(f, o); drawMapa(f); drawAvance(f); },
        observadas: (a) => {
            drawPiramide(a);
            drawCat("lugar", { espacio_publico: a._ep, dispositivo_alojamiento: a._da }, "_lugar", { quien: "personas observadas" });
            drawCat("asent", a.asent, "asentamiento", { base: a.gruposEP, quien: "grupos en espacio público", multiple: true });
            pie("asent", "<i class=\"bi bi-info-circle\"></i>Se registra por grupo, solo en espacio público. Un grupo puede tener varias señales: los porcentajes suman más de 100.");
            drawGrupos(a);
        },
        entrevistadas: (a) => {
            drawCat("noEnt", a.noent, "noEntrevista", { base: a.obs - a.ent, quien: "personas no entrevistadas", color: C.gris2 });
            drawCat("edadEnt", a.entFr, "franja", { orden: "natural", base: a.ent, quien: "entrevistadas" });
            drawCat("genero", a.cat.identidadGenero, "identidadGenero", { base: a.base.identidadGenero, quien: "entrevistadas" });
            drawCat("doc", a.cat.tieneDocumento, "tieneDocumento", { orden: "natural", base: a.base.tieneDocumento, quien: "entrevistadas" });
            drawCat("docTipo", a.cat.documentoTipo, "documentoTipo", { base: a.base.documentoTipo, quien: "tienen documento" });
            drawCat("docMotivo", a.cat.motivoNoTieneDocumento, "motivoNoTieneDocumento", { base: a.base.motivoNoTieneDocumento, quien: "no tienen documento" });
        },
        salud: (a) => {
            drawCat("disc", a.cat.tieneDiscapacidad, "tieneDiscapacidad", { orden: "natural", base: a.base.tieneDiscapacidad, quien: "entrevistadas" });
            drawCat("cud", a.cat.certificadoDiscapacidad, "certificadoDiscapacidad", { orden: "natural", base: a.base.certificadoDiscapacidad, quien: "con discapacidad" });
            drawCat("cudMotivo", a.cat.motivoNoTieneCertificado, "motivoNoTieneCertificado", { base: a.base.motivoNoTieneCertificado, quien: "sin CUD" });
            drawHijos(a);
            drawCat("convive", a.multi.conQuienesVive, "conQuienesVive", { base: a.base.conQuienesVive, quien: "entrevistadas", multiple: true });
        },
        calle: (a) => {
            drawCat("desde", a.cat.desdeCuandoCalle, "desdeCuandoCalle", { orden: "natural", base: a.base.desdeCuandoCalle, quien: "entrevistadas" });
            drawCat("primera", a.cat.primeraVezCalle, "primeraVezCalle", { orden: "natural", base: a.base.primeraVezCalle, quien: "entrevistadas" });
            drawCat("duerme", a.cat.dondeDuermeEstaNoche, "dondeDuermeEstaNoche", { base: a.base.dondeDuermeEstaNoche, quien: "entrevistadas" });
            drawCat("comedor", a.cat.asisteComedor, "asisteComedor", { orden: "natural", base: a.base.asisteComedor, quien: "entrevistadas" });
            drawCat("motivos", a.multi.motivosCalle, "motivosCalle", { base: a.base.motivosCalle, quien: "entrevistadas", multiple: true });
            drawProcedencia(a);
        },
        actividad: (a) => {
            drawCat("educ", a.cat.nivelEducativo, "nivelEducativo", { orden: "natural", base: a.base.nivelEducativo, quien: "entrevistadas" });
            drawCat("actMes", a.cat.actividadDineroUltimoMes, "actividadDineroUltimoMes", { orden: "natural", base: a.base.actividadDineroUltimoMes, quien: "entrevistadas" });
            drawCat("queAct", a.multi.queActividad, "queActividad", { base: a.base.queActividad, quien: "hicieron alguna actividad", multiple: true });
            drawCat("ingreso", a.cat.ingresoAdicional, "ingresoAdicional", { orden: "natural", base: a.base.ingresoAdicional, quien: "entrevistadas" });
            drawCat("tipoIng", a.multi.tipoIngresoAdicional, "tipoIngresoAdicional", { base: a.base.tipoIngresoAdicional, quien: "tienen ingreso adicional", multiple: true });
            drawProgramas(a);
        },
    };

    /* ---------- Filtros, alcance y pestañas ---------- */
    const fProv = $("f-provincia");
    const fMuni = $("f-municipio");
    const fLugar = $("f-lugar");
    const fDesde = $("f-desde");
    const fHasta = $("f-hasta");
    // Provincias y municipios para los filtros: donde hay personas o al menos un operativo (ya recortados por el servidor)
    const LUGARES = [...FILAS, ...OPS];
    const PROVINCIAS = [...new Set(LUGARES.map((x) => x.p))].sort((a, b) => a.localeCompare(b));
    // Un usuario provincial con una sola provincia: queda fija
    const provinciaFija = !ALCANCE.nacional && ALCANCE.provincias.length === 1 ? ALCANCE.provincias[0] : "";
    function llenarFiltros() {
        if (provinciaFija) {
            state.prov = provinciaFija;
        }
        const provs = provinciaFija && !PROVINCIAS.includes(provinciaFija) ? [provinciaFija, ...PROVINCIAS] : PROVINCIAS;
        fProv.innerHTML = (provinciaFija ? "" : "<option value=\"\">Todas las provincias</option>")
            + provs.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
        fProv.value = state.prov;
        fProv.disabled = Boolean(provinciaFija);
        $("nota-provincia").innerHTML = provinciaFija ? "<i class=\"bi bi-lock-fill\" title=\"Fijada por tu alcance territorial\" aria-label=\"Fijada por tu alcance territorial\"></i>" : "";
        const munis = [...new Set(LUGARES.filter((x) => !state.prov || x.p === state.prov).map((x) => x.m))].sort((a, b) => a.localeCompare(b));
        if (state.muni && !munis.includes(state.muni)) {
            state.muni = "";
        }
        fMuni.innerHTML = "<option value=\"\">Todos los municipios</option>" + (state.prov ? munis.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("") : "");
        fMuni.value = state.muni;
        fMuni.disabled = !state.prov;
        fMuni.title = state.prov ? "" : "Elegí primero una provincia";
        [fDesde, fHasta].forEach((i) => { i.min = PRIMER_DIA; i.max = ULTIMO_DIA; });
        fDesde.value = state.desde || PRIMER_DIA;
        fHasta.value = state.hasta || ULTIMO_DIA;
        $("btn-limpiar").disabled = !((!provinciaFija && state.prov) || state.muni || state.fase || state.desde || state.hasta);
    }
    function aplicar() {
        llenarFiltros();
        const filas = filasVista();
        const ops = opsVista();
        const a = agregar(filas);
        a.op = contarOps(ops);
        a._ep = filas.filter((x) => x.f === "espacio_publico").reduce((s, x) => s + x.obs, 0);
        a._da = filas.filter((x) => x.f === "dispositivo_alojamiento").reduce((s, x) => s + x.obs, 0);
        const rango = state.desde || state.hasta ? `${fechaTxt(state.desde || PRIMER_DIA)} al ${fechaTxt(state.hasta || ULTIMO_DIA)}` : "";
        const lugar = state.prov || (ALCANCE.nacional ? "Todo el país" : ALCANCE.provincias.join(", "));
        $("chip-alcance").textContent = [lugar, state.muni, state.fase ? LBL.fase[state.fase] : "", rango].filter(Boolean).join(" · ");
        $("chip-casos").textContent = `${fmt(a.obs)} personas observadas`;
        $("chip-corte").textContent = DATOS.generado ? `Datos en vivo · ${fechaTxt(DATOS.generado.slice(0, 10))} ${DATOS.generado.slice(11, 16)}` : "";
        drawKpis(a);
        document.querySelectorAll(".dc-tablero .dc-tab").forEach((b) => b.classList.toggle("activa", b.dataset.tab === state.tab));
        document.querySelectorAll(".dc-tablero .dc-panel").forEach((p) => p.classList.toggle("dc-oculto", p.dataset.panel !== state.tab));
        DIBUJAR[state.tab](a, filas, ops);
    }
    fProv.addEventListener("change", () => { state.prov = fProv.value; state.muni = ""; aplicar(); });
    fMuni.addEventListener("change", () => { state.muni = fMuni.value; aplicar(); });
    fLugar.addEventListener("change", () => { state.fase = fLugar.value; aplicar(); });
    // Fechas: si "desde" queda después de "hasta" (o al revés), se corre la otra; en el borde del rango = sin límite
    function cambiarFechas(cual) {
        let d = fDesde.value || PRIMER_DIA;
        let h = fHasta.value || ULTIMO_DIA;
        if (d > h) {
            if (cual === "desde") { h = d; } else { d = h; }
        }
        state.desde = d === PRIMER_DIA ? "" : d;
        state.hasta = h === ULTIMO_DIA ? "" : h;
        aplicar();
    }
    fDesde.addEventListener("change", () => cambiarFechas("desde"));
    fHasta.addEventListener("change", () => cambiarFechas("hasta"));
    $("btn-limpiar").addEventListener("click", () => {
        if (!provinciaFija) { state.prov = ""; }
        state.muni = "";
        state.fase = "";
        fLugar.value = "";
        state.desde = "";
        state.hasta = "";
        aplicar();
    });
    $("tabs").addEventListener("click", (ev) => {
        const b = ev.target.closest(".dc-tab");
        if (b) { state.tab = b.dataset.tab; aplicar(); }
    });
    $("paneles").addEventListener("click", (ev) => {
        const b = ev.target.closest(".dc-btn-tabla");
        if (!b) { return; }
        const sec = b.closest(".dc-seccion");
        const wrap = sec.querySelector(".dc-tblwrap");
        const ver = wrap.classList.contains("dc-oculto");
        wrap.classList.toggle("dc-oculto", !ver);
        sec.querySelectorAll(".dc-chart").forEach((ch) => ch.classList.toggle("dc-oculto", ver));
        b.textContent = ver ? "Gráfico" : "Tabla";
        if (ver) {
            refrescarTabla(sec.dataset.id);
        } else if (sec.dataset.id === "mapa" && mapa) {
            mapa.invalidateSize();
        }
    });
    // (i) Cómo se cuenta: se abre y cierra con el ícono, la cruz, Esc o un click afuera
    const btnComo = $("btn-como");
    const panelComo = $("panel-como");
    const verComo = (abrir) => { panelComo.classList.toggle("dc-oculto", !abrir); btnComo.setAttribute("aria-expanded", String(abrir)); };
    btnComo.addEventListener("click", (ev) => { ev.stopPropagation(); verComo(panelComo.classList.contains("dc-oculto")); });
    $("cerrar-como").addEventListener("click", () => { verComo(false); btnComo.focus(); });
    document.addEventListener("click", (ev) => {
        if (!panelComo.classList.contains("dc-oculto") && !panelComo.contains(ev.target)) { verComo(false); }
    });
    document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !panelComo.classList.contains("dc-oculto")) { verComo(false); btnComo.focus(); }
    });
    // ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD: abre con ese rango de fechas (sirve para compartir un link filtrado)
    const qs = new URLSearchParams(window.location.search);
    const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
    if (esFecha(qs.get("desde"))) { state.desde = qs.get("desde"); }
    if (esFecha(qs.get("hasta"))) { state.hasta = qs.get("hasta"); }
    aplicar();
}());
