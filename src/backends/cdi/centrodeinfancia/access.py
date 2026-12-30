from django.shortcuts import get_object_or_404
from django.core.exceptions import ObjectDoesNotExist
from django.db.models import Q

from core.constants import UserGroups
from core.models import Provincia
from iam.roles_cdi import GRUPOS_CDI_LOCALES  # noqa: F401  regla de kernel, reexportada
from iam.roles_cdi import GRUPOS_SIMEPI
from users.models import Profile
from users.services_delegation import effective_delegatable_groups_qs
from users.territorial_scope import (
    apply_territorial_scope,
    get_effective_scopes,
    get_single_full_province_scope_id,
    is_territorial_user,
    user_can_access_territory,
)

GRUPO_CDI_REFERENTE_CENTRO = UserGroups.CDI_REFERENTE_CENTRO
GRUPOS_CDI_TERRITORIALES = GRUPOS_CDI_LOCALES | {UserGroups.SIMEPI_EGP}


def _nombres_grupos_cdi(user):
    if not user or not getattr(user, "is_authenticated", False):
        return set()
    return set(
        user.groups.filter(name__in=GRUPOS_CDI_TERRITORIALES).values_list(
            "name", flat=True
        )
    )


def es_egp_simepi(user):
    """Indica si el usuario tiene el rol provincial habilitado para la descarga."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.groups.filter(name=UserGroups.SIMEPI_EGP).exists()


def get_provincia_completa_unica_egp_id(user):
    """Devuelve la provincia sólo para un EGP con un único alcance completo."""
    if not es_egp_simepi(user):
        return None
    scopes = get_effective_scopes(user)
    if len(scopes) != 1 or not scopes[0].is_full_province:
        return None
    return scopes[0].provincia_id


def get_provincias_completas_egp_ids(user):
    """Devuelve los alcances provinciales completos de un EGP, sin duplicados."""
    if not es_egp_simepi(user):
        return []
    provincia_ids = []
    for scope in get_effective_scopes(user):
        if not scope.is_full_province or scope.provincia_id in provincia_ids:
            continue
        provincia_ids.append(scope.provincia_id)
    return provincia_ids


def actor_puede_delegar_grupo_nombre(user, grupo_nombre):
    """Indica si el usuario puede delegar (asignar) un grupo por nombre.

    Reutiliza el alcance efectivo de delegación; el superusuario puede delegar
    cualquier grupo.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True
    return effective_delegatable_groups_qs(user).filter(name=grupo_nombre).exists()


def puede_generar_usuario_egp(user):
    """Indica si el usuario puede generar referentes provinciales SIMEPI."""
    return actor_puede_delegar_grupo_nombre(user, UserGroups.SIMEPI_EGP)


def usuarios_cdi_activos(centro):
    """Cantidad de usuarios que ocupan cupo en un CDI: activos y suspendidos.

    La baja libera el cupo; la suspensión no, porque se puede reactivar.
    """
    from centrodeinfancia.models import AccesoCDI  # noqa: PLC0415

    return (
        AccesoCDI.objects.filter(centro=centro)
        .exclude(estado=AccesoCDI.Estado.BAJA)
        .count()
    )


def usuarios_cdi_restantes(centro):
    """Cupo restante de usuarios referentes para un CDI."""
    from centrodeinfancia.models import AccesoCDI  # noqa: PLC0415

    return max(
        0,
        AccesoCDI.LIMITE_USUARIOS_POR_CENTRO - usuarios_cdi_activos(centro),
    )


def puede_gestionar_referentes_cdi(user, centro):
    """Indica si el usuario gestiona referentes dentro del alcance del CDI."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if not actor_puede_delegar_grupo_nombre(user, GRUPO_CDI_REFERENTE_CENTRO):
        return False
    if user.is_superuser:
        return True
    if not is_territorial_user(user):
        return False

    return user_can_access_territory(
        user,
        provincia_id=centro.provincia_id,
        municipio_id=getattr(centro, "municipio_id", None),
        localidad_id=getattr(centro, "localidad_id", None),
    )


def es_responsable_cdi(user, centro):
    """Indica si el usuario es el referente responsable vigente del CDI."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    from centrodeinfancia.models import AccesoCDI  # noqa: PLC0415

    return AccesoCDI.objects.filter(
        centro=centro, user=user, activo=True, es_responsable=True
    ).exists()


def puede_administrar_usuarios_cdi(user, centro):
    """Quién maneja la botonera de usuarios del CDI (generar, suspender, baja).

    Quien gestiona referentes en el territorio (EGP, superusuario) y el
    referente responsable del propio CDI. Los demás referentes no.
    """
    return puede_gestionar_referentes_cdi(user, centro) or es_responsable_cdi(
        user, centro
    )


