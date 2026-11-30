import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Alert from "@mui/material/Alert";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import { getTheme } from "@sisoc/ui";
import AppBar from "@mui/material/AppBar";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Container from "@mui/material/Container";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import { api, ErrorEncuesta } from "./api";
import type { Centro, CodigoError, Inicio, Item, Opcion } from "./api";
import { Captcha } from "./Captcha";
import type { CaptchaHandle } from "./Captcha";
import { Pregunta } from "./Pregunta";
import { TEXTOS } from "./textos";

const COMENTARIOS_MAX = 1000;
const SELECTORES = ["provincia", "departamento", "centro", "sala"] as const;

type Pantalla =
  | { tipo: "cargando" }
  | { tipo: "presentacion" }
  | { tipo: "formulario" }
  | { tipo: "enviada"; comprobante: string }
  | { tipo: "final"; texto: string; recargar?: boolean };

type Aviso = { severidad: "error" | "warning"; texto: string } | null;

const AVISOS: Partial<Record<CodigoError, string>> = {
  faltan_respuestas: TEXTOS.faltan,
  captcha: TEXTOS.captcha,
  limite: TEXTOS.limite,
  centro_no_disponible: TEXTOS.centroNoDisponible,
  centro_no_coincide: TEXTOS.centroNoCoincide,
  sin_conexion: TEXTOS.sinConexion,
};

function Encabezado() {
  return (
    <AppBar position="static" elevation={2}>
      <Toolbar sx={{ gap: 1.5 }}>
        <ChildFriendlyIcon aria-hidden="true" />
        <Typography component="p" variant="h6">
          {TEXTOS.titulo}
        </Typography>
      </Toolbar>
    </AppBar>
  );
}

