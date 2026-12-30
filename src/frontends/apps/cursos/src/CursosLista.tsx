import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AddIcon from "@mui/icons-material/Add";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import SearchIcon from "@mui/icons-material/Search";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { Alert, Button, InputAdornment, MenuItem, Paper, Stack, Tab, Tabs, TextField, Link, Typography } from "@mui/material";
import { ConfirmDialog, DataTable, PageHeader, RowAction, RowActions, StateChip, useNotify } from "@sisoc/ui/ds";
import type { DataTableColumn, StateChipColor } from "@sisoc/ui/ds";
import { cursosApi, mensajeDeError } from "@sisoc/api";
import type { AccesoCursos, EstadoCurso, FilaCurso } from "@sisoc/api";
import { fechaCurso } from "./cursoConfig";

const estados: Record<EstadoCurso, { label: string; plural: string; color: StateChipColor }> = {
  borrador: { label: "Borrador", plural: "Borradores", color: "neutral" },
  pendiente: { label: "Pendiente de aprobación", plural: "Pendientes", color: "warning" },
  con_cambios: { label: "Con cambios", plural: "Con cambios", color: "error" },
  aprobado: { label: "Publicado", plural: "Publicados", color: "success" },
  desactivado: { label: "Oculto", plural: "Ocultos", color: "neutral" },
};
type FiltroCursos = EstadoCurso | "todos" | "publicados" | "ocultos" | "en_revision";

export function EstadoChip({ estado, curso, contextoRevision = false }: { estado: EstadoCurso; curso?: FilaCurso; contextoRevision?: boolean }) {
  const publicado = Boolean(curso?.tiene_publicacion);
  const mostrarRevision = contextoRevision && (estado === "pendiente" || estado === "con_cambios");
  const label = publicado && !mostrarRevision ? (curso?.activo ? "Publicado" : "Oculto") : estados[estado].label;
  const detalle = publicado && mostrarRevision ? "Actualización de un curso publicado"
    : publicado && estado === "pendiente" ? "Cambios en revisión"
    : publicado && estado === "con_cambios" ? "Cambios pedidos"
    : publicado && estado === "borrador" ? "Cambios en borrador" : null;
  return <Stack sx={{ alignItems: "flex-start" }} spacing={0.5}>
    <StateChip label={label} color={publicado && !mostrarRevision ? (curso?.activo ? "success" : "neutral") : estados[estado].color} />
    {detalle && <Typography variant="caption" color="text.secondary">{detalle}</Typography>}
  </Stack>;
}

