import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Button from "@mui/material/Button";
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
  /** Botón "Volver" (outlined) a la izquierda de la fila superior, hacia esa ruta. */
  backTo?: string;
  /** Alternativa a `backTo` cuando "Volver" no navega a una ruta fija. */
  onBack?: () => void;
  backLabel?: string;
  /** Acciones de la fila superior, a la derecha (botones de texto con ícono y un contained primario). */
  actions?: ReactNode;
  /** Ícono de programa a la izquierda del título (`ProgramIcon`). */
  icon?: ReactNode;
  /** Estado (por ejemplo `StateChip`) a la derecha del título. */
  status?: ReactNode;
  titleVariant?: "h5" | "h4" | "h4Bold";
}

/** Cuadrado redondeado `primary.main` con el ícono del programa (Figma Sisoc/Program icon). */
export function ProgramIcon({ children, size = 44 }: { children: ReactNode; size?: 44 | 56 }) {
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: (t) => `${t.radius.medium}px`,
        bgcolor: "primary.main",
        color: "primary.contrastText",
      }}
    >
      {children}
    </Box>
  );
}

/**
 * Encabezado de página del DS (Figma): fila superior con "Volver" a la izquierda y las
 * acciones a la derecha; debajo, el bloque de título con ícono, subtítulo y estado.
 */
export function PageHeader({
  title,
  subtitle,
  breadcrumbs = [],
  backTo,
  onBack,
  backLabel = "Volver",
  actions,
  icon,
  status,
  titleVariant = "h4",
}: PageHeaderProps) {
  const hasBack = Boolean(backTo || onBack);
  const backProps = backTo ? { component: RouterLink, to: backTo } : { onClick: onBack };
  return (
    <Stack spacing={2} sx={{ mb: 3 }}>
      {hasBack || actions ? (
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ justifyContent: "space-between", alignItems: { xs: "stretch", md: "center" } }}
        >
          <Box sx={{ flexShrink: 0 }}>
            {hasBack ? (
              <Button variant="outlined" {...backProps}>
                {backLabel}
              </Button>
            ) : null}
          </Box>
          {actions ? (
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: { xs: "flex-start", md: "flex-end" } }}
            >
              {actions}
            </Stack>
          ) : null}
        </Stack>
      ) : null}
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
      {/* Figma: the state chip sits right after the title block, not pushed to the edge. */}
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center", minWidth: 0 }}>
          {icon ? <ProgramIcon>{icon}</ProgramIcon> : null}
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography variant={titleVariant} component="h1">
              {title}
            </Typography>
            {subtitle ? (
              <Typography variant="body1" component="div" color="text.secondary">
                {subtitle}
              </Typography>
            ) : null}
          </Stack>
        </Stack>
        {status ? <Box sx={{ flexShrink: 0 }}>{status}</Box> : null}
      </Stack>
    </Stack>
  );
}

/** Encabezado de sección: título h6 y subtítulo body2 (por ejemplo "Cupo provincial"). */
export function SectionHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "flex-end", justifyContent: "space-between", mb: 2 }}>
      <Box>
        <Typography variant="h6" component="h2">
          {title}
        </Typography>
        {subtitle ? (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {action}
    </Stack>
  );
}
