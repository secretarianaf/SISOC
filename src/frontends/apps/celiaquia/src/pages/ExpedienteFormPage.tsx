import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import DownloadIcon from "@mui/icons-material/Download";
import RestaurantIcon from "@mui/icons-material/Restaurant";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { FileField, PageHeader, SectionHeader, useNotify } from "@sisoc/ui/ds";
import { descargarBlob, mensajeDeError } from "@sisoc/api";
import type { ExclusionImportacion, PreviewExcel } from "@sisoc/api";
import { api } from "../api";
import { puedeCrearExpediente } from "../dominio/permisos";
import { useSesion } from "../dominio/sesion";
import { ExclusionesImportacion } from "../componentes/ExclusionesImportacion";
import { VistaPreviaExcel } from "../componentes/nuevoExpediente/VistaPreviaExcel";
import {
  AYUDA_ARCHIVO,
  AYUDA_GDE,
  PLACEHOLDER_GDE,
  detalleDeErrores,
  MAX_BYTES_EXCEL,
  nuevoExpedienteSchema,
  resumenDeErrores,
  textoExpedienteCreado,
} from "../componentes/nuevoExpediente/validacion";
import type { NuevoExpedienteForm } from "../componentes/nuevoExpediente/validacion";

const SUBTITULO = "Celiaquía · nómina de la provincia";
const VOLVER = "/expedientes";

/** Los campos van al ~55% del ancho; las observaciones, a todo. */
const ANCHO_CAMPO = { xs: "100%", md: "55%" };

/** El expediente se creó pero el archivo no se pudo procesar: hay que ir a verlo. */
class ProcesamientoFallido extends Error {
  constructor(
    readonly expedienteId: number,
    readonly causa: unknown,
  ) {
    super("procesamiento fallido");
  }
}

