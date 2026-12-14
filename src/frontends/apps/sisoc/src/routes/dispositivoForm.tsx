/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screen, helpers and validators live here with the route. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import AddIcon from "@mui/icons-material/Add";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { PageHeader, SnackbarProvider, useNotify } from "@sisoc/ui/ds";
import InsumosAccessError from "../InsumosAccessError";
import { prerequisiteFromForbidden, type WebPrerequisite } from "../webAccess";
import { client, internal, messagesValid, navigation, record, renderCdf, text, useCdfPage, type CdfMessage } from "./cdfFrame";
import {
  archivoValid, campoValid, DocSlot, Field, grupoValid, leerCondicion, limpiarOtro, Multi, SOLO_NUMEROS, type Archivo, type Campo, type Choice, type Condicion, type Grupo,
} from "./dispositivoFormCampos";
import { TEXTOS, TOOLTIP_RAZON_SOCIAL } from "./dispositivoFormTextos";
import { Breadcrumb, breadcrumbValid, type Breadcrumbs } from "./MainFrame";
import { resetAfterRejectedPost } from "./nativeParity";
import {
  ARCHIVOS, ETIQUETAS, evaluarSecciones, primeraConErrores, requeridosDe, resumenProgreso, SECCIONES, type Estados, type Lectura, type SeccionId,
} from "./situacionCalle/dispositivos/form/progreso";
import type { RouteDefinition } from "./types";

/**
 * DS03 (contract DS01-DS02, #2785) on the Nuevo DS (#3060): `dispositivos_form.html` (create and edit) on its native URLs.
 * The data is the projection of `DispositivoForm` (`web_api_dispositivo_form`): labels, widgets, choices, errors and the
 * saved documents come from the server; the nine tabs, the "Progreso" card, the "otro" fields, the document slots, the
 * geography lists and the Google Maps preview are drawn here. Saving goes to `/api/web/dispositivos/`, which runs the
 * native view; a saved device returns to its legajo (or to Planificar relevamiento when it was created from there).
 * A POST is sent once and never retried.
 */
export type DispositivoFormData = {
  is_edit: boolean; has_errors: boolean; fields: Campo[]; multiples: Record<string, Grupo>; files: Archivo[]; breadcrumb: Breadcrumbs;
  urls: { listar: string; municipios: string; localidades: string; address_preview: string; saved_location: string };
  messages: CdfMessage[];
};

const URLS = ["listar", "municipios", "localidades", "address_preview"] as const;

export function formValid(v: unknown): v is DispositivoFormData {
  if (!record(v) || !record(v.urls) || !record(v.multiples)) return false;
  const urls = v.urls as Record<string, unknown>;
  return typeof v.is_edit === "boolean" && typeof v.has_errors === "boolean" && Array.isArray(v.fields) && v.fields.every(campoValid) &&
    Object.values(v.multiples).every(grupoValid) && Array.isArray(v.files) && v.files.length === ARCHIVOS.length && v.files.every(archivoValid) &&
    breadcrumbValid(v.breadcrumb) && URLS.every((k) => internal(urls[k])) && (urls.saved_location === "" || internal(urls.saved_location)) && messagesValid(v.messages);
}

const EMPTY: Choice = { value: "", label: "---------" };
const MAPS = "https://www.google.com/maps?q=";
const MAPA_INICIAL = "Ubicá el dispositivo para ver el punto en la vista previa de Google Maps. Para corregirlo, cambiá la dirección o la latitud y la longitud.";
const PLANIFICAR = "/datacalle/relevamientos/crear/";
const AVISO_ORIGEN = "Estás dando de alta un dispositivo desde Planificar relevamiento. Lo que cargaste en la planificación no se guardó: al guardar, volvés a Planificar relevamiento para cargarla de nuevo y elegir el dispositivo.";
const UNCERTAIN = "No se pudo confirmar el resultado. Verificá el estado antes de reintentar.";
const ANCHO_ESTANDAR = "(min-width:1440px)";

type PostResult = { kind: "redirect"; to: string } | { kind: "invalid"; data: unknown } | { kind: "forbidden"; data: unknown } | { kind: "rejected"; detail: string | null } | { kind: "uncertain" };

