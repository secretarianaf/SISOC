import Grid from "@mui/material/Grid";
import { DataField, DataFieldGroup } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import type { Legajo } from "@sisoc/api";
import { etiquetaRolLegajo, formatearCuil } from "../detalle/formato";
import { SeccionLegajo } from "./SeccionLegajo";

/**
 * Datos de la persona. El API del legajo solo entrega nombre, CUIL, rol y alta:
 * fecha de nacimiento, sexo, domicilio y contacto (columnas Domicilio y Contacto
 * de Figma) no se dibujan hasta que el legajo los exponga.
 */
export function DatosPersonales({ legajo, subtitulo }: { legajo: Legajo; subtitulo: string }) {
  return (
    <SeccionLegajo titulo="Datos personales" subtitulo={subtitulo}>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 4 }}>
          <DataFieldGroup title="Persona">
            <DataField label="Nombre" value={legajo.ciudadano} />
            <DataField label="CUIL" value={formatearCuil(legajo.documento)} />
            <DataField label="Rol" value={etiquetaRolLegajo(legajo.rol)} />
            <DataField label="Alta" value={formatearFecha(legajo.creado_en)} />
          </DataFieldGroup>
        </Grid>
      </Grid>
    </SeccionLegajo>
  );
}
