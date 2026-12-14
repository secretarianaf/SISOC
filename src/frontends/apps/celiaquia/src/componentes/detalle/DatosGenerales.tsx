import { useMutation } from "@tanstack/react-query";
import Link from "@mui/material/Link";
import { DataField, DataFieldGroup, DataPanel, useNotify } from "@sisoc/ui/ds";
import { formatearFecha, formatearFechaHora } from "@sisoc/ui";
import { descargarBlob, mensajeDeError } from "@sisoc/api";
import type { AsignacionTecnico, Expediente, Legajo } from "@sisoc/api";
import { api } from "../../api";
import { estadoExpediente } from "../../dominio/estados";
import { puedeDescargarExcelOriginal } from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { resumenLegajos } from "./formato";

/** "Laura Méndez, Diego Fernández y Brenda Cardone". */
const listar = (nombres: string[]) =>
  nombres.length <= 1 ? (nombres[0] ?? "") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;

/**
 * Datos generales del expediente (Sisoc/Data panel): tres grupos, Expediente,
 * Asignación y Documentación. Sin el nombre del Excel ni el usuario/hora del
 * procesamiento: el API no los entrega.
 */
export function DatosGenerales({
  expediente,
  rol,
  legajos,
  asignaciones,
  registrosErroneos,
}: {
  expediente: Expediente;
  rol: Rol;
  legajos: Legajo[];
  asignaciones: AsignacionTecnico[];
  registrosErroneos: number;
}) {
  const notify = useNotify();
  const descargar = useMutation({
    mutationFn: async () =>
      descargarBlob(await api.expedientes.descargarExcelMasivo(expediente.id), `excel_original_${expediente.id}.xlsx`),
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const equipo = listar(asignaciones.filter((a) => a.activa).map((a) => a.tecnico.nombre));
  const carga = [expediente.usuario_provincia?.nombre, formatearFechaHora(expediente.fecha_creacion)]
    .filter(Boolean)
    .join(" · ");

  return (
    <DataPanel title="Datos generales" subtitle={`Última actualización: ${formatearFecha(expediente.fecha_modificacion)}`}>
      <DataFieldGroup title="Expediente">
        <DataField label="ID" value={expediente.id} />
        <DataField label="Número de expediente" value={expediente.numero_expediente} />
        <DataField label="Fecha de creación" value={formatearFecha(expediente.fecha_creacion)} />
        <DataField label="Provincia" value={expediente.provincia} />
      </DataFieldGroup>
      <DataFieldGroup title="Asignación">
        <DataField label="Equipo técnico" value={equipo || "Sin asignar"} />
        <DataField label="Estado" value={estadoExpediente(expediente.estado).label} />
        <DataField label="Legajos" value={resumenLegajos(legajos, { registrosErroneos })} />
      </DataFieldGroup>
      <DataFieldGroup title="Documentación">
        {puedeDescargarExcelOriginal(rol) ? (
          <DataField
            label="Excel original"
            value={
              <Link component="button" type="button" variant="body2" onClick={() => descargar.mutate()} disabled={descargar.isPending}>
                Descargar Excel original
              </Link>
            }
          />
        ) : null}
        <DataField label="Carga" value={carga} />
      </DataFieldGroup>
    </DataPanel>
  );
}
