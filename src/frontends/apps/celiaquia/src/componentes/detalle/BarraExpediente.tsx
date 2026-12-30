import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import DownloadIcon from "@mui/icons-material/Download";
import EditIcon from "@mui/icons-material/Edit";
import HistoryIcon from "@mui/icons-material/History";
import SendIcon from "@mui/icons-material/Send";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import LockOpenIcon from "@mui/icons-material/LockOpen";
import { ConfirmDialog, DataTable, FileField, StateChip, useNotify } from "@sisoc/ui/ds";
import { formatearFechaHora } from "@sisoc/ui";
import { descargarBlob, mensajeDeError } from "@sisoc/api";
import type { Expediente, ProcesamientoResultado } from "@sisoc/api";
import { api } from "../../api";
import { estadoExpediente } from "../../dominio/estados";
import { AVISO_DESPUES_DEL_ENVIO } from "../../dominio/proximoPaso";
import {
  puedeConfirmarEnvio,
  puedeDescargarNominas,
  puedeEditarExpediente,
  puedeSubirCruce,
  puedeDescargarExcelOriginal,
  puedeFinalizarExpediente,
  puedeReabrirExpediente,
} from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { FORMATO_GDE, MENSAJE_GDE } from "./formato";

type Dialogo = "confirmar" | "cruce" | "editar" | "historial" | "finalizar" | "reabrir" | null;

/**
 * Barra de acciones del expediente (Sisoc/Expediente actions): una sola acción
 * principal (Contained) y el resto en Button text con startIcon. Cada acción
 * sale de `dominio/permisos.ts` y de un endpoint que existe.
 *
 * No se dibuja reprocesar el cruce: Finalizado debe reabrirse primero. El
 * servidor sigue siendo la autoridad para todas las acciones y descargas.
 */
