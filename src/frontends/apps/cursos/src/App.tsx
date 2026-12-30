import { useQuery } from "@tanstack/react-query";
import { Route, Routes, useParams } from "react-router-dom";
import FolderSharedOutlinedIcon from "@mui/icons-material/FolderSharedOutlined";
import { Alert, LinearProgress } from "@mui/material";
import { DsAppShell } from "@sisoc/ui/ds";
import { cursosApi, mensajeDeError } from "@sisoc/api";
import type { AccesoCursos } from "@sisoc/api";
import { CursosLista } from "./CursosLista";
import { CursoEditor } from "./CursoEditor";
import { CursoRevision } from "./CursoRevision";

function CursoRoute({ acceso, revision }: { acceso: AccesoCursos; revision?: boolean }) {
  const id = Number(useParams().id);
  const curso = useQuery({
    queryKey: ["curso", id],
    queryFn: () => cursosApi.detalle(id),
    enabled: Number.isSafeInteger(id) && id > 0 && (!revision || acceso.aprobar),
    refetchOnMount: "always",
  });
  if (revision && !acceso.aprobar) return <Alert severity="error">No tenés permiso para aprobar cursos.</Alert>;
  if (!Number.isSafeInteger(id) || id < 1) return <Alert severity="error">No encontramos ese curso.</Alert>;
  // El editor y la revisión copian el detalle al montar: no pueden partir de la caché.
  if (!curso.isFetchedAfterMount) return <LinearProgress aria-label="Cargando el curso" />;
  if (curso.error) return <Alert severity="error">{mensajeDeError(curso.error)}</Alert>;
  if (!curso.data) return null;
  return revision
    ? <CursoRevision key={id} inicial={curso.data} />
    : <CursoEditor key={id} inicial={curso.data} acceso={acceso} />;
}

export function App() {
  const { data: acceso, error } = useQuery({ queryKey: ["cursos", "acceso"], queryFn: cursosApi.acceso });
  if (error) return <Alert severity="error">{mensajeDeError(error)}</Alert>;
  if (!acceso) return <LinearProgress aria-label="Cargando permisos" />;
  return (
    <DsAppShell
      moduleName="Formando Capital Humano"
      user={{ name: acceso.nombre }}
      navigation={[{ label: "Legajos", icon: <FolderSharedOutlinedIcon />, children: [
        { label: "FCH", children: [
          { label: "Constructor de Cursos", to: "/", end: true, alsoActiveFor: ["/curso/"] },
          ...(acceso.aprobar ? [{ label: "Cursos para aprobar", to: "/para-aprobar/" }] : []),
        ] },
      ] }]}
      brandHref="/inicio/"
    >
      <Routes>
        <Route index element={<CursosLista key="armado" acceso={acceso} />} />
        <Route path="curso/:id/editar/" element={<CursoRoute key="editor" acceso={acceso} />} />
        <Route path="para-aprobar/" element={acceso.aprobar
          ? <CursosLista key="aprobacion" acceso={acceso} bandeja />
          : <Alert severity="error">No tenés permiso para aprobar cursos.</Alert>} />
        <Route path="para-aprobar/:id/" element={<CursoRoute key="revision" acceso={acceso} revision />} />
        <Route path="*" element={<Alert severity="error">No encontramos esta página.</Alert>} />
      </Routes>
    </DsAppShell>
  );
}
