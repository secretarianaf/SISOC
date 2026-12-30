import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import type { Pregunta as PreguntaApi } from "./api";
import { TEXTOS } from "./textos";

type Props = {
  pregunta: PreguntaApi;
  valor: number | undefined;
  error: boolean;
  disabled: boolean;
  onChange: (valor: number) => void;
};

/**
 * Una pregunta de la escala. En celular las opciones van apiladas (sin
 * desplazamiento horizontal desde 320 px, RNF-04) y desde tablet, en fila.
 * Toda la fila de la opción es tocable y mide al menos 44 px (RNF-08).
 * Se habilita al elegir la sala (sección 3, paso 6).
 */
export function Pregunta({ pregunta, valor, error, disabled, onChange }: Props) {
  const etiqueta = `pregunta-${pregunta.codigo}`;
  return (
    <FormControl component="fieldset" required error={error} disabled={disabled}>
      <FormLabel id={etiqueta} component="legend" sx={{ color: "text.primary", mb: 0.5 }}>
        {pregunta.enunciado}
      </FormLabel>
      <RadioGroup
        aria-labelledby={etiqueta}
        name={pregunta.campo}
        value={valor ?? ""}
        onChange={(evento) => onChange(Number(evento.target.value))}
        sx={{ flexDirection: { xs: "column", sm: "row" }, columnGap: 1 }}
      >
        {pregunta.opciones.map((opcion) => (
          <FormControlLabel
            key={opcion.valor}
            value={opcion.valor}
            control={<Radio />}
            label={opcion.etiqueta}
            sx={{ minHeight: 44, mr: 0 }}
          />
        ))}
      </RadioGroup>
      {error && <FormHelperText>{TEXTOS.elijaUnaOpcion}</FormHelperText>}
    </FormControl>
  );
}
