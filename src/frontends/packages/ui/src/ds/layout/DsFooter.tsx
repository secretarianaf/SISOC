import Box from "@mui/material/Box";
import ministerioLogo from "../assets/ministerio-capital-humano.png";

export type DsFooterProps = {
  /** Logo institucional; por defecto el del Ministerio de Capital Humano. */
  logo?: string;
  logoAlt?: string;
};

/** MUI no tiene Footer: es un Box con los tokens de `palette.nav` (Figma Sisoc/Footer, 120px). */
export function DsFooter({ logo = ministerioLogo, logoAlt = "Ministerio de Capital Humano, República Argentina" }: DsFooterProps) {
  return (
    <Box
      component="footer"
      sx={{
        bgcolor: "nav.surface",
        borderTop: (t) => `${t.border.accent}px solid ${t.palette.secondary.main}`,
        minHeight: 120,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 3,
        py: 2,
        mt: "auto",
      }}
    >
      <Box component="img" src={logo} alt={logoAlt} sx={{ display: "block", height: 80, width: "auto" }} />
    </Box>
  );
}