def puede_generar_usuario_cdi(user, centro):
    """Habilita el alta de referentes si el actor administra el CDI y hay cupo."""
    return (
        puede_administrar_usuarios_cdi(user, centro)
        and usuarios_cdi_restantes(centro) > 0
    )


def puede_ver_credenciales_cdi(user, centro):
    """Limita credenciales al propio referente asociado o al superusuario."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True

    from centrodeinfancia.models import AccesoCDI  # noqa: PLC0415

    return AccesoCDI.objects.filter(centro=centro, user=user, activo=True).exists()


def puede_ver_usuarios_cdi(user, centro):
    """Quién ve los referentes asociados a un CDI.

    Incluye a quien puede gestionarlos dentro de su alcance territorial y a
    quien puede ver sus propias credenciales.
    """
    return puede_gestionar_referentes_cdi(user, centro) or puede_ver_credenciales_cdi(
        user, centro
    )


def get_provincia_usuario(user):
    if not user or not user.is_authenticated:
        return None

    user_id = getattr(user, "pk", None)
    if user_id:
        profile = (
            Profile.objects.select_related("provincia").filter(user_id=user_id).first()
        )
        if profile and profile.provincia:
            return profile.provincia

    try:
        provincia = user.profile.provincia
    except (AttributeError, ObjectDoesNotExist):
        provincia = None
    if provincia:
        return provincia

    provincia_id = get_single_full_province_scope_id(user)
    if not provincia_id:
        return None
    return Provincia.objects.filter(pk=provincia_id).first()


def _sibling_territorial_lookup(provincia_lookup, sibling):
    parts = provincia_lookup.split("__")
    if parts[-1] == "provincia_id":
        parts[-1] = f"{sibling}_id"
        return "__".join(parts)
    if parts[-1] == "provincia":
        parts[-1] = sibling
        return "__".join(parts)
    return None


def aplicar_filtro_provincia_usuario(queryset, user, provincia_lookup="provincia"):
    if is_territorial_user(user):
        return apply_territorial_scope(
            queryset,
            user,
            provincia_lookup=provincia_lookup,
            municipio_lookup=_sibling_territorial_lookup(provincia_lookup, "municipio"),
            localidad_lookup=_sibling_territorial_lookup(provincia_lookup, "localidad"),
        )

    provincia_usuario = get_provincia_usuario(user)
    if provincia_usuario:
        return queryset.filter(**{provincia_lookup: provincia_usuario})

    return apply_territorial_scope(
        queryset,
        user,
        provincia_lookup=provincia_lookup,
        municipio_lookup=_sibling_territorial_lookup(provincia_lookup, "municipio"),
        localidad_lookup=_sibling_territorial_lookup(provincia_lookup, "localidad"),
    )


def get_object_scoped_por_provincia_or_404(
    queryset,
    user,
    *args,
    provincia_lookup="provincia",
    **kwargs,
):
    scoped_queryset = aplicar_filtro_provincia_usuario(
        queryset,
        user,
        provincia_lookup=provincia_lookup,
    )
    return get_object_or_404(scoped_queryset, *args, **kwargs)


def ids_centros_referente(user):
    """IDs de CDIs donde el usuario es referente (tiene AccesoCDI).

    Devuelve la lista de centros con acceso activo si el usuario es referente
    (tiene al menos un `AccesoCDI`, activo o histórico); `None` si no lo es,
    para que aplique el filtro provincial existente.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return None

    from centrodeinfancia.models import AccesoCDI  # noqa: PLC0415

    user_id = getattr(user, "pk", None)
    if not user_id:
        return None

    if not AccesoCDI.objects.filter(user_id=user_id).exists():
        return None
    return list(
        AccesoCDI.objects.filter(user_id=user_id, activo=True).values_list(
            "centro_id", flat=True
        )
    )


def ids_centros_trabajador(user):
    """IDs de CDIs donde el usuario está vinculado como trabajador."""
    if not user or not getattr(user, "is_authenticated", False):
        return None

    from centrodeinfancia.models import Trabajador  # noqa: PLC0415

    user_id = getattr(user, "pk", None)
    if not user_id:
        return None
    if not Trabajador.objects.filter(usuario_id=user_id).exists():
        return None
    return list(
        Trabajador.objects.filter(usuario_id=user_id).values_list(
            "centro_id", flat=True
        )
    )


# Compatibilidad interna para los callers existentes del módulo. Los helpers
# públicos permiten reutilizar las mismas reglas de vigencia en integraciones.
_ids_centros_referente = ids_centros_referente
_ids_centros_trabajador = ids_centros_trabajador


