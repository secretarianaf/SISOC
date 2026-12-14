import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { mensajeDeError, type DatosEditablesLegajo, type EditarDatosLegajo } from "@sisoc/api";
import { useNotify } from "@sisoc/ui/ds";
import { api } from "../../api";

type Valores = Record<keyof EditarDatosLegajo, string>;

const VACIO: Valores = {
  apellido: "",
  nombre: "",
  documento: "",
  fecha_nacimiento: "",
  sexo: "",
  nacionalidad: "",
  telefono: "",
  email: "",
  calle: "",
  altura: "",
  codigo_postal: "",
  municipio: "",
  localidad: "",
};

function valoresIniciales(datos: DatosEditablesLegajo): Valores {
  return Object.fromEntries(
    Object.keys(VACIO).map((campo) => [campo, String(datos[campo as keyof DatosEditablesLegajo] ?? "")]),
  ) as Valores;
}

/** Editor v2; la API decide si la persona puede abrirlo y volverá a comprobarlo al guardar. */
export function EditarDatosLegajo({
  expedienteId,
  legajoId,
  autorizado,
  alGuardar,
}: {
  expedienteId: number;
  legajoId: number;
  autorizado: boolean;
  alGuardar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [valores, setValores] = useState<Valores>(VACIO);
  const queryClient = useQueryClient();
  const notify = useNotify();
  const datos = useQuery({
    queryKey: ["celiaquia", "legajo", legajoId, "datos-editables"],
    queryFn: () => api.legajos.datos(legajoId),
    enabled: abierto && autorizado,
    refetchOnWindowFocus: false,
  });
  const catalogos = useQuery({
    queryKey: ["celiaquia", "expediente", expedienteId, "catalogos-edicion-legajo"],
    queryFn: () => api.expedientes.catalogos(),
    enabled: abierto && autorizado,
  });
  const municipios = useQuery({
    queryKey: ["celiaquia", "expediente", expedienteId, "municipios-edicion-legajo"],
    queryFn: () => api.expedientes.municipios(expedienteId),
    enabled: abierto && autorizado,
  });
  const localidades = useQuery({
    queryKey: ["celiaquia", "expediente", expedienteId, "localidades-edicion-legajo", valores.municipio],
    queryFn: () => api.expedientes.localidades(
      expedienteId,
      valores.municipio ? { municipio: Number(valores.municipio) } : undefined,
    ),
    enabled: abierto && autorizado && Boolean(valores.municipio),
  });
  const guardar = useMutation({
    mutationFn: () => api.legajos.actualizarDatos(legajoId, {
      apellido: valores.apellido.trim(),
      nombre: valores.nombre.trim(),
      documento: valores.documento.trim(),
      fecha_nacimiento: valores.fecha_nacimiento,
      sexo: Number(valores.sexo),
      nacionalidad: Number(valores.nacionalidad),
      telefono: valores.telefono,
      email: valores.email,
      calle: valores.calle,
      altura: valores.altura,
      codigo_postal: valores.codigo_postal,
      municipio: Number(valores.municipio),
      localidad: Number(valores.localidad),
    }),
    onSuccess: () => {
      notify("Datos del legajo actualizados correctamente.");
      void queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
      void queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId, "legajo", legajoId] });
      void queryClient.invalidateQueries({ queryKey: ["celiaquia", "legajo", legajoId, "datos-editables"] });
      setAbierto(false);
      alGuardar();
    },
    onError: (error) => notify(mensajeDeError(error), { severity: "error" }),
  });

  useEffect(() => {
    if (datos.data) setValores(valoresIniciales(datos.data));
  }, [datos.data]);

  if (!autorizado) return null;

  const abrir = () => {
    setValores(datos.data ? valoresIniciales(datos.data) : VACIO);
    setAbierto(true);
  };
  const cambiar = (campo: keyof Valores, valor: string) => {
    setValores((actual) => ({
      ...actual,
      [campo]: valor,
      ...(campo === "municipio" ? { localidad: "" } : {}),
    }));
  };
  const enviar = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    guardar.mutate();
  };
  const cargando = datos.isPending || catalogos.isPending || municipios.isPending;
  const error = datos.error ?? catalogos.error ?? municipios.error ?? localidades.error;
  const municipioFueraDeLista = Boolean(valores.municipio) &&
    !municipios.data?.some((opcion) => String(opcion.id) === valores.municipio);
  const localidadFueraDeLista = Boolean(valores.localidad) &&
    !localidades.data?.some((opcion) => String(opcion.localidad_id) === valores.localidad);

  return (
    <>
      <Button variant="outlined" onClick={abrir}>
        Editar datos
      </Button>
      <Dialog
        open={abierto}
        onClose={() => !guardar.isPending && setAbierto(false)}
        aria-labelledby={`editar-legajo-${legajoId}`}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle id={`editar-legajo-${legajoId}`}>Editar datos del legajo {legajoId}</DialogTitle>
        <form onSubmit={enviar} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error ? <Alert severity="error">{mensajeDeError(error)}</Alert> : null}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField label="Apellido" required value={valores.apellido} onChange={(event) => cambiar("apellido", event.target.value)} disabled={cargando} fullWidth />
                <TextField label="Nombre" required value={valores.nombre} onChange={(event) => cambiar("nombre", event.target.value)} disabled={cargando} fullWidth />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField label="CUIL" required slotProps={{ htmlInput: { inputMode: "numeric" } }} value={valores.documento} onChange={(event) => cambiar("documento", event.target.value)} disabled={cargando} fullWidth />
                <TextField label="Fecha de nacimiento" required type="date" slotProps={{ inputLabel: { shrink: true } }} value={valores.fecha_nacimiento} onChange={(event) => cambiar("fecha_nacimiento", event.target.value)} disabled={cargando} fullWidth />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField select label="Sexo" required value={valores.sexo} onChange={(event) => cambiar("sexo", event.target.value)} disabled={cargando} fullWidth>
                  {(catalogos.data?.sexos ?? []).map((opcion) => <MenuItem key={opcion.id} value={String(opcion.id)}>{opcion.nombre}</MenuItem>)}
                </TextField>
                <TextField select label="Nacionalidad" required value={valores.nacionalidad} onChange={(event) => cambiar("nacionalidad", event.target.value)} disabled={cargando} fullWidth>
                  {(catalogos.data?.nacionalidades ?? []).map((opcion) => <MenuItem key={opcion.id} value={String(opcion.id)}>{opcion.nombre}</MenuItem>)}
                </TextField>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField select label="Municipio" required value={valores.municipio} onChange={(event) => cambiar("municipio", event.target.value)} disabled={cargando} fullWidth>
                  {municipioFueraDeLista ? <MenuItem value={valores.municipio}>Municipio actual ({valores.municipio})</MenuItem> : null}
                  {(municipios.data ?? []).map((opcion) => <MenuItem key={opcion.id} value={String(opcion.id)}>{opcion.nombre}</MenuItem>)}
                </TextField>
                <TextField select label="Localidad" required value={valores.localidad} onChange={(event) => cambiar("localidad", event.target.value)} disabled={cargando || localidades.isPending || !valores.municipio} fullWidth>
                  {localidadFueraDeLista ? <MenuItem value={valores.localidad}>Localidad actual ({valores.localidad})</MenuItem> : null}
                  {(localidades.data ?? []).map((opcion) => <MenuItem key={opcion.localidad_id} value={String(opcion.localidad_id)}>{opcion.localidad_nombre}</MenuItem>)}
                </TextField>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField label="Teléfono" value={valores.telefono} onChange={(event) => cambiar("telefono", event.target.value)} disabled={cargando} fullWidth />
                <TextField label="Correo electrónico" type="email" value={valores.email} onChange={(event) => cambiar("email", event.target.value)} disabled={cargando} fullWidth />
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField label="Calle" value={valores.calle} onChange={(event) => cambiar("calle", event.target.value)} disabled={cargando} fullWidth />
                <TextField label="Altura" value={valores.altura} onChange={(event) => cambiar("altura", event.target.value)} disabled={cargando} fullWidth />
                <TextField label="Código postal" value={valores.codigo_postal} onChange={(event) => cambiar("codigo_postal", event.target.value)} disabled={cargando} fullWidth />
              </Stack>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setAbierto(false)} disabled={guardar.isPending}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={cargando || guardar.isPending || Boolean(error)}>
              {guardar.isPending ? "Guardando…" : "Guardar cambios"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