function Mensaje({ texto, recargar }: { texto: string; recargar?: boolean }) {
  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Typography variant="body1">{texto}</Typography>
          {recargar && (
            <Button variant="contained" size="large" onClick={() => window.location.reload()}>
              {TEXTOS.volverACargar}
            </Button>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function App() {
  const [pantalla, setPantalla] = useState<Pantalla>({ tipo: "cargando" });
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [provincia, setProvincia] = useState<number | "">("");
  const [departamento, setDepartamento] = useState<number | "">("");
  const [centro, setCentro] = useState<Centro | null>(null);
  const [sala, setSala] = useState<number | "">("");
  const [departamentos, setDepartamentos] = useState<Item[]>([]);
  const [centros, setCentros] = useState<Centro[]>([]);
  const [salas, setSalas] = useState<Opcion[]>([]);
  const [respuestas, setRespuestas] = useState<Record<string, number>>({});
  const [comentarios, setComentarios] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [faltantes, setFaltantes] = useState<Set<string>>(new Set());
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);
  const captchaRef = useRef<CaptchaHandle>(null);
  const avisoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canal = new URLSearchParams(window.location.search).get("canal") ?? "";
    api
      .iniciar(canal)
      .then((datos) => {
        setInicio(datos);
        setPantalla({ tipo: "presentacion" });
      })
      .catch(() => setPantalla({ tipo: "final", texto: TEXTOS.noDisponible, recargar: true }));
  }, []);

  useEffect(() => {
    if (aviso) avisoRef.current?.focus();
  }, [aviso]);

  const quitarFaltante = (campo: string) =>
    setFaltantes((previos) => {
      if (!previos.has(campo)) return previos;
      const nuevos = new Set(previos);
      nuevos.delete(campo);
      return nuevos;
    });

  const elegirProvincia = (valor: number) => {
    setProvincia(valor);
    setDepartamento("");
    setCentro(null);
    setSala("");
    setCentros([]);
    setSalas([]);
    setDepartamentos([]);
    quitarFaltante("provincia");
    api.departamentos(valor).then(setDepartamentos).catch(() => setDepartamentos([]));
  };

  const elegirDepartamento = (valor: number) => {
    setDepartamento(valor);
    setCentro(null);
    setSala("");
    setSalas([]);
    setCentros([]);
    quitarFaltante("departamento");
    api.centros(valor).then(setCentros).catch(() => setCentros([]));
  };

  const elegirCentro = (valor: Centro | null) => {
    setCentro(valor);
    setSala("");
    setSalas([]);
    if (!valor) return;
    quitarFaltante("centro");
    api
      .salas(valor.id)
      .then((r) => setSalas(r.salas))
      .catch(() => setSalas([]));
  };

  const preguntas = useMemo(() => inicio?.preguntas ?? [], [inicio]);
  const secciones = useMemo(() => {
    const orden: string[] = [];
    preguntas.forEach((p) => {
      if (!orden.includes(p.seccion)) orden.push(p.seccion);
    });
    return orden.map((seccion) => ({ seccion, preguntas: preguntas.filter((p) => p.seccion === seccion) }));
  }, [preguntas]);

  const completos =
    [provincia, departamento, centro, sala].filter((v) => v !== "" && v !== null).length +
    preguntas.filter((p) => respuestas[p.campo] !== undefined).length;
  const total = SELECTORES.length + preguntas.length;

  const faltantesLocales = () => {
    const campos = new Set<string>();
    if (provincia === "") campos.add("provincia");
    if (departamento === "") campos.add("departamento");
    if (!centro) campos.add("centro");
    if (sala === "") campos.add("sala");
    preguntas.forEach((p) => {
      if (respuestas[p.campo] === undefined) campos.add(p.campo);
    });
    return campos;
  };

  const tratarError = (codigo: CodigoError, campos: string[]) => {
    if (codigo === "token_vencido") {
      setPantalla({ tipo: "final", texto: TEXTOS.vencida, recargar: true });
      return;
    }
    if (codigo === "token_usado") {
      setPantalla({ tipo: "final", texto: TEXTOS.yaEnviada });
      return;
    }
    if (codigo === "no_disponible") {
      setPantalla({ tipo: "final", texto: TEXTOS.noDisponible, recargar: true });
      return;
    }
    if (codigo === "faltan_respuestas") setFaltantes(new Set(campos));
    if (codigo === "centro_no_disponible" && departamento !== "") {
      elegirCentro(null);
      api.centros(departamento).then(setCentros).catch(() => setCentros([]));
    }
    if (codigo === "centro_no_coincide") {
      setProvincia("");
      setDepartamento("");
      setDepartamentos([]);
      elegirCentro(null);
      setCentros([]);
    }
    setAviso({ severidad: codigo === "sin_conexion" ? "warning" : "error", texto: AVISOS[codigo] ?? TEXTOS.noDisponible });
  };

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (enviando || !inicio) return;
    const locales = faltantesLocales();
    if (locales.size) {
      setFaltantes(locales);
      setAviso({ severidad: "error", texto: TEXTOS.faltan });
      return;
    }
    if (!captcha) {
      setAviso({ severidad: "error", texto: TEXTOS.captcha });
      return;
    }
    setEnviando(true);
    setAviso(null);
    try {
      const { comprobante } = await api.enviar({
        token: inicio.token,
        captcha,
        provincia: Number(provincia),
        departamento: Number(departamento),
        centro: centro!.id,
        sala: Number(sala),
        respuestas,
        comentarios,
      });
      setPantalla({ tipo: "enviada", comprobante });
    } catch (error) {
      const fallo = error instanceof ErrorEncuesta ? error : new ErrorEncuesta("no_disponible");
      // El captcha se valida una sola vez: después de un intento hay que pedir otro.
      captchaRef.current?.reiniciar();
      tratarError(fallo.codigo, fallo.campos);
    } finally {
      setEnviando(false);
    }
  };

  const error = (campo: string) => faltantes.has(campo);

  let contenido;
  if (pantalla.tipo === "cargando") {
    contenido = (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress aria-label="Cargando la encuesta" />
      </Box>
    );
  } else if (pantalla.tipo === "final") {
    contenido = <Mensaje texto={pantalla.texto} recargar={pantalla.recargar} />;
  } else if (pantalla.tipo === "enviada") {
    contenido = <Mensaje texto={TEXTOS.agradecimiento(pantalla.comprobante)} />;
  } else if (pantalla.tipo === "presentacion") {
    contenido = (
      <Card>
        <CardContent>
          <Stack spacing={3}>
            <Typography component="h1" variant="h5">
              {TEXTOS.titulo}
            </Typography>
            <Typography variant="body1">{TEXTOS.presentacion}</Typography>
            <Box>
              <Typography component="h2" variant="subtitle1Medium">
                {TEXTOS.privacidadTitulo}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {TEXTOS.privacidad}
              </Typography>
            </Box>
            <Button variant="contained" size="large" onClick={() => setPantalla({ tipo: "formulario" })}>
              {TEXTOS.comenzar}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    );
  } else {
    contenido = (
      <Box component="form" noValidate onSubmit={enviar}>
        <Stack spacing={3}>
          <Box>
            <Typography component="h1" variant="h5" gutterBottom>
              {TEXTOS.titulo}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={total ? (completos / total) * 100 : 0}
              aria-label={`Avance: ${completos} de ${total} respuestas`}
            />
          </Box>

          <Card>
            <CardContent>
              <Stack spacing={2.5}>
                <Typography component="h2" variant="h6">
                  Centro y sala
                </Typography>
                <TextField
                  select
                  required
                  label="Jurisdicción"
                  value={provincia}
                  onChange={(e) => elegirProvincia(Number(e.target.value))}
                  error={error("provincia")}
                  helperText={error("provincia") ? TEXTOS.elijaUnaOpcion : TEXTOS.ayudaProvincia}
                >
                  {(inicio?.provincias ?? []).map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.nombre}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  required
                  label="Departamento"
                  value={departamento}
                  disabled={provincia === ""}
                  onChange={(e) => elegirDepartamento(Number(e.target.value))}
                  error={error("departamento")}
                  helperText={error("departamento") ? TEXTOS.elijaUnaOpcion : TEXTOS.ayudaDepartamento}
                >
                  {departamentos.map((d) => (
                    <MenuItem key={d.id} value={d.id}>
                      {d.nombre}
                    </MenuItem>
                  ))}
                </TextField>
                <Autocomplete
                  options={centros}
                  value={centro}
                  disabled={departamento === ""}
                  onChange={(_, valor) => elegirCentro(valor)}
                  getOptionLabel={(c) => c.nombre}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  noOptionsText="No hay centros con ese nombre"
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      required
                      label="Institución"
                      error={error("centro")}
                      helperText={error("centro") ? TEXTOS.elijaUnaOpcion : TEXTOS.ayudaInstitucion}
                    />
                  )}
                />
                <TextField
                  label="Código de institución"
                  value={centro?.codigo ?? "—"}
                  slotProps={{ input: { readOnly: true } }}
                />
                <TextField
                  select
                  required
                  label="Sala"
                  value={sala}
                  disabled={!centro}
                  onChange={(e) => {
                    setSala(Number(e.target.value));
                    quitarFaltante("sala");
                  }}
                  error={error("sala")}
                  helperText={error("sala") ? TEXTOS.elijaUnaOpcion : TEXTOS.ayudaSala}
                >
                  {salas.map((s) => (
                    <MenuItem key={s.valor} value={s.valor}>
                      {s.etiqueta}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </CardContent>
          </Card>

          {secciones.map(({ seccion, preguntas: delGrupo }) => (
            <Card key={seccion} component="section" aria-labelledby={`seccion-${delGrupo[0].codigo}`}>
              <CardContent>
                <Stack spacing={3}>
                  <Box>
                    <Typography id={`seccion-${delGrupo[0].codigo}`} component="h2" variant="h6">
                      {seccion}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {TEXTOS.instruccion}
                    </Typography>
                  </Box>
                  {delGrupo.map((p) => (
                    <Pregunta
                      key={p.campo}
                      pregunta={p}
                      valor={respuestas[p.campo]}
                      error={error(p.campo)}
                      onChange={(valor) => {
                        setRespuestas((previas) => ({ ...previas, [p.campo]: valor }));
                        quitarFaltante(p.campo);
                      }}
                    />
                  ))}
                </Stack>
              </CardContent>
            </Card>
          ))}

          <Card>
            <CardContent>
              <Stack spacing={1.5}>
                <Typography component="label" htmlFor="comentarios" variant="body1">
                  {TEXTOS.comentarios}
                </Typography>
                <TextField
                  id="comentarios"
                  multiline
                  minRows={3}
                  value={comentarios}
                  onChange={(e) => setComentarios(e.target.value.slice(0, COMENTARIOS_MAX))}
                  error={error("comentarios")}
                  helperText={TEXTOS.quedan(COMENTARIOS_MAX - comentarios.length)}
                  slotProps={{ htmlInput: { maxLength: COMENTARIOS_MAX } }}
                />
              </Stack>
            </CardContent>
          </Card>

          {inicio && <Captcha ref={captchaRef} siteKey={inicio.captcha_site_key} onToken={setCaptcha} />}

          {aviso && (
            <Alert severity={aviso.severidad} ref={avisoRef} tabIndex={-1} role="alert">
              {aviso.texto}
            </Alert>
          )}

          <Button type="submit" variant="contained" size="large" disabled={enviando} sx={{ minHeight: 48 }}>
            {TEXTOS.enviar}
          </Button>
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Encabezado />
      <Container component="main" maxWidth="md" sx={{ py: 3, px: 2 }}>
        {contenido}
      </Container>
    </Box>
  );
}

/** El formulario con el theme del DS SISOC, en el modo claro u oscuro del sistema. */
export function EncuestaConTema() {
  const oscuro = useMediaQuery("(prefers-color-scheme: dark)");
  return (
    <ThemeProvider theme={getTheme(oscuro ? "dark" : "light")}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  );
}
