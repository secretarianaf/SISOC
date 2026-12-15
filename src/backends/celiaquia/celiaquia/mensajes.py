"""Texto de error para mostrar a quien usa el modulo (D7)."""


def texto_de_error(exc) -> str:
    """Une los mensajes de un error en una frase legible.

    `str(ValidationError("x"))` da `['x']`; aca se usan los mensajes tal cual,
    sin corchetes ni HTML, y se separan como oraciones.
    """

    mensajes = [str(m).strip() for m in getattr(exc, "messages", None) or [] if m]
    if not mensajes:
        unico = getattr(exc, "message", None) or exc
        return str(unico).strip()
    return " ".join(m if m.endswith((".", "!", "?")) else f"{m}." for m in mensajes)
