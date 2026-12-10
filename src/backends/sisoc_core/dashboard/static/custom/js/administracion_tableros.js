/* Administración de tableros (rol "Equipo de Datos"). Sin onclick ni style en el HTML (CSP).
   Los datos llegan por json_script: "adm-catalogo" (por tablero: id, nombre y "acepta", los alcances que
   aplica: ["nacional","provincia"], ["nacional"] o []) y "adm-guia-pasos" (ayuda guiada de la pantalla).
   Los códigos (A2, G8, M…) remiten a docs/registro del cambio. */
(function () {
  "use strict";
  const ETIQUETA_USO = { filtra: "Filtra por provincia", entrada: "Power BI: solo la entrada", anterior: "Todavía con permiso anterior", "sin-url": "Sin URL" };
  const ETIQUETA_ALCANCE = { nacional: "Nacional", provincia: "Provincia", cdi: "CDI" };

  function normalizar(texto) { return (texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  /* A2/A3 · Filtro del catálogo y grupos plegables */
  function iniciarCatalogo(tabla, form) {
    const texto = form.querySelector("[data-adm-texto]");
    const uso = form.querySelector("[data-adm-uso]");
    const estado = form.querySelector("[data-adm-estado-filtro]");
    const vacio = document.querySelector("[data-adm-sin-resultados]");
    function aplicar() {
      const q = normalizar(texto.value.trim());
      let visibles = 0;
      tabla.querySelectorAll("tr[data-tablero]").forEach(function (fila) {
        const d = fila.dataset;
        const grupoAbierto = tabla.querySelector('tr.adm-grupo[data-grupo="' + d.grupo + '"]')?.getAttribute("aria-expanded") !== "false";
        const coincide = (!q || normalizar(d.buscar).includes(q))
          && (!uso.value || d.uso === uso.value)
          && (!estado.value || (d.estado || "").split(" ").includes(estado.value));
        fila.hidden = !coincide || (!q && !uso.value && !estado.value && !grupoAbierto);
        if (coincide) visibles++;
      });
      tabla.querySelectorAll("tr.adm-grupo, tr.adm-subgrupo").forEach(function (cab) {
        const sel = cab.classList.contains("adm-grupo") ? '[data-grupo="' + cab.dataset.grupo + '"]' : '[data-sub="' + cab.dataset.sub + '"]';
        const hay = [...tabla.querySelectorAll("tr[data-tablero]" + sel)].some(function (f) {
          const d = f.dataset;
          return (!q || normalizar(d.buscar).includes(q)) && (!uso.value || d.uso === uso.value) && (!estado.value || (d.estado || "").split(" ").includes(estado.value));
        });
        cab.hidden = !hay || (cab.classList.contains("adm-subgrupo") && tabla.querySelector('tr.adm-grupo[data-grupo="' + cab.dataset.grupo + '"]')?.getAttribute("aria-expanded") === "false" && !q && !uso.value && !estado.value);
      });
      vacio.hidden = visibles > 0;
    }
    tabla.addEventListener("click", function (e) {
      const boton = e.target.closest("tr.adm-grupo button");
      if (!boton) return;
      const fila = boton.closest("tr");
      const abierto = fila.getAttribute("aria-expanded") !== "false";
      // Un grupo abierto por vez: abrir uno pliega los demás
      if (!abierto) tabla.querySelectorAll("tr.adm-grupo").forEach(function (g) {
        g.setAttribute("aria-expanded", "false");
        g.querySelector("button").setAttribute("aria-expanded", "false");
      });
      fila.setAttribute("aria-expanded", String(!abierto));
      boton.setAttribute("aria-expanded", String(!abierto));
      aplicar();
    });
    [texto, uso, estado].forEach(function (c) { c.addEventListener("input", aplicar); });
    aplicar();
  }

  /* G8 · Aviso al salir sin guardar. Vale para TODO formulario con botón de
     guardar (data-adm-sin-guardar): Dar acceso, Sumar a la audiencia, Cambiar nombre, Editar tablero,
     Crear audiencia. Cada uno se compara con cómo cargó: si cambió algo y no se envió, al irse (Volver,
     menú, otro link, cerrar la pestaña) el navegador pregunta antes. El texto lo pone el navegador
     ("¿Salir del sitio? Es posible que los cambios no se guarden") y no se puede cambiar.
     Si se vuelve a dejar como estaba, o se envía, deja de avisar. Los buscadores que solo filtran
     (data-adm-no-cuenta) no cuentan. En un modal, "Cancelar" descarta y cierra sin preguntar; cerrarlo con cambios por X, Esc o clic afuera
     muestra adentro "Tenés cambios sin guardar · Descartar · Seguir editando". */
  const VIGILADOS = new Set();
  function foto(form) {
    return JSON.stringify([...form.elements].filter(function (el) {
      return (el.name || el.id) && !el.disabled && !el.closest("[data-adm-no-cuenta]") && !el.matches("[data-adm-no-cuenta], button, [type=button], [type=submit]");
    }).map(function (el) {
      if (el.type === "checkbox" || el.type === "radio") return el.checked;
      if (el.multiple) return [...el.selectedOptions].map(function (o) { return o.value; }).sort();
      return el.value.trim();
    }));
  }
  function iniciarAvisoSinGuardar(form) {
    form._admFoto = foto(form);
    VIGILADOS.add(form);
    form.addEventListener("submit", function () { form._admFoto = foto(form); });   // al guardar, lo actual pasa a ser lo guardado
  }
  function tieneCambios(form) { return document.contains(form) && foto(form) !== form._admFoto; }
  function hayCambiosSinGuardar(dentro) {
    return [...VIGILADOS].some(function (f) { return (!dentro || dentro.contains(f)) && tieneCambios(f); });
  }
  /* D3 · Editar el acceso a UN tablero (persona o audiencia). La ventana muestra todo lo que tiene
     (todo el país, provincias y CDI, se pueden combinar); al guardar se manda todo y el servidor
     cambia solo lo distinto: lo que no se tocó queda igual.
     El botón Editar trae: data-tablero, data-tablero-id, data-titulo, data-nacional ("1"),
     data-provincias (nombres separados por "|"), data-cdis (ids) y, si corresponde, data-por-audiencia. */
  function iniciarEditarAlcance(modal, catalogo) {
    const form = modal.querySelector("form");
    const porId = new Map(catalogo.map(function (t) { return [String(t.id), t]; }));
    const titulo = modal.querySelector(".modal-title");
    const nota = modal.querySelector("[data-adm-por-audiencia]");
    const avisos = modal.querySelector("[data-adm-avisos]");
    const dif = modal.querySelector("[data-adm-diferencia]");
    let tablero = null, antes = [];
    function tipos() { return [...form.querySelectorAll('input[name="tipos"]:checked')].map(function (i) { return i.value; }); }
    function unidades() {
      const marcados = tipos();
      let lista = [];
      if (marcados.includes("nacional")) lista.push("Todo el país");
      if (marcados.includes("provincia")) lista = lista.concat([...form.querySelectorAll('[data-alcance="provincia"] input[type=checkbox]:checked')].map(function (c) { return c.dataset.nombre; }));
      if (marcados.includes("cdi")) { const sel = form.querySelector('[data-alcance="cdi"] select'); lista = lista.concat([...sel.selectedOptions].map(function (o) { return o.textContent; })); }
      return lista;
    }
    function aviso(texto) { const p = document.createElement("p"); p.textContent = texto; avisos.appendChild(p); }
    function actualizar() {
      const marcados = tipos();
      form.querySelectorAll("[data-alcance]").forEach(function (c) {
        c.hidden = !marcados.includes(c.dataset.alcance);
        c.querySelectorAll("select, input").forEach(function (s) { s.disabled = c.hidden; });
      });
      avisos.replaceChildren();
      if (tablero && marcados.length) {
        if (!tablero.acepta.length) aviso("Este tablero todavía usa el permiso anterior: el cambio se guarda pero no cambia lo que la persona ve.");
        else marcados.filter(function (t) { return !tablero.acepta.includes(t); }).forEach(function (t) {
          aviso("Este tablero no aplica " + ETIQUETA_ALCANCE[t] + " (solo " + tablero.acepta.map(function (a) { return ETIQUETA_ALCANCE[a]; }).join(" o ") + "): eso no le da acceso.");
        });
      }
      if (marcados.includes("nacional") && marcados.length > 1) aviso("Con Todo el país ya ve todo: lo demás queda guardado pero no suma.");
      const ahora = unidades();
      const suma = ahora.filter(function (u) { return !antes.includes(u); });
      const saca = antes.filter(function (u) { return !ahora.includes(u); });
      dif.replaceChildren();
      // Quitar todo solo si se ve el aviso (si el pedido llega incompleto, el servidor no borra nada)
      form.querySelector('[name="quitar_todo"]').value = !marcados.length ? "1" : "";
      if (!ahora.length) { dif.append("Sin nada marcado, al guardar ", Object.assign(document.createElement("strong"), { textContent: "se quita el acceso a este tablero" }), "."); return; }
      if (!suma.length && !saca.length) { dif.textContent = "Sin cambios."; return; }
      const partes = [];
      if (suma.length) partes.push("se suma " + suma.join(", "));
      if (saca.length) partes.push("se quita " + saca.join(", "));
      dif.append(Object.assign(document.createElement("strong"), { textContent: "Cambios: " }), partes.join(" · ") + ". Lo demás queda igual.");
    }
    modal.addEventListener("show.bs.modal", function (e) {
      const b = e.relatedTarget;
      if (!b) return;
      tablero = porId.get(b.dataset.tableroId) || null;
      titulo.textContent = b.dataset.titulo || "Editar acceso a " + b.dataset.tablero;
      form.reset();
      const campoTablero = form.querySelector('[name="tablero"]');
      if (campoTablero) campoTablero.value = b.dataset.tableroId || "";
      const provincias = (b.dataset.provincias || "").split("|").filter(Boolean);
      const cdis = (b.dataset.cdis || "").split("|").filter(Boolean);
      const marcar = { nacional: b.dataset.nacional === "1", provincia: provincias.length > 0, cdi: cdis.length > 0 };
      form.querySelectorAll('input[name="tipos"]').forEach(function (i) { i.checked = marcar[i.value]; });
      form.querySelectorAll('[data-alcance="provincia"] input[type=checkbox]').forEach(function (c) { c.checked = provincias.includes(c.dataset.nombre); });
      // CDI: se cargan como opciones elegidas los que ya tiene (el buscador trae los demás)
      const selCdi = form.querySelector('[data-alcance="cdi"] select');
      if (selCdi) {
        if (selCdi.dataset.urlCdi) {
          selCdi.replaceChildren();
          cdis.forEach(function (id) { selCdi.appendChild(new Option("CDI " + id, id, true, true)); });
        } else {
          [...selCdi.options].forEach(function (o) { o.selected = cdis.includes(o.value); });
        }
        if (window.jQuery) window.jQuery(selCdi).trigger("change");
      }
      nota.hidden = !b.dataset.porAudiencia;
      nota.textContent = b.dataset.porAudiencia || "";
      actualizar();
      antes = unidades();
      actualizar();
      form._admFoto = foto(form);   // lo que tiene hoy es el punto de partida del aviso de "sin guardar"
    });
    form.addEventListener("change", actualizar);
    form.addEventListener("click", function (e) {
      const b = e.target.closest("[data-adm-marcar]");
      if (!b) return;
      b.closest("[data-alcance]").querySelectorAll("input[type=checkbox]").forEach(function (c) { c.checked = b.dataset.admMarcar === "todas"; });
      actualizar();
    });
  }

  window.addEventListener("beforeunload", function (e) {
    if (!hayCambiosSinGuardar()) return;
    e.preventDefault();
    e.returnValue = "";
  });
  // Modales: no se cierran con cambios sin preguntar
  function iniciarModalSinGuardar(modal) {
    const form = modal.querySelector("form");
    if (!form) return;
    iniciarAvisoSinGuardar(form);
    const aviso = document.createElement("div");
    aviso.className = "adm-sin-guardar";
    aviso.hidden = true;
    aviso.innerHTML = '<span>Tenés cambios sin guardar.</span><button type="button" class="btn btn-sm btn-outline-danger" data-adm-descartar>Descartar</button><button type="button" class="btn btn-sm btn-secondary" data-adm-seguir>Seguir editando</button>';
    modal.querySelector(".modal-footer").before(aviso);
    let salir = false;
    // "Cancelar" ya es decir "no guardes": descarta y cierra sin preguntar
    // (en window y en captura: Bootstrap escucha data-bs-dismiss en document, también en captura,
    //  y tiene que correr esto antes que su cierre)
    window.addEventListener("click", function (e) {
      const b = e.target.closest && e.target.closest("[data-adm-cancelar]");
      if (!b || !modal.contains(b)) return;
      form.reset();
      form.dispatchEvent(new Event("change", { bubbles: true }));
      salir = true;
    }, true);
    modal.addEventListener("hide.bs.modal", function (e) {
      if (salir || !tieneCambios(form)) { salir = false; aviso.hidden = true; return; }
      e.preventDefault();
      aviso.hidden = false;
    });
    // Cerrada la ventana, no queda nada pendiente (se guardó, se canceló o no había cambios):
    // sin esto, Cancelar deja el formulario distinto de la foto y la página avisa al salir.
    modal.addEventListener("hidden.bs.modal", function () { form._admFoto = foto(form); });
    aviso.addEventListener("click", function (e) {
      if (e.target.matches("[data-adm-seguir]")) { aviso.hidden = true; return; }
      if (!e.target.matches("[data-adm-descartar]")) return;
      form.reset();                                   // vuelve a como cargó
      form.dispatchEvent(new Event("change", { bubbles: true }));
      salir = true;
      window.bootstrap.Modal.getOrCreateInstance(modal).hide();
    });
  }

  /* G2 · Confirmación antes de quitar */
  function iniciarQuitar() {
    const modal = document.getElementById("confirmar-quitar");
    if (!modal || !window.bootstrap) return;
    const instancia = bootstrap.Modal.getOrCreateInstance(modal);
    const titulo = modal.querySelector(".modal-title");
    const nota = modal.querySelector("[data-adm-quitar-nota]");
    let pendiente = null;   // formulario POST del botón tocado: se envía solo al confirmar
    document.addEventListener("click", function (e) {
      const boton = e.target.closest("[data-adm-quitar]");
      if (!boton) return;
      e.preventDefault();
      pendiente = boton.closest("form");
      modal.querySelector("[data-adm-quitar-texto]").textContent = boton.dataset.admQuitar;
      titulo.textContent = boton.dataset.admQuitarTitulo || "¿Quitar este acceso?";
      if (nota) nota.textContent = boton.dataset.admQuitarNota || nota.dataset.porDefecto;
      instancia.show();
    });
    modal.querySelector("[data-adm-quitar-confirmar]").addEventListener("click", function () {
      if (!pendiente) return;
      this.disabled = true;
      pendiente.submit();
    });
    modal.addEventListener("hidden.bs.modal", function () {
      pendiente = null;
      modal.querySelector("[data-adm-quitar-confirmar]").disabled = false;
    });
  }

  /* G15 · "Ver N más" en listas largas dentro de una celda: muestra u oculta el resto (span[data-adm-mas] anterior) */
  function iniciarVerMas() {
    document.addEventListener("click", function (e) {
      const b = e.target.closest("[data-adm-ver-mas]");
      if (!b) return;
      const resto = b.parentNode.querySelector("[data-adm-mas]");
      const abrir = resto.hidden;
      resto.hidden = !abrir;
      b.setAttribute("aria-expanded", String(abrir));
      b.textContent = abrir ? "Ver menos" : b.dataset.mas;
    });
  }

  /* G12 · Botón "Sumar" del encabezado: abre y cierra su panel */
  function iniciarSumar() {
    document.addEventListener("click", function (e) {
      const b = e.target.closest("[data-adm-sumar]");
      if (!b) return;
      const panel = document.getElementById(b.getAttribute("aria-controls"));
      const abrir = panel.hidden;
      panel.hidden = !abrir;
      b.setAttribute("aria-expanded", String(abrir));
      if (abrir) { const f = panel.querySelector("input:not([type=hidden]):not([hidden]), select, textarea"); if (f) f.focus({ preventScroll: true }); }
    });
  }

  /* M · Ayuda guiada .
     El "?" del título ([data-adm-guia]) oscurece todo menos lo que explica y va paso a paso.
     Pasos de la pantalla: json_script id "adm-guia-pasos" = [{sel, abrir?, titulo, texto}].
       sel    = selector de lo que se ilumina (si hay varios, el primero visible; si no hay, se saltea)
       abrir  = selector del botón "Sumar…" cuyo panel hay que abrir para ese paso; al salir se cierran
                los paneles que abrió la guía (la tapa no deja tocar nada, así que no quedan cambios).
     Textos con textContent (nunca HTML). Posición con el.style (CSSOM): no choca con la CSP. */
  function iniciarGuia(leerPasos) {
    leerPasos = leerPasos || function () {
      const n = document.getElementById("adm-guia-pasos");
      return n ? JSON.parse(n.textContent) : [];
    };
    let pasos = [], n = -1, abiertos = [], volverA = null, luz, card, tapa;
    const visible = function (el) { return !!el && el.getClientRects().length > 0; };
    function elemento(p) {
      if (p.abrir) {
        const b = document.querySelector(p.abrir);
        if (b && b.getAttribute("aria-expanded") !== "true") { b.click(); abiertos.push(b); }
      }
      return Array.prototype.find.call(document.querySelectorAll(p.sel), visible) || null;
    }
    function ubicar() {
      if (n < 0) return;
      const el = Array.prototype.find.call(document.querySelectorAll(pasos[n].sel), visible);
      if (!el) return;
      const b = el.getBoundingClientRect(), m = 6;
      const top = Math.max(b.top, 8), bot = Math.min(b.bottom, innerHeight - 8);
      const r = { top: top, bottom: Math.max(bot, top + 30), left: b.left, right: b.right };
      Object.assign(luz.style, { top: (r.top - m) + "px", left: (r.left - m) + "px", width: (r.right - r.left + 2 * m) + "px", height: (r.bottom - r.top + 2 * m) + "px" });
      const w = card.offsetWidth, h = card.offsetHeight, gap = 16;
      let x, y;
      if (r.right + gap + w < innerWidth - 8) { x = r.right + gap; y = r.top; }            // a la derecha
      else if (r.bottom + gap + h < innerHeight - 8) { x = r.left; y = r.bottom + gap; }   // abajo
      else if (r.top - gap - h > 8) { x = r.left; y = r.top - gap - h; }                   // arriba
      else { x = r.left - gap - w; y = r.top; }                                            // a la izquierda
      card.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px";
      card.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";
    }
    function ir(i, dir) {
      let el = null;
      while (i >= 0 && i < pasos.length) { el = elemento(pasos[i]); if (el) break; i += dir; }
      if (!el) { if (n < 0 || dir > 0) cerrar(); return; }
      n = i;
      const ult = n === pasos.length - 1;
      card.classList.add("oculta");
      card.innerHTML = '<div class="adm-guia-n"></div><h4 id="adm-guia-tit"></h4><p></p><div class="adm-guia-botones">' +
        '<button type="button" class="adm-guia-salir" data-adm-guia-ir="x">Salir</button>' +
        (n ? '<button type="button" data-adm-guia-ir="-1">Anterior</button>' : "") +
        '<button type="button" class="adm-guia-pri" data-adm-guia-ir="' + (ult ? "x" : "1") + '">' + (ult ? "Terminar" : "Siguiente") + "</button></div>";
      card.querySelector(".adm-guia-n").textContent = "Paso " + (n + 1) + " de " + pasos.length;
      card.querySelector("h4").textContent = pasos[n].titulo;
      card.querySelector("p").textContent = pasos[n].texto;
      el.scrollIntoView({ block: "center" });
      requestAnimationFrame(function () {
        ubicar();
        setTimeout(function () { card.classList.remove("oculta"); card.querySelector(".adm-guia-pri").focus({ preventScroll: true }); }, 150);
      });
    }
    function teclas(e) {
      if (n < 0) return;
      if (e.key === "Escape") { e.preventDefault(); cerrar(); }
      else if (e.key === "ArrowRight") ir(Math.min(n + 1, pasos.length - 1), 1);
      else if (e.key === "ArrowLeft" && n > 0) ir(n - 1, -1);
      else if (e.key === "Tab") {   // el foco no sale de la tarjeta
        const bs = card.querySelectorAll("button"), pri = bs[0], ult = bs[bs.length - 1];
        if (e.shiftKey && document.activeElement === pri) { e.preventDefault(); ult.focus(); }
        else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
      }
    }
    function abrir(boton) {
      pasos = leerPasos() || [];
      if (!pasos.length) return;
      volverA = boton; abiertos = [];
      tapa = document.createElement("div"); tapa.className = "adm-guia-tapa";
      luz = document.createElement("div"); luz.className = "adm-guia-luz";
      card = document.createElement("div"); card.className = "adm-guia-card oculta";
      card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.setAttribute("aria-labelledby", "adm-guia-tit");
      document.body.append(tapa, luz, card);
      document.addEventListener("keydown", teclas);
      window.addEventListener("resize", ubicar);
      window.addEventListener("scroll", ubicar, { passive: true });
      n = -1;
      ir(0, 1);
    }
    function cerrar() {
      if (!card) return;
      [tapa, luz, card].forEach(function (e) { e.remove(); });
      card = null; n = -1;
      document.removeEventListener("keydown", teclas);
      window.removeEventListener("resize", ubicar);
      window.removeEventListener("scroll", ubicar);
      abiertos.forEach(function (b) { if (b.getAttribute("aria-expanded") === "true") b.click(); });
      abiertos = [];
      if (volverA) volverA.focus({ preventScroll: true });
    }
    document.addEventListener("click", function (e) {
      const g = e.target.closest("[data-adm-guia]");
      if (g) { abrir(g); return; }
      const b = e.target.closest("[data-adm-guia-ir]");
      if (!b) return;
      const v = b.dataset.admGuiaIr;
      if (v === "x") cerrar(); else ir(n + Number(v), Number(v));
    });
  }

  /* Arranque en las pantallas de Administración de tableros (sin scripts en línea: CSP).
     Cada pantalla trae lo que usa; lo que no está, no se inicia. */
  function leerJson(id) {
    const nodo = document.getElementById(id);
    return nodo ? JSON.parse(nodo.textContent) : null;
  }
  function iniciarPantalla() {
    iniciarSumar();
    iniciarVerMas();
    iniciarQuitar();
    iniciarGuia();
    const tabla = document.querySelector("[data-adm-catalogo]");
    const filtro = document.querySelector("[data-adm-filtro-catalogo]");
    if (tabla && filtro) iniciarCatalogo(tabla, filtro);
    const editar = document.getElementById("editar-acceso");
    if (editar) {
      iniciarEditarAlcance(editar, leerJson("adm-catalogo") || []);
      const selCdi = editar.querySelector('[data-alcance="cdi"] select');
      if (selCdi && window.refreshSelect2Element) {
        window.refreshSelect2Element(selCdi, {
          dropdownParent: window.jQuery ? window.jQuery(editar) : undefined,
          placeholder: "Buscar CDI",
          ajax: { url: selCdi.dataset.urlCdi, delay: 250, data: function (p) { return { q: p.term || "", page: p.page || 1 }; } }
        });
        window.jQuery(selCdi).on("change", function () { selCdi.closest("form").dispatchEvent(new Event("change", { bubbles: true })); });
      }
    }
    // F · buscador de personas para sumar a la audiencia (nombre, apellido, usuario o email)
    const altaMiembros = document.getElementById("alta-miembros-audiencia");
    if (altaMiembros && window.refreshSelect2Element) {
      window.refreshSelect2Element(altaMiembros.elements.usuarios, {
        placeholder: "Buscar personas",
        minimumInputLength: 1,
        ajax: { url: altaMiembros.dataset.urlBusqueda, delay: 250, data: function (p) { return { q: p.term || "" }; } }
      });
    }
    document.querySelectorAll("form[data-adm-sin-guardar]").forEach(iniciarAvisoSinGuardar);
    document.querySelectorAll(".modal[data-adm-sin-guardar-modal]").forEach(iniciarModalSinGuardar);
    // G13: "Filas por página" se aplica al elegir (sin JS queda el botón Aplicar)
    document.querySelectorAll("select[data-adm-auto-enviar]").forEach(function (sel) {
      sel.addEventListener("change", function () { sel.form.submit(); });
    });
    // El formulario con errores del servidor vuelve abierto (panel "Sumar…" o ventana)
    const reabrir = document.querySelector("[data-adm-reabrir]");
    if (reabrir) reabrir.click();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciarPantalla);
  else iniciarPantalla();

  window.AdministracionTableros = { iniciarGuia: iniciarGuia, iniciarVerMas: iniciarVerMas, iniciarSumar: iniciarSumar, iniciarEditarAlcance: iniciarEditarAlcance, hayCambiosSinGuardar: hayCambiosSinGuardar, iniciarAvisoSinGuardar: iniciarAvisoSinGuardar, iniciarModalSinGuardar: iniciarModalSinGuardar, iniciarCatalogo: iniciarCatalogo, iniciarQuitar: iniciarQuitar,  ETIQUETA_USO: ETIQUETA_USO };
})();
