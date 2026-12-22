import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Autocomplete from "@mui/material/Autocomplete";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import ReplayIcon from "@mui/icons-material/Replay";
import { normalizarFechaEditable } from "@sisoc/ui";
import {
  ConfirmDialog,
  DataTable,
  RowAction,
  RowActions,
  useNotify,
} from "@sisoc/ui/ds";
import { camposInvalidosDeError, mensajeDeError } from "@sisoc/api";
import type { RegistroErroneo } from "@sisoc/api";
import { api } from "../api";
import {
  erroresDeRegistro,
  etiquetaDeCampo,
  normalizarTexto,
  personaDeRegistro,
} from "./nuevoExpediente/erroresRegistro";

type Fila = Record<string, string>;

/** Solo el texto humano del 400: `invalid_fields` se usa para marcar campos, no para mostrarse. */
const detalleDeError = (error: unknown): string => {
  const data = (error as { response?: { data?: { detail?: unknown } } })?.response?.data;
  return typeof data?.detail === "string" && data.detail
    ? data.detail
    : mensajeDeError(error);
};

/** Los campos de fecha se muestran y se editan en DD/MM/YYYY. */
const esFecha = (campo: string) => campo.startsWith("fecha_");

const OBLIGATORIOS_RESPONSABLE = [
  "apellido_responsable", "nombre_responsable", "documento_responsable",
  "fecha_nacimiento_responsable", "sexo_responsable", "nacionalidad_responsable",
  "municipio_responsable", "localidad_responsable",
];

/**
 * `datos_raw` es la fila cruda del Excel: sus claves son las columnas.
 *
 * Las fechas vienen como las dejo el archivo (`2000-06-25 00:00:00`), asi que se
 * normalizan para que el formulario sea legible. El back acepta los dos
 * formatos, pero un timestamp crudo en un input no se puede corregir a ojo.
 */
const filaDe = (registro: RegistroErroneo): Fila => {
  const crudo = (registro.datos_raw ?? {}) as Record<string, unknown>;
  const campos = Object.keys(crudo);
  if (campos.length === 0) return {};
  return Object.fromEntries(
    [...new Set([...campos, ...OBLIGATORIOS_RESPONSABLE])].map((k) => {
      const v = crudo[k];
      const texto = v == null ? "" : String(v);
      return [k, esFecha(k) ? normalizarFechaEditable(texto) : texto];
    }),
  );
};

const ETIQUETAS_EDITOR: Record<string, string> = {
  municipio: "Municipio (ID)",
  localidad: "Localidad (ID)",
  documento: "Documento (CUIL)",
  documento_responsable: "CUIL responsable",
  nacionalidad_responsable: "Nacionalidad responsable",
  municipio_responsable: "Municipio responsable",
};

/** Columnas obligatorias del beneficiario (el responsable se completa entero o no se carga). */
const OBLIGATORIOS = new Set([
  "apellido",
  "nombre",
  "documento",
  "fecha_nacimiento",
  "sexo",
  "nacionalidad",
  "municipio",
  "localidad",
  "calle",
  "altura",
  "codigo_postal",
]);

const etiqueta = (campo: string, responsableRequerido: boolean) => {
  const base = ETIQUETAS_EDITOR[campo] ?? etiquetaDeCampo(campo);
  const requerido = OBLIGATORIOS.has(campo)
    || (responsableRequerido && OBLIGATORIOS_RESPONSABLE.includes(campo));
  return requerido ? `${base} *` : base;
};

/** Catálogos para corregir filas sin conocer los IDs internos. */
const CAMPOS_CATALOGO = [
  "sexo",
  "nacionalidad",
  "municipio",
  "localidad",
  "sexo_responsable",
  "nacionalidad_responsable",
  "municipio_responsable",
];

const CAMPO_LOCALIDAD_RESPONSABLE = "localidad_responsable";