def es_auditor_simepi(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return False
    group_names = set(user.groups.values_list("name", flat=True))
    if {
        UserGroups.SIMEPI_ADMINISTRADOR,
        UserGroups.SIMEPI_ANALISTA_DATOS,
    } & group_names:
        return False
    return UserGroups.SIMEPI_AUDITORIA in group_names


# Fuerza de Trabajo (#2943): quién ve los trabajadores de un CDI.
GRUPOS_SIMEPI_VEN_TRABAJADORES = frozenset(
    (
        UserGroups.SIMEPI_ADMINISTRADOR,
        UserGroups.SIMEPI_EQUIPO_NACIONAL,
        UserGroups.SIMEPI_AUDITORIA,
        UserGroups.SIMEPI_EGP,
        UserGroups.SIMEPI_ANALISTA_DATOS,
    )
)
FUNCIONES_CDI_VEN_TRABAJADORES = frozenset(("director_coordinador", "administrativo"))
GRUPOS_NACIONALES_GESTION_TRABAJADORES = frozenset(
    (UserGroups.SIMEPI_ADMINISTRADOR, UserGroups.SIMEPI_EQUIPO_NACIONAL)
)
ACCIONES_GESTION_TRABAJADORES = frozenset(("add", "change", "delete"))


def ids_centros_trabajadores_visibles(user):
    """CDI cuyos trabajadores puede ver ``user``; ``None`` = todos los de su alcance.

    - Superusuario y SIMEPI Administrador, Equipo Nacional, Auditoría, EGP y
      Analista de datos: todos (el alcance territorial lo aplica quien busca el
      centro).
    - Referente CDI: los centros con su acceso activo.
    - Trabajador CDI: los centros donde su legajo vinculado es del subcomponente
      CDI con función Director/a o coordinador/a o Administrativo/a.
    - Resto o vínculo incompleto: ninguno.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return set()
    if user.is_superuser:
        return None
    grupos = set(user.groups.values_list("name", flat=True))
    if grupos & GRUPOS_SIMEPI_VEN_TRABAJADORES:
        return None

    return _ids_cdi_con_rol_local_trabajadores(user, grupos)


def _ids_cdi_con_rol_local_trabajadores(user, grupos):
    from centrodeinfancia.models import AccesoCDI, Trabajador  # noqa: PLC0415

    ids = set()
    if UserGroups.CDI_REFERENTE_CENTRO in grupos:
        ids |= set(
            AccesoCDI.objects.filter(user=user, activo=True).values_list(
                "centro_id", flat=True
            )
        )
    if UserGroups.CDI_TRABAJADOR in grupos:
        ids |= set(
            Trabajador.objects.filter(
                usuario=user,
                subcomponente="cdi",
                funcion_cdi__in=FUNCIONES_CDI_VEN_TRABAJADORES,
            ).values_list("centro_id", flat=True)
        )
    return ids


def puede_ver_trabajadores_cdi(user, centro):
    """Regla única de la Fuerza de Trabajo (#2943) para un CDI ya acotado por alcance."""
    ids = ids_centros_trabajadores_visibles(user)
    return ids is None or centro.pk in ids


def acciones_gestion_trabajadores_cdi(user, centro):
    """Acciones autorizadas sobre un CDI ya acotado por la regla de lectura."""
    if not user or not getattr(user, "is_authenticated", False):
        return set()
    acciones = {
        accion
        for accion in ACCIONES_GESTION_TRABAJADORES
        if user.has_perm(f"centrodeinfancia.{accion}_trabajador")
    }
    if not acciones or user.is_superuser:
        return acciones
    if not user.groups.filter(name=UserGroups.SIMEPI_ANALISTA_DATOS).exists():
        return acciones

    # En ambientes existentes Analista puede conservar permisos de escritura.
    # Cada acción debe estar concedida por otro grupo en su propio alcance.
    grupos_gestores = GRUPOS_NACIONALES_GESTION_TRABAJADORES | {
        UserGroups.SIMEPI_EGP,
        UserGroups.CDI_REFERENTE_CENTRO,
        UserGroups.CDI_TRABAJADOR,
    }
    permisos = user.groups.filter(
        name__in=grupos_gestores,
        permissions__content_type__app_label="centrodeinfancia",
        permissions__content_type__model="trabajador",
        permissions__codename__in=[f"{accion}_trabajador" for accion in acciones],
    ).values_list("name", "permissions__codename")

    acciones_por_grupo = {}
    for grupo, codename in permisos:
        acciones_por_grupo.setdefault(grupo, set()).add(codename.split("_", 1)[0])

    autorizadas = set()
    for grupo, concedidas in acciones_por_grupo.items():
        if grupo in GRUPOS_NACIONALES_GESTION_TRABAJADORES:
            autorizado = True
        elif grupo == UserGroups.SIMEPI_EGP:
            autorizado = (
                is_territorial_user(user)
                and aplicar_filtro_provincia_usuario(
                    type(centro).objects.filter(pk=centro.pk), user
                ).exists()
            )
        else:
            autorizado = centro.pk in _ids_cdi_con_rol_local_trabajadores(user, {grupo})
        if autorizado:
            autorizadas.update(concedidas)
    return autorizadas & acciones


PERMISO_CAMBIAR_ESTADO_CDI = "centrodeinfancia.cambiar_estado_centrodeinfancia"


def puede_cambiar_estado_cdi(user):
    """Estado del CDI (#2945): superusuario y los grupos sembrados con el permiso.

    El permiso lo tienen SIMEPI Administrador, Equipo Nacional y EGP
    (users/bootstrap/groups_seed.py). El alcance territorial de EGP lo aplica la
    búsqueda acotada del centro (``get_object_scoped_cdi_or_404``).
    """
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.has_perm(PERMISO_CAMBIAR_ESTADO_CDI)


PERMISO_CAMBIAR_DIAS_APERTURA_CDI = (
    "centrodeinfancia.cambiar_dias_apertura_centrodeinfancia"
)


def puede_cambiar_dias_apertura_cdi(user, centro):
    """Quién declara los días de apertura de ``centro`` (#3013).

    Necesita el permiso, que la semilla da a SIMEPI EGP, CDI - Referente centro y
    CDI - Trabajador, y además el mismo corte por CDI que la Fuerza de Trabajo
    (#2943): el referente, en los CDI con su acceso activo; el trabajador, solo
    donde es Director/a o coordinador/a o Administrativo/a. El superusuario
    puede siempre. El alcance territorial de EGP lo aplica la búsqueda acotada
    del centro (``get_object_scoped_cdi_or_404``).
    """
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if not user.has_perm(PERMISO_CAMBIAR_DIAS_APERTURA_CDI):
        return False
    return puede_ver_trabajadores_cdi(user, centro)


PERMISO_CORREGIR_DIAS_APERTURA_CDI = (
    "centrodeinfancia.corregir_dias_apertura_centrodeinfancia"
)


def puede_corregir_dias_apertura_cdi(user):
    """Quién corrige un mes ya cargado de días de apertura (#3013).

    Superusuario y SIMEPI Administrador (el único grupo sembrado con el
    permiso). El alcance lo aplica la búsqueda acotada del centro.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.has_perm(PERMISO_CORREGIR_DIAS_APERTURA_CDI)


def ids_centros_dias_apertura_visibles(user):
    """CDI cuyos días de apertura puede ver; None = todos dentro de su alcance.

    Se conserva la regla del legajo: un trabajador con otra función solo puede
    ver el dato en los CDI donde otro de sus roles lo autoriza.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return set()
    if user.is_superuser:
        return None
    grupos = set(user.groups.values_list("name", flat=True))
    if UserGroups.CDI_TRABAJADOR not in grupos:
        return None
    if grupos & (GRUPOS_SIMEPI_VEN_TRABAJADORES | {UserGroups.SIMEPI_ANALISTA_DATOS}):
        return None
    return ids_centros_trabajadores_visibles(user)


def puede_ver_dias_apertura_cdi(user, centro):
    """Visibilidad del dato para un CDI ya acotado por alcance (#3013)."""
    ids = ids_centros_dias_apertura_visibles(user)
    return ids is None or centro.pk in ids


def aplicar_visibilidad_dias_apertura_cdi(queryset, user):
    """Acota a los CDI cuyo dato es visible sin reemplazar el alcance del queryset."""
    ids = ids_centros_dias_apertura_visibles(user)
    return queryset if ids is None else queryset.filter(pk__in=ids)


def tiene_alcance_simepi_nacional(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    return user.groups.filter(
        name__in=(
            UserGroups.SIMEPI_ADMINISTRADOR,
            UserGroups.SIMEPI_ANALISTA_DATOS,
            UserGroups.SIMEPI_EQUIPO_NACIONAL,
            UserGroups.SIMEPI_AUDITORIA,
        )
    ).exists()


def es_referente_cdi(user):
    """Indica si el usuario está vinculado como referente de algún CDI."""
    return _ids_centros_referente(user) is not None


def aplicar_scope_centros_cdi(
    queryset,
    user,
    *,
    id_lookup="id",
    provincia_lookup="provincia",
):
    """Acota un queryset según el alcance del usuario.

    - No autenticado o rol CDI incompleto: sin resultados.
    - Superusuario y roles SIMEPI nacionales: sin restricción.
    - EGP: sólo los centros de su alcance territorial.
    - Referente CDI: solo sus centros con `AccesoCDI` activo.
    - Trabajador CDI: solo los centros donde su FK `usuario` está vinculado.
    - Resto: filtro provincial existente (sin cambios de comportamiento).
    """
    if not user or not getattr(user, "is_authenticated", False):
        return queryset.none()
    if tiene_alcance_simepi_nacional(user):
        return queryset

    group_names = _nombres_grupos_cdi(user)
    referente_ids = _ids_centros_referente(user)
    trabajador_ids = _ids_centros_trabajador(user)
    if referente_ids is not None or trabajador_ids is not None:
        centro_ids = set(referente_ids or []) | set(trabajador_ids or [])
        return queryset.filter(**{f"{id_lookup}__in": centro_ids})

    # Un rol de centro sin su vínculo operativo nunca debe caer al alcance
    # provincial/genérico: ante una configuración incompleta falla cerrado.
    if group_names & GRUPOS_CDI_LOCALES:
        return queryset.none()

    # EGP es necesariamente territorial. Si el perfil o sus alcances faltan,
    # no puede heredar el comportamiento global de un usuario no territorial.
    if UserGroups.SIMEPI_EGP in group_names and not is_territorial_user(user):
        return queryset.none()

    return aplicar_filtro_provincia_usuario(
        queryset,
        user,
        provincia_lookup=provincia_lookup,
    )


def aplicar_scope_usuarios_cdi(queryset, user):
    """Interseca el alcance de Usuarios con la jurisdicción SIMEPI/CDI.

    La delegación de grupos sigue decidiendo qué roles puede administrar el
    actor. Este filtro agrega dónde deben estar vinculados esos usuarios:
    provincia para EGP y CDI puntual para Referente/Trabajador.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return queryset.none()
    if tiene_alcance_simepi_nacional(user):
        return queryset
    if not _nombres_grupos_cdi(user):
        return queryset

    from centrodeinfancia.models import (  # noqa: PLC0415
        AccesoCDI,
        CentroDeInfancia,
        Trabajador,
    )

    centros = aplicar_scope_centros_cdi(CentroDeInfancia.objects.all(), user)
    referentes_ids = AccesoCDI.objects.filter(
        centro_id__in=centros.values("pk"),
        activo=True,
    ).values("user_id")
    trabajadores_ids = Trabajador.objects.filter(
        centro_id__in=centros.values("pk"),
        usuario_id__isnull=False,
    ).values("usuario_id")

    return queryset.filter(
        Q(pk=user.pk) | Q(pk__in=referentes_ids) | Q(pk__in=trabajadores_ids)
    ).distinct()


def get_object_scoped_cdi_or_404(
    queryset,
    user,
    *args,
    id_lookup="id",
    provincia_lookup="provincia",
    **kwargs,
):
    scoped_queryset = aplicar_scope_centros_cdi(
        queryset,
        user,
        id_lookup=id_lookup,
        provincia_lookup=provincia_lookup,
    )
    return get_object_or_404(scoped_queryset, *args, **kwargs)


# Formulario de Calidad (200_CalidadCDI). El centro ya llega acotado por
# `aplicar_scope_centros_cdi`; acá sólo se decide por rol dentro del centro.


def es_director_cdi(user, centro):
    """Indica si el usuario es el trabajador Director vinculado al CDI."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    from centrodeinfancia.models import Trabajador  # noqa: PLC0415

    return Trabajador.objects.filter(
        centro=centro, usuario=user, rol=Trabajador.Rol.DIRECTOR
    ).exists()


def puede_editar_formulario_calidad(user, centro):
    """Completa el formulario el referente del CDI o su Director."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True
    if es_auditor_simepi(user):
        return False
    return puede_ver_credenciales_cdi(user, centro) or es_director_cdi(user, centro)


def puede_ver_formularios_calidad(user, centro):
    """Ven los envíos todos los perfiles salvo los trabajadores no directores."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if puede_editar_formulario_calidad(user, centro):
        return True
    group_names = set(user.groups.values_list("name", flat=True))
    solo_trabajador = UserGroups.CDI_TRABAJADOR in group_names and not (
        group_names & (GRUPOS_SIMEPI | {UserGroups.CDI_REFERENTE_CENTRO})
    )
    return not solo_trabajador
