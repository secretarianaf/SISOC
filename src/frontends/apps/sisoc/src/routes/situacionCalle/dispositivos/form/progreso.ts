/**
 * Progress rules (I-4) of the Dispositivo form: which fields belong to which of the nine sections, which
 * sections are required, and the sentence the "Progreso" card shows. Pure: the form reads its own values
 * and passes them in, so the rules can be tested without a DOM.
 */
export const SECCIONES = ["identificacion", "caracteristicas", "poblacion", "ingreso", "servicios", "registro", "infraestructura", "articulaciones", "final"] as const;
export type SeccionId = (typeof SECCIONES)[number];

/** Sections that must be complete before saving (the others are optional). */
export const OBLIGATORIAS: readonly SeccionId[] = ["identificacion", "caracteristicas"];

export const ARCHIVOS = ["documentacion_dispositivo", "documentacion_dispositivo_adicional_1", "documentacion_dispositivo_adicional_2", "documentacion_dispositivo_adicional_3", "documentacion_dispositivo_adicional_4"];

type Miembros = { simples: string[]; multiples: string[]; archivos: string[] };
export const SECCION_CAMPOS: Record<SeccionId, Miembros> = {
  identificacion: {
    simples: ["nombre_institucion", "tipo_gestion", "tipo_gestion_otra", "razon_social", "cuit_institucion", "calle", "altura", "provincia", "municipio", "localidad", "latitud", "longitud",
      "telefono_prefijo", "telefono_numero", "correo_electronico", "responsable_nombre_completo", "responsable_dni"],
    multiples: [], archivos: [],
  },
  caracteristicas: { simples: ["tipo_dispositivo", "tipo_dispositivo_otro", "modalidad_funcionamiento", "capacidad_total_plazas"], multiples: ["dias_atencion", "horarios_funcionamiento"], archivos: [] },
  poblacion: { simples: ["poblacion_destinataria_otro", "tiempo_permanencia_promedio", "tiempo_permanencia_otro"], multiples: ["poblacion_destinataria", "franja_etaria_destinataria"], archivos: [] },
  ingreso: { simples: ["modalidad_ingreso_otro", "documentacion_ingreso_otro", "requisitos_ingreso_otro"], multiples: ["modalidad_ingreso", "documentacion_ingreso", "requisitos_ingreso"], archivos: [] },
  servicios: {
    simples: ["servicios_brindados_otro", "ofrece_actividades_formativas", "tipos_actividades_formativas_otro", "actividades_certificacion_oficial"],
    multiples: ["servicios_brindados", "tipos_actividades_formativas"], archivos: [],
  },
  registro: { simples: ["registra_informacion_personas", "modo_registro", "modo_registro_otro", "tipo_informacion_registrada_otro"], multiples: ["tipo_informacion_registrada"], archivos: [] },
  infraestructura: {
    simples: ["infraestructura_disponible_otro", "infraestructura_accesibilidad_otro", "principales_limitaciones", "necesidades_prioritarias"],
    multiples: ["infraestructura_disponible", "infraestructura_accesibilidad"], archivos: [],
  },
  articulaciones: { simples: ["articulaciones_institucionales_otro"], multiples: ["articulaciones_institucionales"], archivos: [] },
  final: { simples: ["observaciones_adicionales"], multiples: [], archivos: ARCHIVOS },
};

/** What the form currently holds: text of a field, checked options of a group, a chosen or saved document. */
export type Lectura = { valor: (name: string) => string; marcados: (name: string) => number; archivo: (name: string) => boolean };
/** Required (`*`) fields and groups of each section, as the server payload marks them. */
export type Requeridos = Record<SeccionId, { simples: string[]; multiples: string[] }>;
export type EstadoSeccion = { errores: boolean; completa: boolean };
export type Estados = Record<SeccionId, EstadoSeccion>;

export function requeridosDe(simples: { name: string; required: boolean }[], multiples: { name: string; required: boolean }[]): Requeridos {
  const pedido = (lista: { name: string; required: boolean }[]) => new Set(lista.filter((c) => c.required).map((c) => c.name));
  const [s, m] = [pedido(simples), pedido(multiples)];
  return Object.fromEntries(SECCIONES.map((id) => [id, {
    simples: SECCION_CAMPOS[id].simples.filter((n) => s.has(n)), multiples: SECCION_CAMPOS[id].multiples.filter((n) => m.has(n)),
  }])) as Requeridos;
}

/** `errores` holds the names of the fields that fail validation (server answer of the last save). */
export function evaluarSecciones(requeridos: Requeridos, lectura: Lectura, errores: ReadonlySet<string>): Estados {
  return Object.fromEntries(SECCIONES.map((id) => {
    const { simples, multiples, archivos } = SECCION_CAMPOS[id];
    const conErrores = [...simples, ...multiples].some((n) => errores.has(n));
    const lleno = simples.some((n) => lectura.valor(n) !== "") || multiples.some((n) => lectura.marcados(n) > 0) || archivos.some(lectura.archivo);
    const requeridosListos = requeridos[id].simples.every((n) => lectura.valor(n) !== "") && requeridos[id].multiples.every((n) => lectura.marcados(n) > 0);
    const completa = !conErrores && (OBLIGATORIAS.includes(id) ? requeridosListos : lleno);
    return [id, { errores: conErrores, completa }];
  })) as Estados;
}

/** First section (tab order) with a field that fails validation. */
export const primeraConErrores = (errores: ReadonlySet<string>): SeccionId | null =>
  SECCIONES.find((id) => [...SECCION_CAMPOS[id].simples, ...SECCION_CAMPOS[id].multiples].some((n) => errores.has(n))) ?? null;

export const unir = (etiquetas: string[]) => (etiquetas.length < 2 ? etiquetas.join("") : `${etiquetas.slice(0, -1).join(", ")} y ${etiquetas[etiquetas.length - 1]}`);

/** The text of the "Progreso" card: only the groups that fail, one line each. */
export function resumenProgreso(estados: Estados, etiqueta: (id: SeccionId) => string = (id) => ETIQUETAS[id]): string {
  if (SECCIONES.every((id) => estados[id].completa)) return "Las 9 secciones están completas.";
  const de = (filtro: (id: SeccionId) => boolean) => unir(SECCIONES.filter(filtro).map(etiqueta));
  const grupos: [string, string][] = [
    ["Con errores", de((id) => estados[id].errores)],
    ["Obligatorias pendientes", de((id) => OBLIGATORIAS.includes(id) && !estados[id].completa && !estados[id].errores)],
    ["Opcionales sin completar", de((id) => !OBLIGATORIAS.includes(id) && !estados[id].completa && !estados[id].errores)],
  ];
  return grupos.filter(([, etiquetas]) => etiquetas).map(([titulo, etiquetas]) => `${titulo}: ${etiquetas}.`).join("\n");
}

/** Tab labels, in tab order. */
export const ETIQUETAS: Record<SeccionId, string> = {
  identificacion: "Identificación", caracteristicas: "Características", poblacion: "Población", ingreso: "Ingreso", servicios: "Servicios",
  registro: "Registro", infraestructura: "Infraestructura", articulaciones: "Articulación", final: "Documentos",
};