function ModalEdicion({
  registro,
  expedienteId,
  onCerrar,
}: {
  registro: RegistroErroneo;
  expedienteId: number;
  onCerrar: () => void;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [valores, setValores] = useState<Fila>(() => filaDe(registro));
  const [invalidos, setInvalidos] = useState<string[]>(
    () => registro.invalid_fields ?? [],
  );
  // Mensaje de la ultima validacion: al principio el de la fila, despues el
  // que devuelve el back al guardar. Las marcas siguen siempre al ultimo.
  const [mensajeVigente, setMensajeVigente] = useState(registro.mensaje_error ?? "");
  const [error, setError] = useState("");

  const catalogos = useQuery({
    queryKey: ["catalogos"],
    queryFn: () => api.expedientes.catalogos(),
    staleTime: Infinity,
  });
  const municipios = useQuery({
    queryKey: ["municipios", expedienteId],
    queryFn: () => api.expedientes.municipios(expedienteId),
    staleTime: Infinity,
  });
  // El Excel trae el nombre ("ARGENTINA") y el desplegable maneja ids: si el
  // valor no es un id de la lista, se preselecciona la opcion con ese nombre.
  const resolverPorNombre = (
    valor: string,
    lista: { id: number; nombre: string }[],
    admiteInicial = false,
  ) => {
    if (!valor || lista.some((o) => String(o.id) === valor)) return valor;
    const buscado = normalizarTexto(valor);
    const exactas = lista.filter((o) => normalizarTexto(o.nombre) === buscado);
    if (exactas.length === 1) return String(exactas[0].id);
    // El Excel abrevia el sexo ("F", "M"): una letra que identifica una sola opcion.
    if (admiteInicial && exactas.length === 0 && buscado.length === 1) {
      const porInicial = lista.filter((o) => normalizarTexto(o.nombre).startsWith(buscado));
      if (porInicial.length === 1) return String(porInicial[0].id);
    }
    return valor;
  };
  // Las localidades son 15.394: se piden solo las del municipio elegido, y solo
  // si ese municipio existe de verdad. El Excel suele traer un codigo de otro
  // sistema ("40"), y pedir localidades de un municipio inexistente no sirve.
  const municipioElegido = resolverPorNombre(
    valores.municipio ?? "",
    municipios.data ?? [],
  );
  const municipioId = Number(municipioElegido);
  const municipioValido = (municipios.data ?? []).some(
    (m) => m.id === municipioId,
  );
  const localidades = useQuery({
    queryKey: ["localidades", municipioId],
    queryFn: () =>
      api.expedientes.localidades(expedienteId, { municipio: municipioId }),
    enabled: municipioValido,
    staleTime: Infinity,
  });

  const municipioResponsableElegido = resolverPorNombre(
    valores.municipio_responsable ?? "",
    municipios.data ?? [],
  );
  const municipioResponsableId = Number(municipioResponsableElegido);
  const municipioResponsableValido = (municipios.data ?? []).some(
    (m) => m.id === municipioResponsableId,
  );
  const localidadesResponsable = useQuery({
    queryKey: ["localidades-responsable", expedienteId, municipioResponsableValido ? municipioResponsableId : null],
    queryFn: () =>
      api.expedientes.localidades(
        expedienteId,
        municipioResponsableValido ? { municipio: municipioResponsableId } : undefined,
      ),
    enabled: CAMPO_LOCALIDAD_RESPONSABLE in valores,
    staleTime: Infinity,
  });

  const opciones = useMemo(
    () => ({
      sexo: catalogos.data?.sexos ?? [],
      nacionalidad: catalogos.data?.nacionalidades ?? [],
      municipio: municipios.data ?? [],
      sexo_responsable: catalogos.data?.sexos ?? [],
      nacionalidad_responsable: catalogos.data?.nacionalidades ?? [],
      municipio_responsable: municipios.data ?? [],
      localidad: (localidades.data ?? []).map((l) => ({
        id: l.localidad_id,
        nombre: l.localidad_nombre,
      })),
      localidad_responsable: (localidadesResponsable.data ?? [])
        .filter((l) => !municipioResponsableValido || l.municipio_id === municipioResponsableId)
        .map((l) => ({ id: l.localidad_id, nombre: l.localidad_nombre })),
    }),
    [catalogos.data, municipios.data, localidades.data, localidadesResponsable.data, municipioResponsableValido, municipioResponsableId],
  );

  // Valores con los catalogos ya resueltos por nombre: lo que se ve y lo que se envia.
  const efectivos = useMemo(() => {
    const resultado: Fila = { ...valores };
    for (const campo of CAMPOS_CATALOGO) {
      if (campo in resultado)
        resultado[campo] = resolverPorNombre(
          resultado[campo],
          opciones[campo as keyof typeof opciones],
          campo === "sexo" || campo === "sexo_responsable",
        );
    }
    if ("localidad" in resultado)
      resultado.localidad = resolverPorNombre(resultado.localidad, opciones.localidad);
    if (CAMPO_LOCALIDAD_RESPONSABLE in resultado)
      resultado[CAMPO_LOCALIDAD_RESPONSABLE] = resolverPorNombre(
        resultado[CAMPO_LOCALIDAD_RESPONSABLE],
        opciones.localidad_responsable,
      );
    return resultado;
  }, [valores, opciones]);

  const guardar = useMutation({
    mutationFn: () =>
      api.expedientes.actualizarRegistroErroneo(
        expedienteId,
        registro.id,
        efectivos,
      ),
    onSuccess: (resumen) => {
      queryClient.invalidateQueries({
        queryKey: ["expediente", expedienteId, "registros-erroneos"],
      });
      queryClient.invalidateQueries({
        queryKey: ["expediente", expedienteId, "legajos"],
      });
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
      if ((resumen?.errores ?? 0) > 0) {
        // La fila se corrigio pero no se pudo procesar: sigue en la lista.
        const detalle = (resumen.errores_detalle ?? []).join(" · ");
        setInvalidos([]);
        setMensajeVigente(detalle);
        setError(detalle || "La fila se guardó pero no se pudo procesar.");
        return;
      }
      notify(
        (resumen?.excluidos ?? 0) > 0
          ? `Fila ${registro.fila_excel} corregida: no se creó el legajo porque la persona ya figura en otra carga`
          : `Fila ${registro.fila_excel} corregida: se creó el legajo`,
      );
      onCerrar();
    },
    onError: (e) => {
      // El back devuelve el detalle y los campos que hay que resaltar.
      const detalle = detalleDeError(e);
      setError(detalle);
      setMensajeVigente(detalle);
      setInvalidos(camposInvalidosDeError(e));
    },
  });

  const cambiar = (campo: string, valor: string) =>
    setValores((previo) => ({
      ...previo,
      [campo]: valor,
      // Cambiar de municipio invalida la localidad elegida.
      ...(campo === "municipio" ? { localidad: "" } : {}),
      ...(campo === "municipio_responsable" && !(localidadesResponsable.data ?? []).some(
        (localidad) => String(localidad.localidad_id) === previo.localidad_responsable
          && String(localidad.municipio_id) === valor,
      ) ? { localidad_responsable: "" } : {}),
    }));


  const responsableRequerido =
    Object.entries(efectivos).some(([campo, valor]) =>
      campo.endsWith("_responsable") && Boolean(valor.trim())
    ) || (registro.mensaje_error ?? "").includes("debe tener un responsable");
  const persona = personaDeRegistro(registro);
  const erroresPorCampo = useMemo(
    () =>
      new Map(
        erroresDeRegistro({
          ...registro,
          mensaje_error: mensajeVigente,
          // campo_error describe el error original de la fila, no uno nuevo.
          campo_error:
            mensajeVigente === (registro.mensaje_error ?? "") ? registro.campo_error : "",
          invalid_fields: invalidos,
        }).map((e) => [e.campo, e.texto]),
      ),
    [registro, mensajeVigente, invalidos],
  );
  const enError = useMemo(() => {
    const marcados = new Set([...erroresPorCampo.keys(), ...invalidos]);
    // "responsable" no es una columna: se marcan los obligatorios que faltan.
    if (marcados.delete("responsable"))
      OBLIGATORIOS_RESPONSABLE.filter((c) => c in efectivos && !efectivos[c].trim()).forEach(
        (c) => marcados.add(c),
      );
    return marcados;
  }, [erroresPorCampo, invalidos, efectivos]);
  const textoDeError = (campo: string) => {
    const texto = erroresPorCampo.get(campo);
    return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : undefined;
  };
  const campos = Object.keys(valores).sort(
    (x, y) => Number(enError.has(y)) - Number(enError.has(x)),
  );

  return (
    <ConfirmDialog
      open
      title={`Corregir la fila ${registro.fila_excel} del Excel`}
      body={`${persona.nombre}. Corregí los campos marcados: al guardar, la fila se vuelve a validar y, si está bien, se crea el legajo.`}
      confirmLabel="Guardar y validar"
      loading={guardar.isPending}
      confirmDisabled={campos.length === 0}
      onConfirm={() => guardar.mutate()}
      onClose={onCerrar}
    >
      <>
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Grid container spacing={2} sx={{ mt: 1 }}>
          {campos.map((campo) => {
            const esCatalogo = CAMPOS_CATALOGO.includes(campo);
            const lista = esCatalogo
              ? opciones[campo as keyof typeof opciones]
              : [];
            // El valor del Excel puede no estar en el catalogo (un codigo de
            // otro sistema). Se muestra vacio para obligar a elegir uno valido,
            // que es justo lo que destraba la importacion.
            const valorActual = efectivos[campo] ?? "";
            const enLista = lista.some((o) => String(o.id) === valorActual);

            if (campo === CAMPO_LOCALIDAD_RESPONSABLE) {
              const lista = (localidadesResponsable.data ?? []).filter(
                (localidad) => !municipioResponsableValido
                  || localidad.municipio_id === municipioResponsableId,
              );
              const elegida =
                lista.find((l) => String(l.localidad_id) === valorActual) ?? null;
              return (
                <Grid key={campo} size={{ xs: 12, sm: 6 }}>
                  <Autocomplete
                    options={lista}
                    value={elegida}
                    // El municipio se repite entre provincias y los nombres de
                    // localidad tambien: se muestra el municipio para desambiguar.
                    getOptionLabel={(o) =>
                      `${o.localidad_nombre} (${o.municipio_nombre})`
                    }
                    isOptionEqualToValue={(o, v) =>
                      o.localidad_id === v.localidad_id
                    }
                    onChange={(_, o) =>
                      cambiar(campo, o ? String(o.localidad_id) : "")
                    }
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        size="small"
                        label={etiqueta(campo, responsableRequerido)}
                        error={enError.has(campo)}
                        helperText={
                          valorActual && !elegida
                            ? `El archivo traía "${valorActual}": elegí la localidad`
                            : textoDeError(campo)
                        }
                      />
                    )}
                  />
                </Grid>
              );
            }

            return (
              <Grid key={campo} size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  select={esCatalogo}
                  label={etiqueta(campo, responsableRequerido)}
                  value={esCatalogo && !enLista ? "" : valorActual}
                  error={enError.has(campo)}
                  disabled={campo === "localidad" && !municipioValido}
                  placeholder={esFecha(campo) ? "DD/MM/AAAA" : undefined}
                  helperText={
                    esFecha(campo)
                      ? "Formato DD/MM/AAAA"
                      : campo === "localidad" && !municipioValido
                        ? "Elegí primero un municipio válido"
                      : esCatalogo && valorActual && !enLista
                        ? `El archivo traía "${valorActual}": elegí el valor correcto`
                        : textoDeError(campo)
                  }
                  onChange={(e) => cambiar(campo, e.target.value)}
                >
                  {esCatalogo
                    ? lista.map((o) => (
                        <MenuItem key={o.id} value={String(o.id)}>
                          {o.nombre}
                        </MenuItem>
                      ))
                    : null}
                </TextField>
              </Grid>
            );
          })}
        </Grid>
        {campos.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            La fila no tiene datos para editar.
          </Typography>
        ) : null}
      </>
    </ConfirmDialog>
  );
}

