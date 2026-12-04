import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import type { PaletteMode } from "@mui/material";
import { getTheme } from "../../theme";

/** Renderiza dentro del theme del DS (claro por defecto). Solo para tests. */
export function renderWithTheme(ui: ReactElement, mode: PaletteMode = "light") {
  return render(<ThemeProvider theme={getTheme(mode)}>{ui}</ThemeProvider>);
}
