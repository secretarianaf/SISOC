import type { ReactNode } from "react";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";

export interface PageHeaderCrumb {
  label: string;
  /** Con `href` es un enlace (niveles anteriores); sin `href` es el nivel actual. */
  href?: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumbs?: PageHeaderCrumb[];
  /** Acciones de la derecha; en pantallas angostas pasan debajo. */
  actions?: ReactNode;
  titleVariant?: "h5" | "h4";
}

/** Encabezado de página del DS: migas, título, subtítulo y acciones. */
export function PageHeader({ title, subtitle, breadcrumbs = [], actions, titleVariant = "h5" }: PageHeaderProps) {
  return (
    <Stack spacing={1} sx={{ mb: 3 }}>
      {breadcrumbs.length > 0 ? (
        <Breadcrumbs aria-label="Ruta de navegación">
          {breadcrumbs.map((crumb) =>
            crumb.href ? (
              <Link key={crumb.label} component={RouterLink} to={crumb.href} variant="body2">
                {crumb.label}
              </Link>
            ) : (
              <Typography key={crumb.label} variant="body2" color="text.primary" aria-current="page">
                {crumb.label}
              </Typography>
            ),
          )}
        </Breadcrumbs>
      ) : null}
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={2}
        sx={{ justifyContent: "space-between", alignItems: { xs: "stretch", md: "center" } }}
      >
        <Stack spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant={titleVariant} component="h1">
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          ) : null}
        </Stack>
        {actions ? (
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ flexWrap: "wrap", justifyContent: { xs: "flex-start", md: "flex-end" }, flexShrink: 0 }}
          >
            {actions}
          </Stack>
        ) : null}
      </Stack>
    </Stack>
  );
}