export function BarraExpediente({
  expediente,
  rol,
  bloqueos,
  onProcesado,
}: {
  expediente: Expediente;
  rol: Rol;
  /** Qué impide confirmar el envío; vacío si se puede. */
  bloqueos: string[];
  onProcesado: (resultado: ProcesamientoResultado) => void;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [archivoCruce, setArchivoCruce] = useState<File | null>(null);
  const [errorCruce, setErrorCruce] = useState("");
  const [numero, setNumero] = useState(expediente.numero_expediente ?? "");
  const [observaciones, setObservaciones] = useState(expediente.observaciones ?? "");
  const [errorNumero, setErrorNumero] = useState("");
  const [errorGeneral, setErrorGeneral] = useState("");
  const [motivoReapertura, setMotivoReapertura] = useState("");

  const id = expediente.id;
  const estado = expediente.estado;

  const refrescar = () => {
    queryClient.invalidateQueries({ queryKey: ["expediente", id] });
    queryClient.invalidateQueries({ queryKey: ["expedientes"] });
  };

  const historial = useQuery({
    queryKey: ["expediente", id, "historial"],
    queryFn: () => api.expedientes.historialEstados(id),
    enabled: dialogo === "historial",
  });

  // Requisitos del cruce: se leen de lo que ya tiene la pantalla (misma caché que el detalle).
  const legajosCruce = useQuery({
    queryKey: ["expediente", id, "legajos"],
    queryFn: () => api.expedientes.legajos(id),
    enabled: dialogo === "cruce",
  });
  const cuposCruce = useQuery({
    queryKey: ["cupos", "dashboard"],
    queryFn: () => api.cupos.dashboard(),
    enabled: dialogo === "cruce",
    retry: false,
  });

  const descargar = useMutation({
    mutationFn: async (tipo: "original" | "sintys" | "aprobados") => {
      if (tipo === "original") {
        descargarBlob(await api.expedientes.descargarExcelMasivo(id), `excel_original_${id}.xlsx`);
      } else if (tipo === "sintys") {
        descargarBlob(await api.expedientes.nominaSintys(id), `nomina_sintys_${id}.xlsx`);
      } else {
        descargarBlob(await api.expedientes.padronFinal(id), `nomina_aprobados_${id}.xlsx`);
      }
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const procesar = useMutation({
    mutationFn: () => api.expedientes.procesar(id),
    onSuccess: (r) => {
      notify(`Expediente ${id} procesado: se cargaron ${r.resultado.creados} legajos`);
      onProcesado(r.resultado);
      refrescar();
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const confirmarEnvio = useMutation({
    mutationFn: () => api.expedientes.confirmarEnvio(id),
    onSuccess: () => {
      setDialogo(null);
      notify(`Expediente ${id} enviado a Nación`);
      refrescar();
    },
    onError: (e) => {
      setDialogo(null);
      notify(mensajeDeError(e), { severity: "error" });
    },
  });

  const finalizar = useMutation({
    mutationFn: () => api.expedientes.finalizar(id),
    onSuccess: () => {
      notify(`Expediente ${id} finalizado`);
      refrescar();
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const reabrir = useMutation({
    mutationFn: () => api.expedientes.reabrir(id, motivoReapertura.trim()),
    onSuccess: () => {
      setDialogo(null);
      setMotivoReapertura("");
      notify(`Expediente ${id} reabierto`);
      refrescar();
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const subirCruce = useMutation({
    mutationFn: (archivo: File) => api.expedientes.subirCruce(id, archivo),
    onSuccess: async () => {
      setDialogo(null);
      setArchivoCruce(null);
      setErrorCruce("");
      // El resumen del cruce se lee de los legajos ya recalculados.
      const legajos = await queryClient.fetchQuery({
        queryKey: ["expediente", id, "legajos"],
        queryFn: () => api.expedientes.legajos(id),
        staleTime: 0,
      });
      const dentro = legajos.results.filter((l) => l.estado_cupo === "DENTRO").length;
      notify(`Cruce finalizado: ${dentro} ${dentro === 1 ? "legajo dentro" : "legajos dentro"} del cupo. PRD generado.`);
      queryClient.invalidateQueries({ queryKey: ["cupos"] });
      refrescar();
    },
    onError: (e) => setErrorCruce(mensajeDeError(e)),
  });

  const editar = useMutation({
    mutationFn: () =>
      api.expedientes.actualizar(id, { numero_expediente: numero.trim(), observaciones: observaciones.trim() }),
    onSuccess: () => {
      setDialogo(null);
      notify("Datos del expediente actualizados");
      refrescar();
    },
    onError: (e) => setErrorGeneral(mensajeDeError(e)),
  });

  const guardarEdicion = () => {
    if (numero.trim() && !FORMATO_GDE.test(numero.trim())) {
      setErrorNumero(MENSAJE_GDE);
      return;
    }
    setErrorNumero("");
    setErrorGeneral("");
    editar.mutate();
  };

  const abrirEditar = () => {
    setNumero(expediente.numero_expediente ?? "");
    setObservaciones(expediente.observaciones ?? "");
    setErrorNumero("");
    setErrorGeneral("");
    setDialogo("editar");
  };

  const nomina = puedeDescargarNominas(rol, estado);
  const confirmarEnvioPosible = puedeConfirmarEnvio(rol, estado);
  const subirCrucePosible = puedeSubirCruce(rol, estado);
  const procesarPosible = rol === "provincia" && estado === "CREADO";
  const excelOriginal = puedeDescargarExcelOriginal(rol);
  const finalizarPosible = puedeFinalizarExpediente(rol, estado);
  const reabrirPosible = puedeReabrirExpediente(rol, estado);

  const aprobados = (legajosCruce.data?.results ?? []).filter((l) => l.revision_tecnico === "APROBADO").length;
  const filaCupo = cuposCruce.data?.find((f) => f.provincia === expediente.provincia && f.configurado);
  // Sin permiso para leer el cupo no hay con qué desmentirlo: solo se exige lo que se puede comprobar.
  const sinCupo = cuposCruce.isSuccess && !filaCupo;
  const requisitosOk = legajosCruce.isSuccess && aprobados > 0 && !sinCupo;

  return (
    <>
      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        role="toolbar"
        aria-label="Acciones del expediente"
        sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: { md: "flex-end" } }}
      >
        {puedeEditarExpediente(rol, estado) ? (
          <Button variant="text" startIcon={<EditIcon />} onClick={abrirEditar}>
            Editar datos
          </Button>
        ) : null}
        {excelOriginal ? (
          <Button
            variant="text"
           
            startIcon={<DownloadIcon />}
            disabled={descargar.isPending}
            onClick={() => descargar.mutate("original")}
          >
            Excel original
          </Button>
        ) : null}
        {nomina && estado === "ASIGNADO" ? (
          <Button
            variant="text"
           
            startIcon={<DownloadIcon />}
            disabled={descargar.isPending}
            onClick={() => descargar.mutate("sintys")}
          >
            Nómina SINTyS
          </Button>
        ) : null}
        {nomina && (estado === "CRUCE_FINALIZADO" || estado === "FINALIZADO") ? (
          <Button
            variant="text"
           
            startIcon={<DownloadIcon />}
            disabled={descargar.isPending}
            onClick={() => descargar.mutate("aprobados")}
          >
            Nómina de aprobados
          </Button>
        ) : null}
        <Button variant="text" startIcon={<HistoryIcon />} onClick={() => setDialogo("historial")}>
          Historial
        </Button>
        {procesarPosible ? (
          <Button
            variant="contained"
           
            startIcon={<UploadFileIcon />}
            loading={procesar.isPending}
            onClick={() => procesar.mutate()}
          >
            Procesar expediente
          </Button>
        ) : null}
        {confirmarEnvioPosible ? (
          <Button
            variant="contained"
           
            startIcon={<SendIcon />}
            disabled={bloqueos.length > 0}
            onClick={() => setDialogo("confirmar")}
          >
            Confirmar envío
          </Button>
        ) : null}
        {subirCrucePosible ? (
          <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => setDialogo("cruce")}>
            Subir Excel de cruce
          </Button>
        ) : null}
        {finalizarPosible ? (
          <Button
            variant="contained"
            startIcon={<CheckCircleIcon />}
            loading={finalizar.isPending}
            onClick={() => setDialogo("finalizar")}
          >
            Finalizar expediente
          </Button>
        ) : null}
        {reabrirPosible ? (
          <Button
            variant="contained"
            startIcon={<LockOpenIcon />}
            onClick={() => {
              setMotivoReapertura("");
              setDialogo("reabrir");
            }}
          >
            Reabrir expediente
          </Button>
        ) : null}
      </Stack>

      <ConfirmDialog
        open={dialogo === "confirmar"}
        title={`¿Confirmar el envío del expediente ${id}?`}
        body={`${expediente.provincia} · ${expediente.legajos_total} ${expediente.legajos_total === 1 ? "legajo con la documentación completa" : "legajos con la documentación completa"}. ${AVISO_DESPUES_DEL_ENVIO}`}
        confirmLabel="Confirmar envío"
        loading={confirmarEnvio.isPending}
        onClose={() => setDialogo(null)}
        onConfirm={() => confirmarEnvio.mutate()}
      />

      <ConfirmDialog
        open={dialogo === "finalizar"}
        title={`¿Finalizar el expediente ${id}?`}
        body="El expediente quedará cerrado. No se podrá reprocesar el cruce hasta que Coordinación lo reabra."
        confirmLabel="Finalizar expediente"
        loading={finalizar.isPending}
        onClose={() => setDialogo(null)}
        onConfirm={() => {
          setDialogo(null);
          finalizar.mutate();
        }}
      />

      <ConfirmDialog
        open={dialogo === "reabrir"}
        title={`Reabrir expediente ${id}`}
        body="El expediente volverá a Cruce finalizado y podrá continuar su revisión. Indicá el motivo para dejar constancia en el historial."
        confirmLabel="Reabrir expediente"
        loading={reabrir.isPending}
        confirmDisabled={!motivoReapertura.trim()}
        onClose={() => setDialogo(null)}
        onConfirm={() => reabrir.mutate()}
      >
        <TextField
          label="Motivo de reapertura"
          value={motivoReapertura}
          onChange={(e) => setMotivoReapertura(e.target.value)}
          required
          fullWidth
          multiline
          minRows={2}
          sx={{ mt: 2 }}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={dialogo === "cruce"}
        title={`Subir Excel de cruce del expediente ${id}`}
        body="El cruce con SINTyS marca las coincidencias, asigna el cupo y genera el PRD. Al terminar, el expediente pasa a Cruce finalizado."
        confirmLabel="Ejecutar cruce"
        loading={subirCruce.isPending}
        confirmDisabled={!archivoCruce || !requisitosOk}
        onClose={() => {
          setDialogo(null);
          setErrorCruce("");
        }}
        onConfirm={() => archivoCruce && subirCruce.mutate(archivoCruce)}
      >
        <Stack spacing={2} sx={{ mt: 2 }}>
          {legajosCruce.isSuccess ? (
            requisitosOk ? (
              <Alert severity="success">
                <AlertTitle>El expediente cumple los requisitos</AlertTitle>
                {`Hay legajos aprobados, la provincia es ${expediente.provincia}${filaCupo ? ` y tiene cupo configurado (${filaCupo.disponibles ?? 0} ${filaCupo.disponibles === 1 ? "lugar disponible" : "lugares disponibles"})` : ""}.`}
              </Alert>
            ) : (
              <Alert severity="warning">
                <AlertTitle>El expediente todavía no cumple los requisitos</AlertTitle>
                {aprobados === 0
                  ? "No hay legajos aprobados: aprobá al menos uno para ejecutar el cruce."
                  : `La provincia ${expediente.provincia} no tiene cupo configurado.`}
              </Alert>
            )
          ) : null}
          <FileField
            label="Excel de documentos"
            accept=".xlsx,.xls"
            value={archivoCruce}
            onChange={setArchivoCruce}
            error={errorCruce || undefined}
            helperText="Excel con la columna de documentos (CUIL o DNI). Solo se cruzan los legajos aprobados."
          />
        </Stack>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialogo === "editar"}
        title={`Editar datos del expediente ${id}`}
        confirmLabel="Guardar cambios"
        loading={editar.isPending}
        onClose={() => setDialogo(null)}
        onConfirm={guardarEdicion}
      >
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Número de expediente"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            error={Boolean(errorNumero)}
            helperText={errorNumero || "Opcional. Formato GDE: EX-año-número-APN-repartición"}
            fullWidth
          />
          <TextField
            label="Observaciones"
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            multiline
            minRows={2}
            fullWidth
            error={Boolean(errorGeneral)}
            helperText={errorGeneral || undefined}
          />
        </Stack>
      </ConfirmDialog>

      <Dialog open={dialogo === "historial"} onClose={() => setDialogo(null)} maxWidth="md" fullWidth>
        <DialogTitle>Historial de estados</DialogTitle>
        <DialogContent dividers sx={{ p: 0 }}>
          <DataTable
            surface="none"
            aria-label="Historial de estados"
            loading={historial.isPending}
            rows={historial.data ?? []}
            getRowId={(h) => h.id}
            minWidth={480}
            emptyMessage="Todavía no hay movimientos."
            columns={[
              { id: "fecha", header: "Fecha", width: 160, render: (h) => formatearFechaHora(h.fecha) },
              {
                id: "estado",
                header: "Estado",
                render: (h) => {
                  const visual = estadoExpediente(h.estado);
                  return <StateChip label={visual.label} color={visual.color} />;
                },
              },
              { id: "usuario", header: "Usuario", render: (h) => h.usuario?.nombre ?? "—" },
            ]}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogo(null)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
