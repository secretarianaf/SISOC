import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import DownloadIcon from "@mui/icons-material/Download";
import EditIcon from "@mui/icons-material/Edit";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import MoveToInboxIcon from "@mui/icons-material/MoveToInbox";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import SendIcon from "@mui/icons-material/Send";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { descargarBlob, mensajeDeError, TAMANO_PAGINA } from "@sisoc/api";
import type { Expediente } from "@sisoc/api";
import { formatearFecha } from "@sisoc/ui";
import {
  ConfirmDialog,
  DataTable,
  FilterBar,
  FilterChipGroup,
  PageHeader,
  RowAction,
  RowActions,
  StateChip,
  useNotify,
} from "@sisoc/ui/ds";
import type { AppliedFilterValue, DataTableColumn, FilterField } from "@sisoc/ui/ds";
import { api } from "../api";
import { accionesFila } from "../componentes/bandeja/accionesFila";
import { equipoTecnico, resumenSubsanacion } from "../componentes/bandeja/formato";
import { AsignarEquipoDialog } from "../componentes/bandeja/AsignarEquipoDialog";
import { ESTADOS_CIRCUITO, estadoExpediente } from "../dominio/estados";
import {
  estadosConTarea,
  puedeCrearExpediente,
  puedeDescargarExcelOriginal,
  tituloBandeja,
} from "../dominio/permisos";
import { AVISO_DESPUES_DEL_ENVIO } from "../dominio/proximoPaso";
import { useRol } from "../dominio/sesion";

const CAMPOS: FilterField[] = [
  { id: "id", label: "ID", placeholder: "Escribí el ID del expediente, por ejemplo 294" },
  { id: "numero", label: "Número", placeholder: "Escribí el número, por ejemplo EX-2026-…" },
  {
    id: "estado",
    label: "Estado",
    type: "select",
    options: ESTADOS_CIRCUITO.map((e) => ({ value: e, label: estadoExpediente(e).label })),
  },
];

type Dialogo = { tipo: "eliminar" | "confirmar" | "asignar"; expediente: Expediente };

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Bandeja de expedientes por rol (modulo-celiaquia.md, "Bandejas").
 *
 * Counts on the quick chips (Coordinación only, "Todos" has none): one `conteos`
 * query with the same filters as the list except the estado, so the chips keep
 * their totals while a chip is selected.
 */
