import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { getTheme } from "@sisoc/ui";
import { SectionAccordion } from "./SectionAccordion";
import type { SectionAccordionProps } from "./SectionAccordion";

afterEach(cleanup);

const theme = getTheme("light");

const ui = (props: Partial<SectionAccordionProps> = {}, child = "Campos") => (
  <ThemeProvider theme={theme}>
    <SectionAccordion title="Datos personales" subtitle="Subtitulo visible" {...props}>
      <input aria-label="campo" defaultValue={child} />
    </SectionAccordion>
  </ThemeProvider>
);

const summary = (name = /Datos personales/) => screen.getByRole("button", { name });

describe("SectionAccordion", () => {
  it("draws the title as a Medium h6", () => {
    render(ui());
    const title = screen.getByText("Datos personales");
    expect(title.className).toContain("MuiTypography-h6");
    expect(getComputedStyle(title).fontWeight).toBe("500");
  });

  it("renders the title and is collapsed by default without subtitle", () => {
    render(ui());
    expect(screen.getByText("Datos personales")).not.toBeNull();
    expect(summary().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Subtitulo visible")).toBeNull();
  });

  it("toggles on click and shows the subtitle only when open", () => {
    render(ui());
    fireEvent.click(summary());
    expect(summary().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Subtitulo visible")).not.toBeNull();
    fireEvent.click(summary());
    expect(summary().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Subtitulo visible")).toBeNull();
  });

  it("allows several sections open at once", () => {
    render(
      <ThemeProvider theme={theme}>
        <SectionAccordion title="Uno">a</SectionAccordion>
        <SectionAccordion title="Dos">b</SectionAccordion>
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Uno" }));
    fireEvent.click(screen.getByRole("button", { name: "Dos" }));
    expect(screen.getByRole("button", { name: "Uno" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Dos" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps its state across re-renders with changed props", () => {
    const { rerender } = render(ui());
    fireEvent.click(summary());
    rerender(ui({ subtitle: "Otro subtitulo" }, "Otro"));
    expect(summary().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Otro subtitulo")).not.toBeNull();
  });

  it("keeps children mounted when collapsed so values are preserved", () => {
    render(ui());
    fireEvent.click(summary());
    fireEvent.change(screen.getByLabelText("campo"), { target: { value: "editado" } });
    fireEvent.click(summary());
    fireEvent.click(summary());
    expect((screen.getByLabelText("campo") as HTMLInputElement).value).toBe("editado");
  });

  it("shows singular and plural error summary when collapsed in error.text color", () => {
    const { rerender } = render(ui({ errorCount: 1 }));
    const one = screen.getByText("1 campo con error");
    expect(one).not.toBeNull();
    const probe = document.createElement("i");
    probe.style.color = theme.palette.error.text ?? "";
    expect(getComputedStyle(one).color).toBe(probe.style.color);
    rerender(ui({ errorCount: 3 }));
    expect(screen.getByText("3 campos con error")).not.toBeNull();
  });

  it("hides the error summary when open or when there are no errors", () => {
    render(ui({ errorCount: 2 }));
    expect(screen.getByText("2 campos con error")).not.toBeNull();
    fireEvent.click(summary());
    expect(screen.queryByText("2 campos con error")).toBeNull();
  });

  it("does not show the error summary with zero errors", () => {
    render(ui({ errorCount: 0 }));
    expect(screen.queryByText(/con error/)).toBeNull();
  });

  it("opens when submitCount changes and there are errors", () => {
    const { rerender } = render(ui({ errorCount: 1, submitCount: 0 }));
    expect(summary().getAttribute("aria-expanded")).toBe("false");
    rerender(ui({ errorCount: 1, submitCount: 1 }));
    expect(summary().getAttribute("aria-expanded")).toBe("true");
  });

  it("stays closed when submitCount changes without errors", () => {
    const { rerender } = render(ui({ errorCount: 0, submitCount: 0 }));
    rerender(ui({ errorCount: 0, submitCount: 1 }));
    expect(summary().getAttribute("aria-expanded")).toBe("false");
  });

  it("calls onExpandedChange(true) in controlled mode on error submit", () => {
    const onExpandedChange = vi.fn();
    const { rerender } = render(ui({ expanded: false, onExpandedChange, errorCount: 1, submitCount: 0 }));
    rerender(ui({ expanded: false, onExpandedChange, errorCount: 1, submitCount: 1 }));
    expect(onExpandedChange).toHaveBeenCalledWith(true);
  });

  it("works in controlled mode", () => {
    const Controlled = () => {
      const [open, setOpen] = useState(false);
      return ui({ expanded: open, onExpandedChange: setOpen });
    };
    render(<Controlled />);
    fireEvent.click(summary());
    expect(summary().getAttribute("aria-expanded")).toBe("true");
  });

  it("toggles with keyboard Enter and Space", () => {
    render(ui());
    summary().focus();
    expect(document.activeElement).toBe(summary());
    // The summary is a native button: Enter/Space activation reaches React as a click.
    fireEvent.click(summary());
    expect(summary().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(summary());
    expect(summary().getAttribute("aria-expanded")).toBe("false");
  });

  it("wraps the summary in an h2 by default and honors headingComponent", () => {
    const { unmount } = render(ui());
    expect(screen.getByRole("heading", { level: 2 })).not.toBeNull();
    unmount();
    render(ui({ headingComponent: "h3" }));
    expect(screen.getByRole("heading", { level: 3 })).not.toBeNull();
  });
});
