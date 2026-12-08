const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];
const ABREVIATURAS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const MES_NUMERICO = /^(\d{1,2})\/\d{4}$/;

/** "12/2026" (the backend's format) or "oct 2026" -> "Diciembre" / "Octubre"; anything else stays as is. */
export const nombreDeMes = (label: string) => {
  const numerico = MES_NUMERICO.exec(label.trim());
  if (numerico) return MESES[Number(numerico[1]) - 1] ?? label;
  const indice = ABREVIATURAS.indexOf(label.trim().slice(0, 3).toLowerCase());
  return indice >= 0 ? MESES[indice] : label;
};
