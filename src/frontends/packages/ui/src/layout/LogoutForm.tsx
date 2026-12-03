import type { ReactNode } from "react";
import Box from "@mui/material/Box";

/** Django CSRF token (cookie `csrftoken`), read when the form renders. */
export function leerCsrf(): string {
  const parte = document.cookie.split("; ").find((p) => p.startsWith("csrftoken="));
  return parte ? decodeURIComponent(parte.slice("csrftoken=".length)) : "";
}

/**
 * Cerrar sesión as a POST form with CSRF: Django 5 `LogoutView` rejects GET,
 * and its route is `/logout` (no trailing slash). The child must be a submit button.
 */
export function LogoutForm({ action = "/logout", children }: { action?: string; children: ReactNode }) {
  return (
    <Box component="form" method="post" action={action} sx={{ m: 0 }}>
      <input type="hidden" name="csrfmiddlewaretoken" value={leerCsrf()} />
      {children}
    </Box>
  );
}
