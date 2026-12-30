import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Button,
  LinearProgress, List, ListItem, ListItemText, Stack, Typography,
} from "@mui/material";
import { cursosApi, mensajeDeError } from "@sisoc/api";

const fechaYHora = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires",
});
const campos: Record<string, string> = {
  categoria: "Categoría", nombre_interno: "Nombre interno", prefijo_constancia: "Prefijo de constancia",
  titulo: "Título", descripcion: "Bajada", imagen_portada: "Imagen de portada", puntos: "Puntaje",
  presentacion: "Presentación", objetivos: "Objetivos", recorrido: "Recorrido en texto",
  mapa_recorrido_pdf: "Mapa del recorrido", modulos: "Módulos", video_integrador: "Video integrador",
  minimo_aciertos: "Mínimo de aciertos", preguntas: "Preguntas de evaluación",
  encuesta_cierre: "Encuesta de cierre", constancia: "Constancia", nota_aprobacion: "Nota para quien aprueba",
};

export function HistorialCurso({ cursoId }: { cursoId: number }) {
  const [abierto, abrir] = useState(false);
  const [pagina, setPagina] = useState(1);
  const { data, error, isPending } = useQuery({
    queryKey: ["curso", cursoId, "historial", pagina],
    queryFn: () => cursosApi.historial(cursoId, pagina),
    enabled: abierto,
  });

  return (
    <Accordion variant="outlined" disableGutters expanded={abierto} onChange={(_, valor) => abrir(valor)}
      sx={{ borderRadius: 2, "&::before": { display: "none" } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />} id="historial-curso" aria-controls="cambios-del-curso">
        <Typography component="h2" variant="h6">Historial de cambios</Typography>
      </AccordionSummary>
      <AccordionDetails>
        {abierto && isPending && <LinearProgress aria-label="Cargando el historial" />}
        {error && <Alert severity="error">{mensajeDeError(error)}</Alert>}
        {data?.count === 0 && <Typography color="text.secondary">Todavía no hay cambios registrados.</Typography>}
        {data && data.count > 0 && (
          <>
            <List disablePadding>
              {data.results.map((cambio) => (
                <ListItem key={cambio.id} divider disableGutters>
                  <ListItemText
                    primary={cambio.accion}
                    secondary={[
                      cambio.usuario,
                      fechaYHora.format(new Date(cambio.fecha)),
                      cambio.campos.map((campo) => campos[campo] ?? campo).join(", "),
                    ].filter(Boolean).join(" · ")}
                  />
                </ListItem>
              ))}
            </List>
            {(data.previous || data.next) && (
              <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end", mt: 2 }}>
                <Button disabled={!data.previous} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
                <Button disabled={!data.next} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
              </Stack>
            )}
          </>
        )}
      </AccordionDetails>
    </Accordion>
  );
}