/**
 * Filas del Excel que no se pudieron importar.
 *
 * Corregir, reprocesar y descartar pasan por `/api/celiaquia/`, que delega en
 * `registros_erroneos_service`: el mismo que usa la pantalla Django, asi que la
 * validacion es identica en los dos frentes.
 */
export function RegistrosErroneos({
  registros,
  expedienteId,
  soloLectura = false,
}: {
  registros: RegistroErroneo[];
  expedienteId: number;
  soloLectura?: boolean;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [editando, setEditando] = useState<RegistroErroneo | null>(null);
  const [eliminando, setEliminando] = useState<RegistroErroneo | null>(null);
  const [error, setError] = useState("");

  const refrescar = () => {
    queryClient.invalidateQueries({
      queryKey: ["expediente", expedienteId, "registros-erroneos"],
    });
    // Reprocesar crea legajos: la lista de al lado tambien queda vieja.
    queryClient.invalidateQueries({
      queryKey: ["expediente", expedienteId, "legajos"],
    });
  };

  const reprocesar = useMutation({
    mutationFn: () => api.expedientes.reprocesarRegistrosErroneos(expedienteId),
    onSuccess: (resumen) => {
      setError("");
      const quedan = resumen.registros_restantes;
      notify(
        `Se crearon ${resumen.creados} legajos. ` +
          (quedan > 0
            ? `Quedan ${quedan} filas con errores.`
            : "No quedan filas con errores."),
      );
      refrescar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const eliminar = useMutation({
    mutationFn: (registroId: number) =>
      api.expedientes.eliminarRegistroErroneo(expedienteId, registroId),
    onSuccess: (_, registroId) => {
      const fila = registros.find((r) => r.id === registroId)?.fila_excel;
      setError("");
      setEliminando(null);
      notify(`Fila ${fila ?? ""} eliminada`.replace("  ", " "));
      refrescar();
    },
    onError: (e) => {
      setEliminando(null);
      setError(mensajeDeError(e));
    },
  });

  const ocupado = reprocesar.isPending || eliminar.isPending;

  if (registros.length === 0) return null;

  return (
    <Paper variant="outlined" component="section" aria-labelledby="registros-erroneos-titulo">
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1}
        sx={{ p: 2, justifyContent: "space-between", alignItems: { sm: "center" } }}
      >
        <div>
          <Typography variant="h6" component="h2" id="registros-erroneos-titulo">
            Registros con errores
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {soloLectura
              ? "Solo lectura: no tenés permisos para corregirlos"
              : `${registros.length === 1 ? "1 fila del Excel no se cargó" : `${registros.length} filas del Excel no se cargaron`}. ${registros.length === 1 ? "Corregila o eliminala" : "Corregilas o eliminalas"} antes de confirmar el envío.`}
          </Typography>
        </div>
        {soloLectura ? null : (
          <Button
            variant="outlined"
            startIcon={<ReplayIcon />}
            onClick={() => reprocesar.mutate()}
            disabled={ocupado}
          >
            {reprocesar.isPending ? "Reprocesando…" : "Reprocesar todos"}
          </Button>
        )}
      </Stack>

      {error ? (
        <Alert severity="error" sx={{ mx: 2, mb: 1 }} onClose={() => setError("")}>
          {error}
        </Alert>
      ) : null}

      <DataTable
        surface="none"
        aria-label="Registros con errores"
        rows={registros}
        getRowId={(r) => r.id}
        minWidth={908}
        actionsWidth={92}
        columns={[
          {
            id: "fila",
            header: "Fila",
            width: 64,
            render: (r) => r.fila_excel,
          },
          {
            id: "persona",
            header: "Persona",
            render: (r) => {
              const p = personaDeRegistro(r);
              return (
                <>
                  <Typography variant="body2">{p.nombre}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {p.documento ? `Documento ${p.documento}` : "Sin documento"}
                  </Typography>
                </>
              );
            },
          },
          {
            id: "errores",
            header: "Errores",
            width: 452,
            render: (r) => (
              <Stack spacing={0.5}>
                {erroresDeRegistro(r).map((e) => (
                  <Typography key={e.campo || "fila"} variant="body2" sx={{ color: "error.text" }}>
                    {e.etiqueta}: {e.texto}
                  </Typography>
                ))}
              </Stack>
            ),
          },
        ]}
        actions={
          soloLectura
            ? undefined
            : (r) => (
                <RowActions>
                  <RowAction
                    label={`Corregir la fila ${r.fila_excel}`}
                    icon={<EditIcon fontSize="small" />}
                    onClick={() => setEditando(r)}
                    disabled={ocupado}
                  />
                  <RowAction
                    label={`Eliminar la fila ${r.fila_excel}`}
                    color="error"
                    icon={<DeleteIcon fontSize="small" />}
                    onClick={() => setEliminando(r)}
                    disabled={ocupado}
                  />
                </RowActions>
              )
        }
      />

      {editando ? (
        <ModalEdicion
          registro={editando}
          expedienteId={expedienteId}
          onCerrar={() => setEditando(null)}
        />
      ) : null}
      <ConfirmDialog
        open={eliminando !== null}
        title={`¿Eliminar la fila ${eliminando?.fila_excel ?? ""} del Excel?`}
        body="La fila se descarta sin crear el legajo. Esta acción no se puede deshacer."
        confirmLabel="Eliminar fila"
        destructive
        loading={eliminar.isPending}
        onConfirm={() => eliminando && eliminar.mutate(eliminando.id)}
        onClose={() => setEliminando(null)}
      />
    </Paper>
  );
}