/** POST once, multipart like the native form (the documents travel with it); an unconfirmed outcome is reported, never resubmitted. */
async function postOnce(endpoint: string, body: FormData): Promise<PostResult> {
  try {
    const { data, status } = await client.post(endpoint, body, { validateStatus: () => true });
    if (status === 400) return { kind: "invalid", data };
    if (status === 403 && record(data) && "state" in data) return { kind: "forbidden", data };
    if (status === 403 || status === 404) return { kind: "rejected", detail: record(data) && text(data.detail) ? data.detail : null };
    if (status >= 200 && status < 300 && record(data) && data.ok === true && internal(data.redirect)) return { kind: "redirect", to: data.redirect as string };
    return { kind: "uncertain" };
  } catch {
    return { kind: "uncertain" };
  }
}

export const geography = {
  load: async (url: string): Promise<{ id: number | string; nombre: string }[]> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("geografia");
    return response.json();
  },
};

/** Messages of the server answer by field name (simple fields and check-box groups). */
function erroresDe(data: DispositivoFormData): Record<string, string[]> {
  const por: Record<string, string[]> = {};
  for (const f of data.fields) if (f.errors.length > 0) por[f.name] = f.errors.map((e) => e.message);
  for (const g of Object.values(data.multiples)) if (g.errors.length > 0) por[g.name] = g.errors;
  return por;
}

/** What the payload says the form holds before the person touches it. */
function lecturaInicial(data: DispositivoFormData): Lectura {
  const valores = new Map(data.fields.map((f) => [f.name, f.value.trim()]));
  return {
    valor: (n) => valores.get(n) ?? "",
    marcados: (n) => data.multiples[n]?.options.filter((o) => o.checked).length ?? 0,
    archivo: (n) => data.files.some((a) => a.name === n && a.saved !== null),
  };
}

const Fila = ({ children }: { children: ReactNode }) => (
  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(12, 1fr)" }, gap: 2, alignItems: "start" }}>{children}</Box>
);
const Col = ({ span = 4, children, ...rest }: { span?: number; children: ReactNode; id?: string; hidden?: boolean }) => (
  <Box sx={{ gridColumn: { xs: "1 / -1", md: `span ${span}` } }} {...rest}>{children}</Box>
);
const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <Stack spacing={2}><Typography variant="overline" component="h3" color="text.secondary">{titulo}</Typography>{children}</Stack>
);

