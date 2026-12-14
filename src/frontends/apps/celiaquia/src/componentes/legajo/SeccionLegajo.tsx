import type { ReactNode } from "react";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import { SectionHeader } from "@sisoc/ui/ds";

/** Una tarjeta de la página del legajo: título h6, subtítulo gris y el contenido. */
export function SeccionLegajo({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
}) {
  return (
    <Card component="section" aria-label={titulo}>
      <CardContent>
        <SectionHeader title={titulo} subtitle={subtitulo} />
        {children}
      </CardContent>
    </Card>
  );
}
