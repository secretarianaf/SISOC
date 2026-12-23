import { crearCliente } from "./client";
import type { components } from "./cursos.generated";

type Schemas = components["schemas"];
export type AccesoCursos = Schemas["AccesoCursos"];
export type ArchivoCurso = Schemas["ArchivoCurso"];
export type BorradorCurso = Schemas["BorradorCurso"];
export type DetalleCurso = Schemas["DetalleCurso"];
export type FilaCurso = Schemas["FilaCurso"];
export type EstadoCurso = FilaCurso["estado"];
export type AccionCurso = Omit<Schemas["AccionCurso"], "revision">;
export type ClaseAdjunto = "portada" | "mapa" | "modulo";

const http = crearCliente("/api/cursos/constructor/");

export const cursosApi = {
  acceso: async () => (await http.get<AccesoCursos>("acceso/")).data,
  lista: async (params: {
    bandeja: boolean;
    q: string;
    estado?: EstadoCurso;
    publicados?: boolean;
    ocultos?: boolean;
    en_revision?: boolean;
    tipo_curso?: FilaCurso["tipo_curso"];
    orden: "reciente" | "titulo";
    page: number;
    page_size?: number;
  }) => (await http.get<Schemas["PaginaCursos"]>("", { params })).data,
  detalle: async (id: number) => (await http.get<DetalleCurso>(`${id}/`)).data,
  historial: async (id: number, page: number) =>
    (await http.get<Schemas["PaginaHistorialCurso"]>(`${id}/historial/`, { params: { page } })).data,
  crear: async () => (await http.post<DetalleCurso>("")).data,
  guardar: async (id: number, revision: number, borrador: BorradorCurso) =>
    (await http.put<DetalleCurso>(`${id}/`, { revision, borrador })).data,
  actuar: async (id: number, revision: number, accion: AccionCurso) =>
    (await http.post<DetalleCurso>(`${id}/acciones/`, { revision, ...accion })).data,
  subir: async (id: number, clase: ClaseAdjunto, archivo: File) => {
    const datos = new FormData();
    datos.set("clase", clase);
    datos.set("archivo", archivo);
    return (await http.post<ArchivoCurso>(`${id}/adjuntos/`, datos)).data;
  },
};
