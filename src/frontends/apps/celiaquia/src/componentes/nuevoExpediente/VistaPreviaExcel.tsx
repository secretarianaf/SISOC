import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type { PreviewExcel } from "@sisoc/api";

/**
 * Vista previa del Excel (Sisoc/Preview cell): columnas tal como vienen en el
 * archivo, scroll horizontal y un aviso de que al crear se cargan los legajos.
 */
export function VistaPreviaExcel({ preview }: { preview: PreviewExcel }) {
  return (
    <Stack spacing={2}>
      <Alert severity="info">
        Al crear el expediente se cargan los legajos de este archivo.
      </Alert>
      <Box>
        <Typography variant="subtitle1" component="h2" sx={{ mb: 1 }}>
          Vista previa del Excel
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {`Se muestran ${preview.shown_rows} de ${preview.total_rows} filas.`}
        </Typography>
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
      </Box>
    </Stack>
  );
}
