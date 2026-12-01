import { useState } from "react";
import type { ReactNode } from "react";
import PauseIcon from "@mui/icons-material/Pause";
import PersonRemoveIcon from "@mui/icons-material/PersonRemove";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import type { CupoMovimiento, Legajo } from "@sisoc/api";
import { formatearFecha, formatearFechaHora } from "@sisoc/ui";
import { DataTable, RowAction, RowActions, StateChip } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import { estadoMovimiento } from "../../dominio/estados";
import { BuscadorPersonas } from "./BuscadorPersonas";
import { coincide } from "./coincide";
import type { AccionCupo } from "./MotivoCupoDialog";

const FILAS_POR_PAGINA = [5, 10, 25];

/** Paginación del lado del cliente: 5 filas por defecto, con "Filas por página". */
function usePaginaLocal<T>(filas: T[]) {
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(FILAS_POR_PAGINA[0]);
  const ultima = Math.max(0, Math.ceil(filas.length / rowsPerPage) - 1);
  const actual = Math.min(page, ultima);
  return {
    visibles: filas.slice(actual * rowsPerPage, (actual + 1) * rowsPerPage),
    reiniciar: () => setPage(0),
    pagination: {
      page: actual,
      rowsPerPage,
      rowsPerPageOptions: FILAS_POR_PAGINA,
      count: filas.length,
      onPageChange: setPage,
      onRowsPerPageChange: (n: number) => {
        setRowsPerPage(n);
        setPage(0);
      },
    },
  };
}

/**
 * Sisoc/Cupo row: Legajo · Persona (con CUIL) · Expediente · Desde · Detalle · Acciones.
 * `desde` y `detalle` salen de los movimientos del cupo cuando la API los trae; si no, "—".
 */
export function TablaCupo({
  filas,
  cargando,
  acciones,
  onAccion,
  etiqueta,
  vacio,
  desde,
  detalle,
}: {
  filas: Legajo[];
  cargando: boolean;
  /** Acciones disponibles en esta pestaña; vacío para solo lectura. */
  acciones: AccionCupo[];
  onAccion: (legajo: Legajo, accion: AccionCupo) => void;
  etiqueta: string;
  vacio: string;
  /** Fecha desde la que la persona está en este estado (ISO), si se conoce. */
  desde?: (legajo: Legajo) => string | undefined;
  /** Detalle de la fila (por ejemplo el motivo de la suspensión). */
  detalle?: (legajo: Legajo) => ReactNode;
}) {
  const [consulta, setConsulta] = useState("");
  const filtradas = filas.filter((l) => coincide(consulta, l.id, l.ciudadano, l.documento));
  const { visibles, pagination, reiniciar } = usePaginaLocal(filtradas);

  const columnas: DataTableColumn<Legajo>[] = [
    { id: "legajo", header: "Legajo", width: 72, render: (l) => `#${l.id}` },
    {
      id: "persona",
      header: "Persona",
      render: (l) => l.ciudadano,
      secondary: (l) => `CUIL ${l.documento}`,
    },
    { id: "expediente", header: "Expediente", width: 100, render: (l) => l.expediente_id },
    { id: "desde", header: "Desde", width: 120, render: (l) => formatearFecha(desde?.(l)) },
    { id: "detalle", header: "Detalle", width: 300, render: (l) => detalle?.(l) || "—" },
  ];

  return (
    <>
      <BuscadorPersonas
        value={consulta}
        onChange={(valor) => {
          setConsulta(valor);
          reiniciar();
        }}
      />
      <DataTable
        aria-label={etiqueta}
        surface="none"
        columns={columnas}
        rows={visibles}
        getRowId={(l) => l.id}
        loading={cargando}
        emptyMessage={consulta ? "Ninguna persona coincide con la búsqueda." : vacio}
        minWidth={784}
        actionsWidth={92}
        pagination={pagination}
        actions={
          acciones.length > 0
            ? (l) => (
                <RowActions>
                  {acciones.includes("suspender") ? (
                    <RowAction
                      label={`Suspender a ${l.ciudadano}`}
                      icon={<PauseIcon fontSize="small" />}
                      onClick={() => onAccion(l, "suspender")}
                    />
                  ) : null}
                  {acciones.includes("reactivar") ? (
                    <RowAction
                      label={`Reactivar a ${l.ciudadano}`}
                      icon={<PlayArrowIcon fontSize="small" />}
                      onClick={() => onAccion(l, "reactivar")}
                    />
                  ) : null}
                  {acciones.includes("baja") ? (
                    <RowAction
                      label={`Dar de baja a ${l.ciudadano}`}
                      color="error"
                      icon={<PersonRemoveIcon fontSize="small" />}
                      onClick={() => onAccion(l, "baja")}
                    />
                  ) : null}
                </RowActions>
              )
            : undefined
        }
      />
    </>
  );
}

/**
 * Sisoc/Movement row: Fecha (con hora) · Persona · Movimiento · Motivo · Responsable.
 * La API devuelve el id del legajo: el nombre y el CUIL salen de `personas` (los
 * legajos con cupo activo o en suspensión); si no está ahí, "Legajo N".
 */
export function TablaMovimientos({
  filas,
  cargando,
  personas,
}: {
  filas: CupoMovimiento[];
  cargando: boolean;
  personas: Map<number, Legajo>;
}) {
  const [consulta, setConsulta] = useState("");
  const filtradas = filas.filter((m) => {
    const p = m.legajo_id != null ? personas.get(m.legajo_id) : undefined;
    return coincide(consulta, m.legajo_id, p?.ciudadano, p?.documento);
  });
  const { visibles, pagination, reiniciar } = usePaginaLocal(filtradas);

  const columnas: DataTableColumn<CupoMovimiento>[] = [
    { id: "fecha", header: "Fecha", width: 140, render: (m) => formatearFechaHora(m.creado_en) },
    {
      id: "persona",
      header: "Persona",
      render: (m) => {
        if (m.legajo_id == null) return "—";
        return personas.get(m.legajo_id)?.ciudadano ?? `Legajo ${m.legajo_id}`;
      },
      secondary: (m) => {
        const p = m.legajo_id != null ? personas.get(m.legajo_id) : undefined;
        return p ? `CUIL ${p.documento}` : undefined;
      },
    },
    {
      id: "movimiento",
      header: "Movimiento",
      width: 150,
      render: (m) => {
        const e = estadoMovimiento(m.tipo);
        return <StateChip label={e.label} color={e.color} />;
      },
    },
    { id: "motivo", header: "Motivo", width: 300, render: (m) => m.motivo || "—" },
    { id: "responsable", header: "Responsable", width: 160, render: (m) => m.usuario.nombre },
  ];
  return (
    <>
      <BuscadorPersonas
        value={consulta}
        onChange={(valor) => {
          setConsulta(valor);
          reiniciar();
        }}
      />
      <DataTable
        aria-label="Movimientos del cupo"
        surface="none"
        columns={columnas}
        rows={visibles}
        getRowId={(m) => m.id}
        loading={cargando}
        emptyMessage={consulta ? "Ningún movimiento coincide con la búsqueda." : "Todavía no hay movimientos en este cupo."}
        minWidth={1046}
        pagination={pagination}
      />
    </>
  );
}