export function ExpedienteListPage() {
  const rol = useRol();
  const notify = useNotify();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const [estado, setEstado] = useState("");
  const [numero, setNumero] = useState("");
  const [id, setId] = useState("");
  const [pagina, setPagina] = useState(0);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);

  const consulta = useQuery({
    queryKey: ["expedientes", { estado, busqueda: numero, id, page: pagina + 1 }],
    queryFn: () =>
      api.expedientes.listar({
        estado: estado || undefined,
        numero_expediente: numero || undefined,
        id: id ? Number(id) : undefined,
        page: pagina + 1,
      }),
  });

  const estadosChip = rol === undefined ? [] : estadosConTarea(rol);
  const conteos = useQuery({
    queryKey: ["expedientes", "conteos", { busqueda: numero, id }],
    queryFn: () =>
      api.expedientes.conteos({ numero_expediente: numero || undefined, id: id ? Number(id) : undefined }),
    enabled: estadosChip.length > 0,
    staleTime: 30_000,
  });
  const opcionesChip = [
    { value: "", label: "Todos" },
    ...estadosChip.map((e) => ({
      value: e,
      label: estadoExpediente(e).label,
      count: conteos.data?.por_estado[e] ?? (conteos.data ? 0 : undefined),
    })),
  ];

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ["expedientes"] });
  const cerrar = () => setDialogo(null);
  const fallo = (e: unknown) => {
    cerrar();
    notify(mensajeDeError(e), { severity: "error" });
  };

  const eliminar = useMutation({
    mutationFn: (e: Expediente) => api.expedientes.eliminar(e.id),
    onSuccess: (_d, e) => {
      cerrar();
      notify(`Expediente ${e.id} eliminado`);
      refrescar();
    },
    onError: fallo,
  });
  const confirmar = useMutation({
    mutationFn: (e: Expediente) => api.expedientes.confirmarEnvio(e.id),
    onSuccess: (_d, e) => {
      cerrar();
      notify(`Expediente ${e.id} enviado a Nación`);
      refrescar();
    },
    onError: fallo,
  });
  const recepcionar = useMutation({
    mutationFn: (e: Expediente) => api.expedientes.recepcionar(e.id),
    onSuccess: (_d, e) => {
      notify(`Expediente ${e.id} recepcionado`);
      refrescar();
    },
    onError: fallo,
  });
  const descargar = useMutation({
    mutationFn: async (e: Expediente) =>
      descargarBlob(await api.expedientes.descargarExcelMasivo(e.id), `expediente_${e.id}.xlsx`),
    onError: fallo,
  });

  const exportar = useMutation({
    mutationFn: async () =>
      descargarBlob(
        await api.expedientes.exportar({
          estado: estado || undefined,
          numero_expediente: numero || undefined,
          id: id ? Number(id) : undefined,
        }),
        "expedientes.xlsx",
      ),
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const filtros: AppliedFilterValue[] = [
    ...(id ? [{ field: "id", value: id }] : []),
    ...(numero ? [{ field: "numero", value: numero }] : []),
    ...(estado ? [{ field: "estado", value: estado }] : []),
  ];
  const aplicar = (lista: AppliedFilterValue[]) => {
    const nuevoId = (lista.find((f) => f.field === "id")?.value ?? "").trim();
    if (nuevoId && !/^\d+$/.test(nuevoId)) {
      notify("El ID tiene que ser un número, por ejemplo 294.", { severity: "info" });
    }
    setId(/^\d+$/.test(nuevoId) ? nuevoId : "");
    setNumero(lista.find((f) => f.field === "numero")?.value ?? "");
    setEstado(lista.find((f) => f.field === "estado")?.value ?? "");
    setPagina(0);
  };

  const columnas: DataTableColumn<Expediente>[] = [
    { id: "id", header: "ID", width: 56, render: (e) => e.id },
    {
      id: "numero",
      header: "NÚMERO DE EXPEDIENTE",
      render: (e) => (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <span>{e.numero_expediente || "—"}</span>
          {e.tiene_novedad && <Chip color="info" label="Novedad" size="small" />}
        </Stack>
      ),
    },
    { id: "creacion", header: "Creación", width: 100, render: (e) => formatearFecha(e.fecha_creacion) },
    { id: "provincia", header: "Provincia", width: 120, render: (e) => e.provincia || "—" },
    {
      id: "estado",
      header: "Estado",
      width: 190,
      render: (e) => {
        const visual = estadoExpediente(e.estado);
        // The chip keeps its natural width: the DS caps it at 100% of the cell and clips the label.
        return (
          <StateChip
            label={visual.label}
            color={visual.color}
            sx={{ maxWidth: "none", "& .MuiChip-label": { overflow: "visible" } }}
          />
        );
      },
      secondary: (e) => resumenSubsanacion(e.legajos_a_subsanar, e.legajos_subsanados),
    },
    {
      id: "equipo",
      header: "Equipo técnico",
      width: 160,
      render: (e) => equipoTecnico(e.equipo_tecnico),
    },
  ];

  const acciones = (e: Expediente) => {
    const propias = accionesFila(rol, e.estado);
    return (
      <RowActions>
        <RowAction
          label={`Ver expediente ${e.id}`}
          icon={<VisibilityIcon fontSize="small" />}
          onClick={() => navegar(`/expedientes/${e.id}`)}
        />
        {puedeDescargarExcelOriginal(rol) ? (
          <RowAction
            label={`Descargar Excel original del expediente ${e.id}`}
            icon={<FileDownloadIcon fontSize="small" />}
            disabled={descargar.isPending}
            onClick={() => descargar.mutate(e)}
          />
        ) : null}
        {propias.includes("editar") ? (
          <RowAction
            label={`Editar expediente ${e.id}`}
            icon={<EditIcon fontSize="small" />}
            onClick={() => navegar(`/expedientes/${e.id}`)}
          />
        ) : null}
        {propias.includes("confirmar") ? (
          <RowAction
            label={`Confirmar envío del expediente ${e.id}`}
            icon={<SendIcon fontSize="small" />}
            onClick={() => setDialogo({ tipo: "confirmar", expediente: e })}
          />
        ) : null}
        {propias.includes("recepcionar") ? (
          <RowAction
            label={`Recepcionar expediente ${e.id}`}
            icon={<MoveToInboxIcon fontSize="small" />}
            disabled={recepcionar.isPending}
            onClick={() => recepcionar.mutate(e)}
          />
        ) : null}
        {propias.includes("asignar") ? (
          <RowAction
            label={`Asignar equipo técnico al expediente ${e.id}`}
            icon={<PersonAddIcon fontSize="small" />}
            onClick={() => setDialogo({ tipo: "asignar", expediente: e })}
          />
        ) : null}
        {propias.includes("eliminar") ? (
          <RowAction
            label={`Eliminar expediente ${e.id}`}
            color="error"
            icon={<DeleteIcon fontSize="small" />}
            onClick={() => setDialogo({ tipo: "eliminar", expediente: e })}
          />
        ) : null}
      </RowActions>
    );
  };

  const sel = dialogo?.expediente;
  const resumen = sel ? `${estadoExpediente(sel.estado).label} · ${sel.provincia}` : "";

  const total = consulta.data?.count;
  const nuevo = puedeCrearExpediente(rol);
  const resultados =
    total !== undefined || nuevo ? (
      <Box
        component="span"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}
      >
        <span>{total !== undefined ? plural(total, "expediente", "expedientes") : null}</span>
        {nuevo ? (
          <Button variant="contained" startIcon={<AddIcon />} component={RouterLink} to="/expedientes/nuevo">
            Nuevo expediente
          </Button>
        ) : null}
      </Box>
    ) : undefined;

  return (
    <>
      <PageHeader
        title={tituloBandeja(rol)}
        titleVariant="h4Bold"
        // The hub lives in Django, outside this SPA router: a plain navigation, not a route.
        onBack={() => window.location.assign("/inicio/")}
        actions={
          <Button
            variant="text"
            startIcon={<DownloadIcon />}
            disabled={exportar.isPending}
            onClick={() => exportar.mutate()}
          >
            Exportar búsqueda
          </Button>
        }
      />

      <Stack spacing={2}>
        <FilterBar
          fields={CAMPOS}
          value={filtros}
          onChange={aplicar}
          resultCount={resultados}
          quickFilters={
            estadosChip.length > 0 ? (
              <FilterChipGroup
                aria-label="Filtro rápido por estado"
                options={opcionesChip}
                value={estado}
                onChange={(v) => {
                  setEstado(v);
                  setPagina(0);
                }}
              />
            ) : undefined
          }
        />

        {consulta.isError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => consulta.refetch()}>
                Reintentar
              </Button>
            }
          >
            {mensajeDeError(consulta.error)}
          </Alert>
        ) : (
          <DataTable
            aria-label="Expedientes"
            columns={columnas}
            rows={consulta.data?.results ?? []}
            getRowId={(e) => e.id}
            actions={acciones}
            actionsWidth={124}
            minWidth={1138}
            loading={consulta.isPending}
            emptyMessage="No hay expedientes que coincidan con el filtro."
            pagination={{
              page: pagina,
              rowsPerPage: TAMANO_PAGINA,
              rowsPerPageOptions: [TAMANO_PAGINA],
              count: consulta.data?.count ?? 0,
              onPageChange: setPagina,
            }}
          />
        )}
      </Stack>

      {dialogo?.tipo === "eliminar" && sel ? (
        <ConfirmDialog
          open
          destructive
          title={`¿Eliminar el expediente ${sel.id}?`}
          body={`${resumen} · creado el ${formatearFecha(sel.fecha_creacion)}. ${
            sel.legajos_total === 1
              ? "Su legajo no se borra: solo se desvincula del expediente."
              : `Sus ${plural(sel.legajos_total, "legajo", "legajos")} no se borran: solo se desvinculan del expediente.`
          } Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar expediente"
          loading={eliminar.isPending}
          onConfirm={() => eliminar.mutate(sel)}
          onClose={cerrar}
        />
      ) : null}
      {dialogo?.tipo === "confirmar" && sel ? (
        <ConfirmDialog
          open
          title={`¿Confirmar el envío del expediente ${sel.id}?`}
          body={`${sel.provincia} · ${plural(sel.legajos_total, "legajo", "legajos")}. ${AVISO_DESPUES_DEL_ENVIO}`}
          confirmLabel="Confirmar envío"
          loading={confirmar.isPending}
          onConfirm={() => confirmar.mutate(sel)}
          onClose={cerrar}
        />
      ) : null}
      {dialogo?.tipo === "asignar" && sel ? (
        <AsignarEquipoDialog
          expediente={sel}
          onClose={cerrar}
          onAsignado={(tecnico) => {
            cerrar();
            notify(`Equipo técnico asignado al expediente ${sel.id}${tecnico ? `: ${tecnico}` : ""}`);
            refrescar();
          }}
          onQuitado={(tecnico) => {
            cerrar();
            notify(`Se quitó a ${tecnico} del expediente ${sel.id}.`);
            refrescar();
          }}
        />
      ) : null}
    </>
  );
}
