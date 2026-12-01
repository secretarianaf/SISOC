import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import { ConfirmDialog, DataField, DataFieldGroup, NextStepAlert, NoticeItem, StateChip } from "@sisoc/ui/ds";
import { formatearFecha, formatearFechaHora } from "@sisoc/ui";
import type { Legajo } from "@sisoc/api";
import { api } from "../../api";
import {
  estadoCruce,
  estadoCupo,
  estadoDocumentacion,
  estadoIdentidad,
  estadoRevision,
} from "../../dominio/estados";
import type { EstadoVisual } from "../../dominio/estados";
import {
  puedeDecidirLegajo,
  puedeGestionarDocumentacion,
  puedeResponderSubsanacion,
  puedeValidarRenaper,
} from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { proximoPasoLegajo } from "../../dominio/proximoPaso";
import { ArchivosLegajo } from "../ArchivosLegajo";
import { MotivoRevision } from "../MotivoRevision";
import type { MotivoElegido } from "../MotivoRevision";
import { RespuestaSubsanacion } from "../RespuestaSubsanacion";
import { ValidacionRenaper } from "../ValidacionRenaper";
import type { RevisionPedida } from "../LegajosTable";
import { etiquetaRolLegajo, formatearCuil } from "./formato";

const esNacion = (rol: Rol) => rol === "coordinacion" || rol === "tecnico";

/** Sisoc/Legajo dimension: overline + chip + caption. */
function DimensionLegajo({ label, visual, detalle }: { label: string; visual: EstadoVisual; detalle?: string }) {
  return (
    <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
      <Typography variant="overline" color="text.secondary">
        {label}
      </Typography>
      <StateChip label={visual.label} color={visual.color} />
      {detalle ? (
        <Typography variant="caption" color="text.secondary">
          {detalle}
        </Typography>
      ) : null}
    </Stack>
  );
}

/** Technical comments of the legajo: only Nación sees them (the back answers 403 to Provincia). */
function Comentarios({ legajoId }: { legajoId: number }) {
  const comentarios = useQuery({
    queryKey: ["legajo", legajoId, "comentarios"],
    queryFn: () => api.legajos.comentarios(legajoId),
    retry: false,
  });
  if (!comentarios.data || comentarios.data.length === 0) return null;
  return (
    <Stack>
      <Typography variant="overline" color="text.primary">
        Comentarios técnicos
      </Typography>
      {comentarios.data.map((c) => (
        <NoticeItem
          key={c.id}
          title={c.tipo_documento_display || "Comentario"}
          description={c.comentario}
          chip={c.es_interno ? { label: "Interno", color: "neutral" } : { label: "Publicado", color: "info" }}
          meta={`${c.usuario?.nombre ?? "—"} · ${formatearFechaHora(c.fecha_creacion)}`}
        />
      ))}
    </Stack>
  );
}

/**
 * Detalle de un legajo, en un panel debajo de la tabla (el mismo modelo
 * inline de antes): próximo paso, las cinco dimensiones del estado, comentarios,
 * documentación, RENAPER, respuesta a la subsanación y las decisiones.
 *
 * Qué se dibuja sale de `dominio/permisos.ts`: no hay comparaciones de rol acá.
 * Corregir evaluación y Editar datos del legajo no se dibujan: no hay endpoint.
 */
