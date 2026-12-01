import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { StateChip } from "./StateChip";
import type { StateChipProps } from "./StateChip";

export interface NoticeItemProps {
  title: ReactNode;
  description?: ReactNode;
  /** Chip al extremo derecho de la fila del título (Figma). */
  chip?: StateChipProps;
  /** Autoría y fecha, en caption. */
  meta?: ReactNode;
}

/** Un aviso o comentario. Se apilan: la cantidad depende de los datos. */
export function NoticeItem({ title, description, chip, meta }: NoticeItemProps) {
  return (
    <Box sx={{ borderTop: (t) => `${t.border.thin}px solid ${t.palette.divider}`, py: 2 }}>
      <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography variant="subtitle1Medium" color="text.primary">
            {title}
          </Typography>
          {chip ? <StateChip {...chip} /> : null}
        </Stack>
        {description ? (
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        ) : null}
        {meta ? (
          <Typography variant="caption" color="text.secondary">
            {meta}
          </Typography>
        ) : null}
      </Stack>
    </Box>
  );
}