export function CursosLista({ acceso, bandeja = false }: { acceso: AccesoCursos; bandeja?: boolean }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const notify = useNotify();
  const [estado, estadoSet] = useState<FiltroCursos>(bandeja ? "pendiente" : "todos");
  const [cursoADesactivar, seleccionarCurso] = useState<FilaCurso | null>(null);
  const [busqueda, buscar] = useState("");
  const [tipo, seleccionarTipo] = useState<"todos" | "pas">("todos");
  const [orden, ordenar] = useState<"reciente" | "titulo">("reciente");
  const [page, setPage] = useState(0);
  const [filasPorPagina, setFilasPorPagina] = useState(10);
  const filtros = {
    bandeja, q: busqueda, orden, page: page + 1, page_size: filasPorPagina,
    estado: estado === "todos" || estado === "publicados" || estado === "ocultos" || estado === "en_revision" ? undefined : estado,
    publicados: estado === "publicados" ? true : undefined,
    ocultos: estado === "ocultos" ? true : undefined,
    en_revision: estado === "en_revision" ? true : undefined,
    tipo_curso: tipo === "todos" ? undefined : tipo,
  };
  const lista = useQuery({ queryKey: ["cursos", "lista", filtros], queryFn: () => cursosApi.lista(filtros) });
  const nuevo = useMutation({
    mutationFn: cursosApi.crear,
    onSuccess: (curso) => {
      client.setQueryData(["curso", curso.id], curso);
      void client.invalidateQueries({ queryKey: ["cursos", "lista"] });
      void navigate(`/curso/${curso.id}/editar/`);
    },
  });
  const desactivar = useMutation({
    mutationFn: (curso: FilaCurso) => cursosApi.actuar(curso.id, curso.revision, { accion: curso.activo ? "ocultar" : "mostrar" }),
    onError: (error) => notify(mensajeDeError(error), { severity: "error" }),
    onSuccess: (curso) => {
      client.setQueryData(["curso", curso.id], curso);
      void client.invalidateQueries({ queryKey: ["cursos", "lista"] });
      void client.invalidateQueries({ queryKey: ["curso", curso.id, "historial"] });
      notify(curso.activo ? `Mostraste ${curso.titulo}. Ya está otra vez en el catálogo.`
        : `Ocultaste ${curso.titulo}. Ya no está en el catálogo; quienes están inscriptos lo siguen cursando.`, { severity: "success", action: { label: "Deshacer", onClick: () => desactivar.mutate(curso) } });
      seleccionarCurso(null);
      setPage(0);
    },
  });
  const tabs: FiltroCursos[] = bandeja
    ? ["pendiente", "con_cambios", "publicados", "ocultos"]
    : ["todos", "borrador", "en_revision", "con_cambios", "publicados", "ocultos"];
  const contextoRevision = bandeja && (estado === "pendiente" || estado === "con_cambios");
  const columns: DataTableColumn<FilaCurso>[] = [
    { id: "titulo", header: "Curso", render: (curso) => <Link component={RouterLink} to={bandeja ? `/para-aprobar/${curso.id}/` : `/curso/${curso.id}/editar/`}>{curso.titulo || "Curso sin título"}</Link> },
    { id: "tipo", header: "Tipo", width: 170, render: () => "Curso PAS" },
    { id: "modulos", header: "Módulos", width: 80, align: "center", render: (curso) => curso.modulos_total },
    { id: "estado", header: "Estado", width: 210, render: (curso) => <EstadoChip estado={curso.estado_flujo ?? curso.estado} curso={curso} contextoRevision={contextoRevision} /> },
    { id: "fecha", header: estado === "ocultos" && bandeja ? "Ocultado" : estado === "publicados" && bandeja ? "Publicado el" : bandeja ? "Enviado" : "Actualizado", width: 120,
      render: (curso) => fechaCurso(bandeja ? (estado === "ocultos" ? curso.ocultado_en : estado === "publicados" ? curso.publicado_en : curso.enviado) : curso.actualizado) },
    ...(estado === "ocultos" && !bandeja ? [{ id: "ocultado", header: "Ocultado", render: (curso: FilaCurso) => fechaCurso(curso.ocultado_en) }] : []),
  ];
  const titulo = bandeja ? "Cursos para aprobar" : "Constructor de cursos";
  return (
    <>
      <PageHeader
        title={titulo}
        subtitle={bandeja
          ? "Revisá los cursos que el equipo envió. Podés aprobarlos o pedir cambios con comentarios por momento."
          : "Armá, revisá y enviá a aprobación los cursos de Formando Capital Humano."}
        icon={bandeja ? <TaskAltIcon /> : <SchoolOutlinedIcon />}
        onBack={() => window.location.assign("/inicio/")}
        actions={!bandeja && acceso.crear
          ? <Button variant="contained" startIcon={<AddIcon />} loading={nuevo.isPending} onClick={() => nuevo.mutate()}>Nuevo curso</Button>
          : undefined}
      />
      {nuevo.error && <Alert severity="error" sx={{ mb: 2 }}>{mensajeDeError(nuevo.error)}</Alert>}
      <Paper variant="outlined" sx={{ borderRadius: (t) => `${t.radius.large}px`, p: { xs: 1, md: 3 } }}>
        <Stack spacing={2}>
          <Tabs
            aria-label="Estado del curso"
            value={estado}
            onChange={(_, value: FiltroCursos) => { estadoSet(value); setPage(0); }}
            variant="scrollable"
            scrollButtons="auto"
          >
            {tabs.map((tab) => (
              <Tab key={tab} value={tab} label={`${tab === "todos" ? "Todos" : tab === "publicados" ? "Publicados" : tab === "ocultos" ? "Ocultos" : tab === "en_revision" ? "En revisión" : estados[tab].plural} (${lista.data?.conteos[tab] ?? "…"})`} />
            ))}
          </Tabs>
          {!bandeja && (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                fullWidth placeholder="Buscar por nombre del curso" value={busqueda}
                onChange={(e) => { buscar(e.target.value); setPage(0); }}
                slotProps={{
                  htmlInput: { "aria-label": "Buscar por nombre del curso" },
                  input: { startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> },
                }}
              />
              <TextField select label="Tipo" value={tipo} sx={{ minWidth: 150 }}
                onChange={(e) => { seleccionarTipo(e.target.value === "pas" ? "pas" : "todos"); setPage(0); }}>
                <MenuItem value="todos">Todos los tipos</MenuItem>
                <MenuItem value="pas">Curso PAS</MenuItem>
              </TextField>
              <TextField select label="Orden" value={orden} sx={{ minWidth: 210 }}
                onChange={(e) => { ordenar(e.target.value === "titulo" ? "titulo" : "reciente"); setPage(0); }}>
                <MenuItem value="reciente">Última actualización</MenuItem>
                <MenuItem value="titulo">Nombre del curso</MenuItem>
              </TextField>
            </Stack>
          )}
          {lista.error ? <Alert severity="error">{mensajeDeError(lista.error)}</Alert> : (
            <DataTable
              aria-label={titulo} surface="none" columns={columns} getRowId={(curso) => curso.id}
              rows={lista.data?.results ?? []} loading={lista.isFetching}
              actionsHeader="Acciones" actionsWidth={120} minWidth={920}
              emptyMessage={bandeja ? "No hay cursos en este estado." : "No encontramos cursos con estos filtros."}
              pagination={lista.data
                ? { count: lista.data.count, rowsPerPage: filasPorPagina, page, onPageChange: setPage,
                  rowsPerPageOptions: [10, 25, 50, 100], showPageCount: true,
                  onRowsPerPageChange: (cantidad) => { setFilasPorPagina(cantidad); setPage(0); } }
                : undefined}
              actions={contextoRevision ? undefined : (curso) => {
                const nombre = curso.titulo || "curso sin título";
                const ruta = bandeja ? `/para-aprobar/${curso.id}/` : `/curso/${curso.id}/editar/`;
                return (
                  <RowActions>
                    {!bandeja && acceso.editar && curso.estado !== "pendiente" && (
                      <RowAction onClick={() => void navigate(ruta)} label={`Editar ${nombre}`} icon={<EditOutlinedIcon />} />
                    )}
                    {acceso.aprobar && curso.tiene_publicacion && (
                      <RowAction label={curso.activo ? "Ocultar" : "Mostrar"} icon={curso.activo ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
                        onClick={() => { desactivar.reset(); if (curso.activo) seleccionarCurso(curso); else desactivar.mutate(curso); }} />
                    )}
                  </RowActions>
                );
              }}
            />
          )}
        </Stack>
      </Paper>
      <ConfirmDialog
        open={cursoADesactivar !== null}
        title={`¿Ocultar ${cursoADesactivar?.titulo || "curso"}?`}
        body="Deja de aparecer en el catálogo y nadie más se puede inscribir. Quienes están inscriptos lo siguen cursando. Lo podés volver a mostrar cuando quieras."
        confirmLabel="Ocultar curso"
        loading={desactivar.isPending}
        onClose={() => seleccionarCurso(null)}
        onConfirm={() => { if (cursoADesactivar) desactivar.mutate(cursoADesactivar); }}
      >
        {desactivar.error && <Alert severity="error" sx={{ mt: 2 }}>{mensajeDeError(desactivar.error)}</Alert>}
      </ConfirmDialog>
    </>
  );
}