function FormBody({ data, rechazos, pending, origen, cancelarA, onSubmit }: {
  data: DispositivoFormData; rechazos: number; pending: boolean; origen: boolean; cancelarA: string; onSubmit: (body: FormData) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const byName = new Map(data.fields.map((f) => [f.name, f]));
  const f = (name: string) => byName.get(name) as Campo;
  const g = (name: string) => data.multiples[name];
  const requeridos = requeridosDe(data.fields, Object.values(data.multiples));
  const [tab, setTab] = useState<SeccionId>("identificacion");
  const [estados, setEstados] = useState<Estados>(() => evaluarSecciones(requeridos, lecturaInicial(data), new Set(Object.keys(erroresDe(data)))));
  const [condicion, setCondicion] = useState<Condicion>(() => ({
    selects: Object.fromEntries(["tipo_gestion", "tipo_dispositivo", "tiempo_permanencia_promedio", "modo_registro", "ofrece_actividades_formativas", "registra_informacion_personas"].map((n) => [n, f(n).value])),
    otro: Object.fromEntries(Object.entries(data.multiples).map(([n, grupo]) => [n, grupo.options.some((o) => o.value === "otro" && o.checked)])),
  }));
  const [visibles, setVisibles] = useState(() => data.files.map((a, i) => i === 0 || a.saved !== null));
  const [archivos, setArchivos] = useState<(File | null)[]>(() => data.files.map(() => null));
  const [quitados, setQuitados] = useState<boolean[]>(() => data.files.map(() => false));
  const [provincia, setProvincia] = useState(f("provincia").value);
  const [municipio, setMunicipio] = useState(f("municipio").value);
  const [localidad, setLocalidad] = useState(f("localidad").value);
  const [municipios, setMunicipios] = useState<Choice[]>(f("municipio").choices ?? [EMPTY]);
  const [localidades, setLocalidades] = useState<Choice[]>(f("localidad").choices ?? [EMPTY]);
  const [estadoMapa, setEstadoMapa] = useState(MAPA_INICIAL);
  const [marco, setMarco] = useState<string | null>(null);
  const generacion = useRef(0);
  const { municipios: urlMunicipios, localidades: urlLocalidades } = data.urls;
  const ancho = useMediaQuery(ANCHO_ESTANDAR);

  // A server answer replaces the errors; editing a field retires its own error until the next answer.
  const [respuesta, setRespuesta] = useState(data);
  const [editados, setEditados] = useState<ReadonlySet<string>>(new Set());
  if (respuesta !== data) { setRespuesta(data); setEditados(new Set()); }
  const erroresServidor = erroresDe(data);
  const errores = new Set(Object.keys(erroresServidor).filter((n) => !editados.has(n)));
  const mensajesDe = (name: string) => (errores.has(name) ? erroresServidor[name] : []);

  /** Reads what the form holds now: the progress is recomputed from it only when asked (I-4). */
  const lectura = (): Lectura => {
    const el = form.current;
    return {
      valor: (n) => ((el?.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "").trim(),
      marcados: (n) => el?.querySelectorAll(`input[name="${n}"]:checked`).length ?? 0,
      archivo: (n) => { const i = ARCHIVOS.indexOf(n); return archivos[i] !== null || (data.files[i]?.saved != null && !quitados[i]); },
    };
  };
  const recalcular = (erroresActuales: ReadonlySet<string> = errores) => setEstados(evaluarSecciones(requeridos, lectura(), erroresActuales));

  // After a rejected save: open the first tab with errors and refresh the progress with the new answer.
  useEffect(() => {
    if (rechazos === 0) return;
    void Promise.resolve().then(() => {
      const nuevos = new Set(Object.keys(erroresDe(data)));
      const primera = primeraConErrores(nuevos);
      if (primera) setTab(primera);
      recalcular(nuevos);
    });
    // Once per answer: `rechazos` is the counter of rejected saves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rechazos]);

  const value = (name: string) => ((document.getElementById(`id_${name}`) as HTMLInputElement | null)?.value ?? "").trim();
  const nombreElegido = (name: string) => {
    const select = document.getElementById(`id_${name}`) as HTMLSelectElement | null;
    return select && select.value ? (select.selectedOptions[0]?.textContent ?? "").trim() : "";
  };
  function previsualizar() {
    const lat = value("latitud");
    const lon = value("longitud");
    let consulta: string;
    if (lat || lon) {
      if (!lat || !lon || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon)) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lon)) > 180) {
        setEstadoMapa("Completá ambas coordenadas válidas: latitud entre -90 y 90 y longitud entre -180 y 180.");
        return;
      }
      consulta = `${lat},${lon}`;
    } else {
      const provinciaId = (document.getElementById("id_provincia") as HTMLSelectElement | null)?.value;
      const municipioId = (document.getElementById("id_municipio") as HTMLSelectElement | null)?.value;
      if (!value("calle") || !value("altura") || !provinciaId || !municipioId) {
        setEstadoMapa("Completá provincia, municipio, calle y altura para previsualizar el domicilio.");
        return;
      }
      consulta = [`${value("calle")} ${value("altura")}`, nombreElegido("localidad"), nombreElegido("municipio"), nombreElegido("provincia"), "Argentina"].filter(Boolean).join(", ");
    }
    setMarco(`${MAPS}${encodeURIComponent(consulta)}&output=embed`);
    setEstadoMapa("Ubicación previsualizada. Guardá el dispositivo para confirmar los datos.");
  }
  // The edit form opens with its location already drawn (the values the page loaded with, once).
  useEffect(() => {
    const lat = value("latitud"), lon = value("longitud");
    if ((lat && lon) || (value("calle") && value("municipio") && value("provincia"))) void Promise.resolve().then(previsualizar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onProvincia(nuevo: string) {
    const mia = ++generacion.current;
    setProvincia(nuevo);
    setMunicipio("");
    setLocalidad("");
    setMunicipios([EMPTY]);
    setLocalidades([EMPTY]);
    if (!nuevo) return;
    try {
      const filas = await geography.load(`${urlMunicipios}?provincia_id=${encodeURIComponent(nuevo)}`);
      if (generacion.current === mia) setMunicipios([EMPTY, ...filas.map((m) => ({ value: String(m.id), label: m.nombre }))]);
    } catch {
      if (generacion.current === mia) setMunicipios([EMPTY]);
    }
  }
  async function onMunicipio(nuevo: string) {
    const mia = ++generacion.current;
    setMunicipio(nuevo);
    setLocalidad("");
    setLocalidades([EMPTY]);
    if (!nuevo) return;
    try {
      const filas = await geography.load(`${urlLocalidades}?municipio_id=${encodeURIComponent(nuevo)}`);
      if (generacion.current === mia) setLocalidades([EMPTY, ...filas.map((l) => ({ value: String(l.id), label: l.nombre }))]);
    } catch {
      if (generacion.current === mia) setEstadoMapa("No se pudieron cargar las localidades. Volvé a seleccionar el municipio para reintentar.");
    }
  }

  const otroMulti = (lista: string) => condicion.otro[lista];
  const campo = (name: string, tooltip?: string) => <Field f={f(name)} errors={mensajesDe(name)} tooltip={tooltip} />;
  const multi = (name: string) => <Multi g={g(name)} errors={mensajesDe(name)} />;
  const cambiarTab = (id: SeccionId) => { setTab(id); recalcular(); };
  const nErrores = errores.size;
  const adicionales = data.files.slice(1);
  const hayOculto = visibles.slice(1).some((v) => !v);

  const panel = (id: SeccionId, children: ReactNode) => (
    <Box key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={tab !== id}>
      <Card variant="outlined">
        <Stack spacing={3} sx={{ p: 3 }}>
          <Box>
            <Typography variant="h6" component="h2">{SECCIONES.indexOf(id) + 1}. {ETIQUETAS[id]}</Typography>
            <Typography variant="body2" color="text.secondary">{TEXTOS[id].subtitle}</Typography>
          </Box>
          {children}
        </Stack>
      </Card>
    </Box>
  );

  return (
    <form ref={form} method="post" id="dispositivoForm" encType="multipart/form-data" noValidate
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        recalcular();
        const body = new FormData(e.currentTarget);
        archivos.forEach((archivo, i) => { if (archivo) body.set(ARCHIVOS[i], archivo); });
        onSubmit(body);
      }}
      onChange={(e) => {
        const target = e.target as HTMLInputElement;
        if (target.type === "file") return;
        const siguiente = form.current ? leerCondicion(form.current) : condicion;
        limpiarOtro(target, siguiente);
        setCondicion(siguiente);
        if (target.name && erroresServidor[target.name]) setEditados((prev) => new Set(prev).add(target.name));
      }}
      onInput={(e) => {
        const target = e.target as HTMLInputElement;
        if (SOLO_NUMEROS.includes(target.id)) {
          const limpio = target.value.replace(/\D/g, "");
          if (limpio !== target.value) target.value = limpio;
        }
      }}>
      <Stack spacing={3}>
        {origen && <Alert severity="info">{AVISO_ORIGEN}</Alert>}
        {nErrores > 0 && <Alert severity="error">{nErrores === 1 ? "Revisá 1 campo" : `Revisá ${nErrores} campos`}</Alert>}

        <Card variant="outlined">
          <Stack spacing={1} sx={{ p: 3 }}>
            <Typography variant="h6" component="h2" id="progreso-titulo">Progreso</Typography>
            <Box role="status" aria-labelledby="progreso-titulo">
              {resumenProgreso(estados).split("\n").map((linea) => <Typography key={linea} variant="body2">{linea}</Typography>)}
            </Box>
          </Stack>
        </Card>

        <Tabs value={tab} onChange={(_, id: SeccionId) => cambiarTab(id)} aria-label="Secciones del formulario"
          variant={ancho ? "standard" : "scrollable"} scrollButtons allowScrollButtonsMobile>
          {SECCIONES.map((id) => <Tab key={id} value={id} label={ETIQUETAS[id]} id={`tab-${id}`} aria-controls={`panel-${id}`} />)}
        </Tabs>

        {panel("identificacion", <>
          <Grupo titulo="Institución">
            <Fila>
              <Col>{campo("nombre_institucion")}</Col>
              <Col>{campo("tipo_gestion")}</Col>
              <Col id="wrapper-tipo_gestion_otra" hidden={condicion.selects.tipo_gestion !== "otra"}>{campo("tipo_gestion_otra")}</Col>
            </Fila>
            <Fila>
              <Col>{campo("razon_social", TOOLTIP_RAZON_SOCIAL)}</Col>
              <Col>{campo("cuit_institucion")}</Col>
            </Fila>
          </Grupo>
          <Grupo titulo="Ubicación">
            <Fila>
              <Col span={8}>{campo("calle")}</Col>
              <Col>{campo("altura")}</Col>
            </Fila>
            <Fila>
              <Col><Field f={f("provincia")} errors={mensajesDe("provincia")} value={provincia} onChange={(v) => void onProvincia(v)} /></Col>
              <Col><Field f={f("municipio")} errors={mensajesDe("municipio")} value={municipio} options={municipios} onChange={(v) => void onMunicipio(v)} /></Col>
              <Col><Field f={f("localidad")} errors={mensajesDe("localidad")} value={localidad} options={localidades} onChange={setLocalidad} /></Col>
            </Fila>
            <Fila>
              <Col span={6}>{campo("latitud")}</Col>
              <Col span={6}>{campo("longitud")}</Col>
            </Fila>
            <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
              <Button type="button" id="dispositivo-mapa-buscar" variant="outlined" startIcon={<LocationOnIcon />} onClick={previsualizar}>Ubicar en el mapa</Button>
              <Typography id="dispositivo-mapa-estado" variant="body2" color="text.secondary" role="status">{estadoMapa}</Typography>
              {marco && <Box component="iframe" id="dispositivo-mapa" title="Ubicación del dispositivo" loading="lazy" allowFullScreen src={marco}
                sx={{ width: "100%", height: 320, border: 1, borderColor: "divider", borderRadius: 1 }} />}
            </Stack>
          </Grupo>
          <Grupo titulo="Contacto y responsable">
            <Fila>
              <Col span={2}>{campo("telefono_prefijo")}</Col>
              <Col>{campo("telefono_numero")}</Col>
              <Col span={6}>{campo("correo_electronico")}</Col>
            </Fila>
            <Fila>
              <Col span={8}>{campo("responsable_nombre_completo")}</Col>
              <Col>{campo("responsable_dni")}</Col>
            </Fila>
          </Grupo>
        </>)}

        {panel("caracteristicas", <>
          <Fila>
            <Col>{campo("tipo_dispositivo")}</Col>
            <Col id="wrapper-tipo_dispositivo_otro" hidden={condicion.selects.tipo_dispositivo !== "otro"}>{campo("tipo_dispositivo_otro")}</Col>
          </Fila>
          <Fila>
            <Col>{campo("modalidad_funcionamiento")}</Col>
            <Col>{campo("capacidad_total_plazas")}</Col>
          </Fila>
          <Fila>
            <Col>{multi("dias_atencion")}</Col>
            <Col>{multi("horarios_funcionamiento")}</Col>
          </Fila>
        </>)}

        {panel("poblacion", (
          <Fila>
            <Col>
              <Stack spacing={2}>
                {multi("poblacion_destinataria")}
                <Box id="wrapper-poblacion_destinataria_otro" hidden={!otroMulti("poblacion_destinataria")}>{campo("poblacion_destinataria_otro")}</Box>
              </Stack>
            </Col>
            <Col>
              <Stack spacing={2}>
                {multi("franja_etaria_destinataria")}
                {campo("tiempo_permanencia_promedio")}
                <Box id="wrapper-tiempo_permanencia_otro" hidden={condicion.selects.tiempo_permanencia_promedio !== "otro"}>{campo("tiempo_permanencia_otro")}</Box>
              </Stack>
            </Col>
          </Fila>
        ))}

        {panel("ingreso", (
          <Fila>
            {(["modalidad_ingreso", "documentacion_ingreso", "requisitos_ingreso"] as const).map((lista) => (
              <Col key={lista}>
                <Stack spacing={2}>
                  {multi(lista)}
                  <Box id={`wrapper-${lista}_otro`} hidden={!otroMulti(lista)}>{campo(`${lista}_otro`)}</Box>
                </Stack>
              </Col>
            ))}
          </Fila>
        ))}

        {panel("servicios", (
          <Fila>
            <Col>
              <Stack spacing={2}>
                {multi("servicios_brindados")}
                <Box id="wrapper-servicios_brindados_otro" hidden={!otroMulti("servicios_brindados")}>{campo("servicios_brindados_otro")}</Box>
              </Stack>
            </Col>
            <Col>
              <Stack spacing={2}>
                {campo("ofrece_actividades_formativas")}
                <Stack id="actividades-detalle" spacing={2} hidden={condicion.selects.ofrece_actividades_formativas !== "si"}>
                  {multi("tipos_actividades_formativas")}
                  <Box id="wrapper-tipos_actividades_formativas_otro" hidden={!otroMulti("tipos_actividades_formativas")}>{campo("tipos_actividades_formativas_otro")}</Box>
                  {campo("actividades_certificacion_oficial")}
                </Stack>
              </Stack>
            </Col>
          </Fila>
        ))}

        {panel("registro", <>
          <Fila><Col>{campo("registra_informacion_personas")}</Col></Fila>
          <Fila>
            <Col id="registro-detalle" span={12} hidden={condicion.selects.registra_informacion_personas !== "si"}>
              <Fila>
                <Col span={6}>
                  <Stack spacing={2}>
                    {campo("modo_registro")}
                    <Box id="wrapper-modo_registro_otro" hidden={condicion.selects.modo_registro !== "otro"}>{campo("modo_registro_otro")}</Box>
                  </Stack>
                </Col>
                <Col span={6}>
                  <Stack spacing={2}>
                    {multi("tipo_informacion_registrada")}
                    <Box id="wrapper-tipo_informacion_registrada_otro" hidden={!otroMulti("tipo_informacion_registrada")}>{campo("tipo_informacion_registrada_otro")}</Box>
                  </Stack>
                </Col>
              </Fila>
            </Col>
          </Fila>
        </>)}

        {panel("infraestructura", <>
          <Fila>
            {(["infraestructura_disponible", "infraestructura_accesibilidad"] as const).map((lista) => (
              <Col key={lista} span={6}>
                <Stack spacing={2}>
                  {multi(lista)}
                  <Box id={`wrapper-${lista}_otro`} hidden={!otroMulti(lista)}>{campo(`${lista}_otro`)}</Box>
                </Stack>
              </Col>
            ))}
          </Fila>
          <Fila><Col span={12}>{campo("principales_limitaciones")}</Col></Fila>
          <Fila><Col span={12}>{campo("necesidades_prioritarias")}</Col></Fila>
        </>)}

        {panel("articulaciones", (
          <Fila>
            <Col span={6}>
              <Stack spacing={2}>
                {multi("articulaciones_institucionales")}
                <Box id="wrapper-articulaciones_institucionales_otro" hidden={!otroMulti("articulaciones_institucionales")}>{campo("articulaciones_institucionales_otro")}</Box>
              </Stack>
            </Col>
          </Fila>
        ))}

        {panel("final", <>
          <Fila><Col span={12}>{campo("observaciones_adicionales")}</Col></Fila>
          <Stack spacing={2}>
            <Typography variant="overline" component="h3" color="text.secondary">Archivos adjuntos</Typography>
            <DocSlot file={data.files[0]} title="Documentación del dispositivo" hidden={false} value={archivos[0]} cleared={quitados[0]}
              onChange={(a) => { setArchivos((p) => p.map((x, j) => (j === 0 ? a : x))); }} onClear={(c) => setQuitados((p) => p.map((x, j) => (j === 0 ? c : x)))} />
            {adicionales.map((archivo, k) => {
              const i = k + 1;
              return (
                <DocSlot key={archivo.name} file={archivo} title={`Documentación adicional ${i}`} hidden={!visibles[i]} value={archivos[i]} cleared={quitados[i]}
                  onChange={(a) => setArchivos((p) => p.map((x, j) => (j === i ? a : x)))} onClear={(c) => setQuitados((p) => p.map((x, j) => (j === i ? c : x)))} />
              );
            })}
            {hayOculto && (
              <Box>
                <Button type="button" id="btn-add-doc" variant="outlined" startIcon={<AddIcon />}
                  onClick={() => setVisibles((prev) => { const siguiente = prev.findIndex((v, i) => i > 0 && !v); return siguiente < 0 ? prev : prev.map((v, i) => v || i === siguiente); })}>
                  Añadir archivo
                </Button>
              </Box>
            )}
          </Stack>
        </>)}

        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
          <Button href={cancelarA}>Cancelar</Button>
          <Button type="submit" variant="contained" loading={pending}>Guardar dispositivo</Button>
        </Stack>
      </Stack>
    </form>
  );
}

const nivel = (level: CdfMessage["level"]) => (level === "success" || level === "error" ? level : "info");

function FormScreen({ data: initial, endpoint }: { data: DispositivoFormData; endpoint: string }) {
  const notify = useNotify();
  const [data, setData] = useState(initial);
  const [rechazos, setRechazos] = useState(0);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [forbidden, setForbidden] = useState<{ prerequisite: WebPrerequisite | null } | null>(null);
  const sending = useRef(false);
  // The create screen opened from Planificar relevamiento ("Salir y dar de alta"): the save goes back there.
  const origen = !data.is_edit && new URLSearchParams(window.location.search).get("origen") === "datacalle";
  const destino = origen ? `${endpoint}?origen=datacalle` : endpoint;
  const legajo = data.breadcrumb[1]?.url;
  const cancelarA = origen ? PLANIFICAR : data.is_edit && legajo ? legajo : data.urls.listar;

  if (forbidden) return <InsumosAccessError prerequisite={forbidden.prerequisite} />;

  async function submit(body: FormData) {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    const result = await postOnce(destino, body);
    if (result.kind === "redirect") { navigation.assign(result.to); return; }
    if (result.kind === "invalid" && formValid(result.data)) {
      setData(result.data);
      result.data.messages.forEach((m) => notify(m.message, { severity: nivel(m.level) }));
      setRechazos((n) => n + 1);
      setUncertain(false);
      resetAfterRejectedPost();
    } else if (result.kind === "forbidden") setForbidden({ prerequisite: prerequisiteFromForbidden(result.data) });
    else if (result.kind === "rejected") notify(result.detail ?? "No se pudo completar la acción.", { severity: "error" });
    else setUncertain(true);
    sending.current = false;
    setPending(false);
  }

  return (
    <>
      <PageHeader title={data.is_edit ? "Editar dispositivo" : "Agregar dispositivo"} subtitle="Situación de calle · los campos con * son obligatorios" />
      {uncertain && <Alert severity="warning" role="alert" sx={{ mb: 2 }}>{UNCERTAIN}</Alert>}
      <FormBody data={data} rechazos={rechazos} pending={pending} origen={origen} cancelarA={cancelarA} onSubmit={(body) => void submit(body)} />
    </>
  );
}

export function DispositivoFormContent(props: { data: DispositivoFormData; endpoint: string }) {
  return <SnackbarProvider><FormScreen {...props} /></SnackbarProvider>;
}

function DispositivoFormPage({ id }: { id?: string }) {
  const endpoint = id ? `web/dispositivos/${id}/editar/` : "web/dispositivos/crear/";
  const state = useCdfPage(endpoint, formValid);
  return renderCdf(state, (data) => ({
    title: id ? "Editar dispositivo" : "Nuevo dispositivo",
    breadcrumb: <Breadcrumb items={data.breadcrumb} />,
    backHref: data.urls.listar,
    content: <DispositivoFormContent data={data} endpoint={endpoint} />,
  }));
}

const OWN = /^\/dispositivos\/(?:crear|([1-9]\d*)\/editar)$/;

// Native URLs of the Dispositivos create and edit; no trailing slash, like the Django routes.
export const dispositivoFormRoute: RouteDefinition<{ id?: string }> = {
  name: "dispositivo-form",
  match: (pathname) => {
    const own = OWN.exec(pathname);
    return own ? { id: own[1] } : null;
  },
  render: ({ id }) => <DispositivoFormPage id={id} />,
};
