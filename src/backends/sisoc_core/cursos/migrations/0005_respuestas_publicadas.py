from django.db import migrations


def incorporar_respuestas(apps, schema_editor):
    Curso = apps.get_model("cursos", "Curso")
    cursos = Curso.objects.using(schema_editor.connection.alias)
    for curso in cursos.select_for_update().filter(publicado__isnull=False).iterator():
        preguntas_publicadas = curso.publicacion.get("evaluacion", {}).get(
            "preguntas", []
        )
        if not preguntas_publicadas:
            continue
        preguntas_guardadas = (
            {pregunta["id"]: pregunta for pregunta in curso.preguntas}
            if curso.actualizado <= curso.publicado
            else {}
        )
        for pregunta in preguntas_publicadas:
            guardada = preguntas_guardadas.get(pregunta["id"])
            coincide = (
                guardada
                and guardada["enunciado"] == pregunta["enunciado"]
                and guardada["opciones"] == pregunta["opciones"]
            )
            pregunta["correctas"] = guardada["correctas"] if coincide else None
        cursos.filter(pk=curso.pk).update(publicacion=curso.publicacion)


def quitar_respuestas(apps, schema_editor):
    Curso = apps.get_model("cursos", "Curso")
    cursos = Curso.objects.using(schema_editor.connection.alias)
    for curso in cursos.select_for_update().filter(publicado__isnull=False).iterator():
        preguntas = curso.publicacion.get("evaluacion", {}).get("preguntas", [])
        if preguntas:
            for pregunta in preguntas:
                pregunta.pop("correctas", None)
            cursos.filter(pk=curso.pk).update(publicacion=curso.publicacion)


class Migration(migrations.Migration):
    dependencies = [("cursos", "0004_curso_activo_cursocambio")]
    operations = [
        migrations.RunPython(incorporar_respuestas, quitar_respuestas, atomic=True)
    ]