export function DetalleLegajo({
  legajo,
  estadoExpediente,
  rol,
  revisando,
  onCerrar,
  onRevisar,
}: {
  legajo: Legajo;
  estadoExpediente: string;
  rol: Rol;
  revisando: boolean;
  onCerrar: () => void;
  onRevisar: (pedido: RevisionPedida) => void;
}) {
  const [aprobando, setAprobando] = useState(false);
  const [justificacion, setJustificacion] = useState("");
  const [motivoDe, setMotivoDe] = useState<"SUBSANAR" | "RECHAZAR" | null>(null);
  // Una por apertura del diálogo: remontarlo lo deja sin selección previa.
  const [apertura, setApertura] = useState(0);

  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const archivos = legajo.archivos ?? [];
  const cargados = archivos.filter((a) => a.cargado).length;
  const documentacionCompleta = archivos.length > 0 ? cargados === archivos.length : legajo.archivos_ok;
  const identidadValidada = legajo.estado_validacion_renaper === 1;
  const proximo = proximoPasoLegajo({ rol, estadoExpediente, legajo });

  const decide = puedeDecidirLegajo(rol, estadoExpediente, revision);
  const justificacionObligatoria = !identidadValidada;

  const pedirMotivo = (accion: "SUBSANAR" | "RECHAZAR") => {
    setApertura((n) => n + 1);
    setMotivoDe(accion);
  };

  const confirmarMotivo = (motivo: MotivoElegido) => {
    if (!motivoDe) return;
    onRevisar({ legajoId: legajo.id, accion: motivoDe, ...motivo });
    setMotivoDe(null);
  };

  const confirmarAprobacion = () => {
    onRevisar({
      legajoId: legajo.id,
      accion: "APROBAR",
      ...(justificacionObligatoria ? { texto_libre: justificacion.trim() } : {}),
    });
    setAprobando(false);
    setJustificacion("");
  };

  return (
    <Card component="section" aria-label={`Detalle del legajo ${legajo.id}`}>
      <CardContent>
        <Stack spacing={3}>
          <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "center" }}>
            <Typography variant="h6" component="h2">
              Legajo {legajo.id} · {legajo.ciudadano}
            </Typography>
            <Button variant="text" startIcon={<CloseIcon />} onClick={onCerrar}>
              Cerrar
            </Button>
          </Stack>

          {proximo ? <NextStepAlert {...proximo} /> : null}

          <Stack spacing={2}>
            <Typography variant="overline" color="text.primary">
              Estado del legajo
            </Typography>
            <Grid container spacing={3}>
              <Grid size={{ xs: 6, md: 2.4 }}>
                <DimensionLegajo
                  label="Revisión"
                  visual={estadoRevision(legajo.revision_tecnico)}
                  detalle={
                    revision === "SUBSANAR" && legajo.subsanacion_solicitada_en
                      ? `Pedida el ${formatearFecha(legajo.subsanacion_solicitada_en)}`
                      : undefined
                  }
                />
              </Grid>
              <Grid size={{ xs: 6, md: 2.4 }}>
                <DimensionLegajo
                  label="Documentación"
                  visual={estadoDocumentacion(documentacionCompleta)}
                  detalle={archivos.length > 0 ? `${cargados} de ${archivos.length} archivos` : undefined}
                />
              </Grid>
              <Grid size={{ xs: 6, md: 2.4 }}>
                <DimensionLegajo label="Identidad (RENAPER)" visual={estadoIdentidad(legajo.estado_validacion_renaper)} />
              </Grid>
              <Grid size={{ xs: 6, md: 2.4 }}>
                <DimensionLegajo
                  label="Cruce SINTyS"
                  visual={estadoCruce(legajo.resultado_sintys)}
                  detalle={legajo.observacion_cruce || undefined}
                />
              </Grid>
              <Grid size={{ xs: 6, md: 2.4 }}>
                <DimensionLegajo label="Cupo" visual={estadoCupo(legajo.estado_cupo)} />
              </Grid>
            </Grid>
          </Stack>

          <Divider />

          <DataFieldGroup title="Datos de la persona">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <DataField label="Nombre" value={legajo.ciudadano} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <DataField label="CUIL" value={formatearCuil(legajo.documento)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <DataField label="Rol" value={etiquetaRolLegajo(legajo.rol)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <DataField label="Alta" value={formatearFecha(legajo.creado_en)} />
              </Grid>
            </Grid>
          </DataFieldGroup>

          {esNacion(rol) ? <Comentarios legajoId={legajo.id} /> : null}

          <ArchivosLegajo
            legajoId={legajo.id}
            expedienteId={legajo.expediente_id}
            archivos={archivos}
            deshabilitado={revisando}
            soloLectura={!puedeGestionarDocumentacion(rol, estadoExpediente)}
          />

          {puedeValidarRenaper(rol, estadoExpediente) ? (
            <ValidacionRenaper legajoId={legajo.id} expedienteId={legajo.expediente_id} deshabilitado={revisando} />
          ) : null}

          {puedeResponderSubsanacion(rol, estadoExpediente, revision) ? (
            <>
              <Divider />
              <RespuestaSubsanacion
                legajoId={legajo.id}
                expedienteId={legajo.expediente_id}
                motivo={legajo.subsanacion_motivo}
                solicitadaEn={legajo.subsanacion_solicitada_en}
                deshabilitado={revisando}
              />
            </>
          ) : null}

          {decide ? (
            <>
              <Divider />
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                <Button variant="contained" disabled={revisando} onClick={() => setAprobando(true)}>
                  Aprobar
                </Button>
                <Button variant="outlined" disabled={revisando} onClick={() => pedirMotivo("SUBSANAR")}>
                  Pedir subsanación
                </Button>
                <Button variant="outlined" color="error" disabled={revisando} onClick={() => pedirMotivo("RECHAZAR")}>
                  Rechazar
                </Button>
              </Stack>
            </>
          ) : null}
        </Stack>
      </CardContent>

      <ConfirmDialog
        open={aprobando}
        title={`¿Aprobar el legajo ${legajo.id}?`}
        body={`${legajo.ciudadano} · CUIL ${formatearCuil(legajo.documento)} · ${etiquetaRolLegajo(legajo.rol).toLowerCase()}. Al aprobar, el legajo pasa a Aprobado y entra al próximo cruce. Aprobar no publica comentarios a la provincia.`}
        confirmLabel="Aprobar legajo"
        loading={revisando}
        confirmDisabled={justificacionObligatoria && !justificacion.trim()}
        onClose={() => setAprobando(false)}
        onConfirm={confirmarAprobacion}
      >
        {justificacionObligatoria ? (
          <Stack spacing={2} sx={{ mt: 2 }}>
            <Alert severity="warning">La identidad todavía no está validada con RENAPER. Justificá la aprobación.</Alert>
            <TextField
              label="Justificación"
              required
              multiline
              minRows={2}
              fullWidth
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
              helperText="Queda en el historial del legajo"
            />
          </Stack>
        ) : null}
      </ConfirmDialog>

      <MotivoRevision
        key={apertura}
        legajoId={legajo.id}
        accion={motivoDe}
        cargando={revisando}
        onCancelar={() => setMotivoDe(null)}
        onConfirmar={confirmarMotivo}
      />
    </Card>
  );
}
