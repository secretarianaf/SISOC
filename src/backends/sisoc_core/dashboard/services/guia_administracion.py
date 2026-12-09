"""Pasos de la ayuda guiada ("?") de cada pantalla de Administración de tableros.

Cada paso: ``sel`` (lo que se ilumina; si no hay nada visible, se saltea), ``abrir``
(botón cuyo panel hay que abrir para mostrarlo; la guía lo cierra al salir), ``titulo``
y ``texto``. Llegan a la página por ``json_script`` y los usa ``iniciarGuia`` de
``administracion_tableros.js``. Si cambia un botón o una regla, cambiar también acá.
"""

PRIMER_GRUPO = "[data-adm-catalogo] tr.adm-grupo button"

PASOS = {
    "catalogo": (
        {
            "sel": ".adm-resumen",
            "titulo": "Por dónde empezar",
            "texto": "Desde acá vas a Personas (buscar a alguien y ver o cambiar lo que ve), "
            "a Audiencias (grupos que ven los mismos tableros) o al catálogo de abajo.",
        },
        {
            "sel": "[data-adm-filtro-catalogo]",
            "titulo": "Buscar un tablero",
            "texto": "Escribí el nombre del tablero o del grupo, o filtrá por cómo usa "
            "los accesos o por estado.",
        },
        {
            "sel": "[data-adm-catalogo] tr.adm-grupo",
            "titulo": "Grupos",
            "texto": "Los tableros van agrupados como en el menú. Tocá un grupo para "
            "abrirlo; se abre uno por vez.",
        },
        {
            "sel": "[data-adm-catalogo] tr[data-tablero] .adm-estado",
            "abrir": PRIMER_GRUPO,
            "titulo": "Cómo usa los accesos",
            "texto": "Filtra por provincia: acepta todo el país o provincias. Power BI, "
            "solo la entrada: solo sirve Todo el país. Todavía con permiso anterior: lo "
            "que se asigne no cambia nada hasta que se conecte. La leyenda de abajo lo "
            "explica.",
        },
        {
            "sel": "[data-adm-catalogo] tr[data-tablero] td.text-end",
            "abrir": PRIMER_GRUPO,
            "titulo": "Cambiar el tablero",
            "texto": "El lápiz cambia el nombre, si está activo y si aparece en el menú. "
            "La cantidad de personas lleva a la lista de quienes lo ven.",
        },
    ),
    "personas": (
        {
            "sel": '[aria-labelledby="c-buscar"]',
            "titulo": "Buscar a alguien",
            "texto": "Por nombre, apellido, usuario o email. Podés filtrar por tablero o "
            "por si tiene accesos o no.",
        },
        {
            "sel": '[aria-labelledby="c-res"] .table-responsive',
            "titulo": "Resultado",
            "texto": "Qué tableros ve cada persona (propios y por audiencia) y de qué "
            "audiencias forma parte.",
        },
        {
            "sel": '[aria-labelledby="c-res"] tbody td:last-child .btn',
            "titulo": "Ver o dar accesos",
            "texto": "Ver accesos (o Dar acceso, si todavía no tiene) abre su ficha para "
            "sumar, cambiar o quitar tableros.",
        },
    ),
    "persona": (
        {
            "sel": ".adm-intro",
            "titulo": "La persona",
            "texto": "Usuario y email. Su rol en SISOC no cambia desde acá: solo los "
            "tableros que ve.",
        },
        {
            "sel": '[aria-labelledby="d-ve"] .table-responsive',
            "titulo": "Qué ve hoy",
            "texto": "Cada tablero, qué parte de los datos ve y por qué: propio o por una "
            'audiencia. "Cómo se aplica" avisa si una asignación no tiene efecto.',
        },
        {
            "sel": '[aria-labelledby="d-ve"] .adm-acciones:has(button)',
            "titulo": "Cambiar o quitar",
            "texto": "El lápiz cambia lo que ve de ese tablero; el tacho se lo quita (pide "
            'confirmar). Lo que viene por audiencia dice "Se cambia en la audiencia".',
        },
        {
            "sel": '[aria-controls="d-dar-panel"]',
            "titulo": "Sumar un tablero",
            "texto": "Para darle tableros que todavía no ve.",
        },
        {
            "sel": "#d-dar-panel",
            "abrir": '[aria-controls="d-dar-panel"]',
            "titulo": "Tableros y qué parte de los datos",
            "texto": "Elegí los tableros y qué parte de los datos (todo el país, "
            "provincias o CDI). Vale para todos los tableros elegidos: para alcances "
            "distintos, hacé dos cargas.",
        },
        {
            "sel": '[aria-labelledby="d-aud"]',
            "titulo": "Sus audiencias",
            "texto": "Las audiencias de las que forma parte y qué le da cada una. Para "
            "sacarla de una audiencia, entrá a la audiencia.",
        },
    ),
    "audiencias": (
        {
            "sel": ".adm-explica",
            "titulo": "Qué es una audiencia",
            "texto": "Un grupo de personas que ven los mismos tableros. Conviene cuando "
            "varias personas necesitan el mismo acceso.",
        },
        {
            "sel": '[aria-controls="e-crear-panel"]',
            "titulo": "Crear una audiencia",
            "texto": "Abre el formulario acá mismo.",
        },
        {
            "sel": "#e-crear-panel",
            "abrir": '[aria-controls="e-crear-panel"]',
            "titulo": "Nombre",
            "texto": "Poné un nombre que no se repita y tocá Crear audiencia. Te lleva a "
            "la audiencia nueva para darle tableros y sumarle personas.",
        },
        {
            "sel": '[aria-labelledby="e-tit"] .table-responsive',
            "titulo": "Las audiencias",
            "texto": "Cuántas personas tiene cada una y qué tableros da. El engranaje abre "
            "la audiencia para gestionarla.",
        },
    ),
    "tablero": (
        {
            "sel": ".adm-sobre",
            "titulo": "Sobre este tablero",
            "texto": "Dónde está en el menú, cómo usa los accesos y cuánta gente lo ve.",
        },
        {
            "sel": '[aria-controls="b-per-panel"]',
            "titulo": "Dar acceso a personas",
            "texto": "Elegí personas (o pegá una lista) y qué parte de los datos. Lo que "
            "ya tenían queda igual.",
        },
        {
            "sel": '[aria-labelledby="b-per"] .table-responsive',
            "titulo": "Quién lo ve por su cuenta",
            "texto": "Una fila por persona. El lápiz cambia lo que ve y el tacho se lo saca.",
        },
        {
            "sel": '[aria-labelledby="b-aud"]',
            "titulo": "Audiencias",
            "texto": "Las audiencias que dan este tablero. Lo que cambies acá afecta a "
            "todas sus personas.",
        },
    ),
    "audiencia": (
        {
            "sel": ".adm-renombrar",
            "titulo": "Cambiar nombre",
            "texto": "Le cambia el nombre a la audiencia sin tocar sus accesos.",
        },
        {
            "sel": '[aria-controls="f-tab-panel"]',
            "titulo": "Darle tableros",
            "texto": "Lo que da la audiencia lo reciben todas sus personas, también las "
            "que se sumen después.",
        },
        {
            "sel": "#f-tab-panel",
            "abrir": '[aria-controls="f-tab-panel"]',
            "titulo": "Tableros y qué parte de los datos",
            "texto": "Elegí los tableros y qué parte de los datos. Para alcances "
            "distintos, hacé dos cargas.",
        },
        {
            "sel": '[aria-labelledby="f-tab"] .adm-acciones:has(button)',
            "titulo": "Cambiar o quitar un tablero",
            "texto": "El lápiz cambia lo que da en ese tablero y el tacho lo saca. Los dos "
            "afectan a todas las personas de la audiencia.",
        },
        {
            "sel": '[aria-controls="f-miem-panel"]',
            "titulo": "Sumar personas",
            "texto": "Las personas que sumes reciben lo que da la audiencia. Acá no se "
            "elige qué parte de los datos.",
        },
        {
            "sel": "#f-miem-panel",
            "abrir": '[aria-controls="f-miem-panel"]',
            "titulo": "Elegir personas",
            "texto": "Buscalas por usuario y tocá Sumar a la audiencia.",
        },
        {
            "sel": '[aria-labelledby="f-miem"] td:has(.adm-ico-quitar)',
            "titulo": "Sacar a alguien",
            "texto": "El tacho la saca de la audiencia. Si tiene el mismo tablero por otro "
            "lado, lo sigue viendo.",
        },
    ),
}


def pasos_guia(pantalla):
    """Lista de pasos de la pantalla (vacía si no tiene guía)."""
    return [dict(paso) for paso in PASOS.get(pantalla, ())]
