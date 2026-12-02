export type ItemBarra = {
  label: string;
  count: number;
  /** Porcentaje que ya calculó el back; se muestra tal cual. */
  percentage?: number;
};

const numero = (valor: unknown): number => {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
};

/** Normaliza las filas sueltas del reporte (`{label|nombre, count|casos, percentage|share}`). */
export function itemsBarra(filas: Record<string, unknown>[], etiqueta: string[]): ItemBarra[] {
  return filas.map((f) => {
    const key = etiqueta.find((k) => f[k] != null && f[k] !== "");
    const pct = f.percentage ?? f.porcentaje ?? f.share;
    return {
      label: String(key ? f[key] : ""),
      count: numero(f.count ?? f.casos),
      percentage: pct == null ? undefined : numero(pct),
    };
  });
}
