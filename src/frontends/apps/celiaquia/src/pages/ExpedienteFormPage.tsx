import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { FileField, PageHeader, useNotify } from "@sisoc/ui/ds";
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
  MAX_BYTES_EXCEL,
  nuevoExpedienteSchema,
  resumenDeErrores,
  textoExpedienteCreado,
} from "../componentes/nuevoExpediente/validacion";
import type { NuevoExpedienteForm } from "../componentes/nuevoExpediente/validacion";

const MIGAS = [{ label: "Expedientes", href: "/expedientes" }, { label: "Nuevo expediente" }];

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
        <PageHeader title="Nuevo expediente" breadcrumbs={MIGAS} />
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
        <PageHeader title="Nuevo expediente" breadcrumbs={MIGAS} />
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

  const cantidadErrores = Object.keys(errors).length;

  return (
    <>
      <PageHeader
        title="Nuevo expediente"
        subtitle="Cargá el Excel armado con la plantilla: al crear, se cargan los legajos."
        breadcrumbs={MIGAS}
      />

      <Stack spacing={3} sx={{ maxWidth: 900 }}>
        {cantidadErrores > 0 ? (
          <Alert severity="error">{resumenDeErrores(cantidadErrores)}</Alert>
        ) : null}
        {errorServidor ? (
          <Alert severity="error" onClose={() => setErrorServidor(null)}>
            {errorServidor}
          </Alert>
        ) : null}

        <Paper
          variant="outlined"
          component="form"
          noValidate
          onSubmit={handleSubmit((datos) => {
            setErrorServidor(null);
            crear.mutate(datos);
          })}
          sx={{ p: 3 }}
        >
          <Stack spacing={3}>
            <TextField
              label="Número de expediente"
              placeholder="EX-2026-108480391-APN-DDNAYF#MCH"
              error={Boolean(errors.numero)}
              helperText={errors.numero?.message ?? AYUDA_GDE}
              fullWidth
              {...register("numero")}
            />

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

            <TextField
              label="Observaciones"
              multiline
              minRows={3}
              fullWidth
              {...register("observaciones")}
            />

            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              useFlexGap
              sx={{ justifyContent: "space-between" }}
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap>
                <Button
                  variant="outlined"
                  onClick={() => plantilla.mutate()}
                  disabled={plantilla.isPending}
                >
                  Descargar plantilla
                </Button>
                <Button
                  variant="outlined"
                  disabled={!archivo || previsualizar.isPending}
                  onClick={() => archivo && previsualizar.mutate(archivo)}
                >
                  {previsualizar.isPending ? "Leyendo…" : "Previsualizar Excel"}
                </Button>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap>
                <Button variant="text" component={RouterLink} to="/expedientes">
                  Cancelar
                </Button>
                <Button type="submit" variant="contained" loading={crear.isPending}>
                  Crear expediente
                </Button>
              </Stack>
            </Stack>
          </Stack>
        </Paper>

        {preview ? <VistaPreviaExcel preview={preview} /> : null}
      </Stack>
    </>
  );
}