export function ExpedienteFormPage() {
  const navigate = useNavigate();
  const notify = useNotify();
  const sesion = useSesion();

  const [preview, setPreview] = useState<PreviewExcel | null>(null);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [excluidos, setExcluidos] = useState<{
    expedienteId: number;
    detalle: ExclusionImportacion[];
  } | null>(null);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<NuevoExpedienteForm>({
    resolver: zodResolver(nuevoExpedienteSchema),
    mode: "onTouched",
    defaultValues: { numero: "", observaciones: "", archivo: null },
  });
  const archivo = useWatch({ control, name: "archivo" });

  const plantilla = useMutation({
    mutationFn: () => api.expedientes.plantillaExcel(),
    onSuccess: (blob) => descargarBlob(blob, "plantilla_expediente.xlsx"),
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  });

  const previsualizar = useMutation({
    mutationFn: (f: File) => api.expedientes.previewExcel(f, 50),
    onSuccess: setPreview,
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  });

  const crear = useMutation({
    mutationFn: async (datos: NuevoExpedienteForm) => {
      const expediente = await api.expedientes.crear({
        numero_expediente: datos.numero || undefined,
        observaciones: datos.observaciones || undefined,
        excel_masivo: datos.archivo,
      });
      // El alta no procesa el archivo: se encadena para que sea un solo paso.
      try {
        const { resultado } = await api.expedientes.procesar(expediente.id);
        return { id: expediente.id, resultado };
      } catch (e) {
        throw new ProcesamientoFallido(expediente.id, e);
      }
    },
    onSuccess: ({ id, resultado }) => {
      notify(textoExpedienteCreado(id, resultado.creados));
      if (resultado.excluidos_detalle.length > 0) {
        setExcluidos({ expedienteId: id, detalle: resultado.excluidos_detalle });
      } else {
        navigate(`/expedientes/${id}`);
      }
    },
    onError: (e) => {
      if (e instanceof ProcesamientoFallido) {
        notify(
          `El expediente ${e.expedienteId} se creó, pero no se pudo cargar el archivo: ${mensajeDeError(e.causa)}`,
          { severity: "error" },
        );
        navigate(`/expedientes/${e.expedienteId}`);
        return;
      }
      setErrorServidor(mensajeDeError(e));
    },
  });

  if (sesion.isPending) return null;

  if (!puedeCrearExpediente(sesion.data?.rol)) {
    return (
      <>
        <PageHeader title="Nuevo expediente" subtitle={SUBTITULO} icon={<RestaurantIcon />} backTo={VOLVER} />
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" component={RouterLink} to="/expedientes">
              Volver a expedientes
            </Button>
          }
        >
          Solo la provincia puede crear expedientes.
        </Alert>
      </>
    );
  }

  if (excluidos) {
    return (
      <>
        <PageHeader title="Nuevo expediente" subtitle={SUBTITULO} icon={<RestaurantIcon />} backTo={VOLVER} />
        <Stack spacing={2}>
          <Alert
            severity="info"
            action={
              <Button
                color="inherit"
                size="small"
                component={RouterLink}
                to={`/expedientes/${excluidos.expedienteId}`}
              >
                Ir al expediente
              </Button>
            }
          >
            {excluidos.detalle.length === 1
              ? "1 persona no se cargó porque ya está en otro expediente."
              : `${excluidos.detalle.length} personas no se cargaron porque ya están en otro expediente.`}
          </Alert>
          <ExclusionesImportacion exclusiones={excluidos.detalle} />
        </Stack>
      </>
    );
  }

  const camposConError = Object.keys(errors);
  const cantidadErrores = camposConError.length;

  return (
    <>
      <PageHeader title="Nuevo expediente" subtitle={SUBTITULO} icon={<RestaurantIcon />} backTo={VOLVER} />

      <Stack
        component="form"
        noValidate
        spacing={3}
        onSubmit={handleSubmit((datos) => {
          setErrorServidor(null);
          crear.mutate(datos);
        })}
      >
        {cantidadErrores > 0 ? (
          <Alert severity="error">
            <AlertTitle>{resumenDeErrores(cantidadErrores)}</AlertTitle>
            {detalleDeErrores(camposConError)}
          </Alert>
        ) : null}
        {errorServidor ? (
          <Alert severity="error" onClose={() => setErrorServidor(null)}>
            {errorServidor}
          </Alert>
        ) : null}

        <Card>
          <CardContent>
            <SectionHeader title="Datos del expediente" subtitle="Los campos con * son obligatorios." />
            <Stack spacing={3}>
              <TextField
                label="Número de expediente"
                placeholder={PLACEHOLDER_GDE}
                slotProps={{ inputLabel: { shrink: true } }}
                error={Boolean(errors.numero)}
                helperText={errors.numero?.message ?? AYUDA_GDE}
                sx={{ width: ANCHO_CAMPO }}
                {...register("numero")}
              />

              <Stack spacing={1} sx={{ width: ANCHO_CAMPO }}>
                <Controller
                  name="archivo"
                  control={control}
                  render={({ field }) => (
                    <FileField
                      label="Archivo Excel"
                      required
                      accept=".xlsx"
                      maxSizeBytes={MAX_BYTES_EXCEL}
                      helperText={AYUDA_ARCHIVO}
                      error={errors.archivo?.message}
                      value={field.value ?? null}
                      onChange={(f) => {
                        field.onChange(f);
                        setPreview(null);
                      }}
                    />
                  )}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap>
                  {/* "Buscar IDs de localidades" (Figma) no se dibuja: no hay consulta antes de crear. */}
                  <Button
                    variant="text"
                    startIcon={<DownloadIcon />}
                    onClick={() => plantilla.mutate()}
                    disabled={plantilla.isPending}
                  >
                    Descargar plantilla
                  </Button>
                  <Button
                    variant="outlined"
                    startIcon={<VisibilityIcon />}
                    disabled={!archivo || previsualizar.isPending}
                    onClick={() => archivo && previsualizar.mutate(archivo)}
                  >
                    {previsualizar.isPending ? "Leyendo…" : "Previsualizar Excel"}
                  </Button>
                </Stack>
              </Stack>

              <TextField
                label="Observaciones"
                placeholder="Aclaraciones sobre la nómina o el expediente"
                slotProps={{ inputLabel: { shrink: true } }}
                helperText="Opcional"
                multiline
                minRows={3}
                fullWidth
                {...register("observaciones")}
              />
            </Stack>
          </CardContent>
        </Card>

        {preview && archivo ? <VistaPreviaExcel preview={preview} archivo={archivo.name} /> : null}

        {/* Pie de la página, fuera de la tarjeta (Figma). */}
        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
          <Button variant="text" component={RouterLink} to={VOLVER}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" loading={crear.isPending}>
            Crear expediente
          </Button>
        </Stack>
      </Stack>
    </>
  );
}
