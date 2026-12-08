import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { SectionHeader } from "@sisoc/ui/ds";
import type { PreviewExcel } from "@sisoc/api";

/**
 * Vista previa del Excel (Sisoc/Preview cell): tarjeta con el resumen del archivo y las
 * columnas tal como vienen, con scroll horizontal.
 */
export function VistaPreviaExcel({ preview, archivo }: { preview: PreviewExcel; archivo: string }) {
  const columnas = preview.headers.length;
  const filas = preview.total_rows;
  return (
    <Card component="section" aria-label="Vista previa del Excel">
      <CardContent>
        <SectionHeader
          title="Vista previa del Excel"
          subtitle={`${archivo} · ${filas} ${filas === 1 ? "fila" : "filas"} · ${columnas} ${columnas === 1 ? "columna" : "columnas"}. Revisá que las columnas coincidan con la plantilla: al crear el expediente se cargan los legajos.`}
        />
        <Paper variant="outlined">
          <TableContainer sx={{ overflowX: "auto", maxHeight: 420 }}>
            <Table size="small" stickyHeader aria-label="Vista previa del Excel">
              <TableHead>
                <TableRow>
                  {preview.headers.map((h) => (
                    <TableCell key={h} sx={{ whiteSpace: "nowrap" }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {preview.rows.map((row, i) => (
                  <TableRow key={i} hover>
                    {preview.headers.map((h) => (
                      <TableCell key={h} sx={{ whiteSpace: "nowrap" }}>
                        {String(row[h] ?? "")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          Desplazá la tabla hacia los costados para ver todas las columnas.
        </Typography>
      </CardContent>
    </Card>
  );
}
