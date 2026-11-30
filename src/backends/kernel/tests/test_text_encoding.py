import pytest

from core.services.text_encoding import (
    contains_mojibake_marker,
    repair_utf8_mojibake,
    repair_utf8_mojibake_values,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Jos\u00c3\u00a9", "José"),
        ("Mu\u00c3\u00b1oz", "Muñoz"),
        ("Dell \u00c3\u201clio", "Dell Ólio"),
        ("\u00c3\x81ngel", "Ángel"),
        ("O\u00e2\u20ac\u2122Connor", "O’Connor"),
        ("\u00f0\u0178\u02dc\u20ac", "😀"),
        ("Ángel Jos\u00c3\u00a9", "Ángel José"),
        ("Jos\u00c3\u0192\u00c2\u00a9", "José"),
        ("Dariel Lu\u00e3\u0081N", "Dariel Luán"),
        ("Lautaro Isa\u00e3\u00adAs", "Lautaro Isaías"),
        ("Sim\u00e3\u00b3N Emiliano", "Simón Emiliano"),
        ("Benicio Tom\u00e3\u00a1S", "Benicio Tomás"),
        ("Elias Valent\u00e3\u00adN", "Elias Valentín"),
        ("Santino Agust\u00e3\u00adN", "Santino Agustín"),
        ("Francisco Nicol\u00e3\u00a1S", "Francisco Nicolás"),
        ("Xiomara Jazm\u00e3\u00adN", "Xiomara Jazmín"),
        ("L\u00e3\u00adA Aitana", "Lía Aitana"),
        ("Geovanni Le\u00e3\u00b3N Daniel", "Geovanni León Daniel"),
        ("ÁNabelle", "Ánabelle"),
        ("McDonald Isa\u00e3\u00adAs", "McDonald Isaías"),
        ("McDonald-Isa\u00e3\u00adAs", "McDonald-Isaías"),
        ("Ana-ÁNabelle", "Ana-Ánabelle"),
    ],
)
def test_repair_utf8_mojibake_repara_secuencias_validas(raw, expected):
    assert repair_utf8_mojibake(raw) == expected


@pytest.mark.parametrize(
    "text",
    [
        "José Muñoz",
        "São Tomé",
        "João",
        "Donatto Simón",
        "Álvarez",
        "ÁNGEL",
        "ÆGon",
        "ØYstein",
        "Nombre \u00c3",
        "Texto con reemplazo \ufffd",
        "Texto ASCII",
    ],
)
def test_repair_utf8_mojibake_preserva_texto_no_reparable(text):
    assert repair_utf8_mojibake(text) == text


def test_repair_utf8_mojibake_es_idempotente():
    repaired = repair_utf8_mojibake("Ángel Jos\u00c3\u0192\u00c2\u00a9")

    assert repaired == "Ángel José"
    assert repair_utf8_mojibake(repaired) == repaired


def test_repair_utf8_mojibake_values_recorre_payload_sin_cambiar_claves():
    payload = {
        "apellido": "Mu\u00c3\u00b1oz",
        "domicilio": {"calle": "Pe\u00c3\u00b1a"},
        "otros": ["Jos\u00c3\u00a9", 3, None],
    }

    assert repair_utf8_mojibake_values(payload) == {
        "apellido": "Muñoz",
        "domicilio": {"calle": "Peña"},
        "otros": ["José", 3, None],
    }


def test_contains_mojibake_marker_detecta_casos_no_reparables():
    assert contains_mojibake_marker("Texto \ufffd") is True
    assert contains_mojibake_marker("Texto correcto") is False


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("MU&#209;OZ", "MUÑOZ"),
        ("Mu&#241;oz", "Muñoz"),
        # title() corta la palabra en la referencia: se normaliza ese token.
        ("Mu&#241;Oz", "Muñoz"),
        ("Brisa Mu&#327;Oz", "Brisa Muňoz"),
        ("Jos&#233; Mu&#xF1;oz", "José Muñoz"),
        ("Jos&#XE9;", "José"),
        ("&#193;Ngel", "Ángel"),
        ("D&#39;Angelo", "D'Angelo"),
        # Un signo decodificado no dispara la normalización del token.
        ("d&#39;Angelo", "d'Angelo"),
        ("Calle 12 N&#176; 345", "Calle 12 N° 345"),
    ],
)
def test_repair_utf8_mojibake_decodifica_referencias_numericas(raw, expected):
    assert repair_utf8_mojibake(raw) == expected
    assert repair_utf8_mojibake(expected) == expected


@pytest.mark.parametrize(
    "text",
    [
        # Símbolos de marcado, entidades con nombre y referencias inválidas.
        "&#60;script&#62;",
        "A &#38; B",
        "&#38;#209;",
        "Mu&ntilde;oz",
        "Depto #209; piso 3",
        "Lote &#5;",
        "&#99999999;",
        "&#x110000;",
        "&#209",
    ],
)
def test_repair_utf8_mojibake_preserva_referencias_no_textuales(text):
    assert repair_utf8_mojibake(text) == text
