import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";

export type SectionAccordionProps = {
  title: string;
  /** Shown under the title only while open. */
  subtitle?: ReactNode;
  children: ReactNode;
  /** Fields with errors in this section (from the save validation, I-2). */
  errorCount?: number;
  /** Increment on every save attempt; when it changes and errorCount > 0 the section opens. */
  submitCount?: number;
  /** Initial state when uncontrolled; default false (all collapsed on entry). */
  defaultExpanded?: boolean;
  /** Optional controlled mode. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Heading element wrapping the summary; default "h2". */
  headingComponent?: "h2" | "h3" | "h4";
  /** Base for stable summary/details ids (aria-controls); default from useId. */
  id?: string;
};

const errorLabel = (count: number) => (count === 1 ? "1 campo con error" : `${count} campos con error`);

/**
 * Collapsible form section rendered as an outlined MUI Accordion card.
 * Children stay mounted while collapsed so field values are preserved.
 */
export function SectionAccordion({
  title,
  subtitle,
  children,
  errorCount = 0,
  submitCount,
  defaultExpanded = false,
  expanded: expandedProp,
  onExpandedChange,
  headingComponent = "h2",
  id,
}: SectionAccordionProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const controlled = expandedProp !== undefined;
  const [internal, setInternal] = useState(defaultExpanded);
  const expanded = controlled ? expandedProp : internal;

  const setExpanded = (next: boolean) => {
    if (!controlled) setInternal(next);
    onExpandedChange?.(next);
  };

  // A new save attempt that left errors here opens the section. Internal state is
  // adjusted during render; the parent callback can only run in an effect.
  const [seenSubmit, setSeenSubmit] = useState(submitCount);
  if (submitCount !== seenSubmit) {
    setSeenSubmit(submitCount);
    if (errorCount > 0 && !controlled) setInternal(true);
  }
  const notifiedSubmit = useRef(submitCount);
  useEffect(() => {
    if (notifiedSubmit.current === submitCount) return;
    notifiedSubmit.current = submitCount;
    if (errorCount > 0) onExpandedChange?.(true);
  }, [submitCount, errorCount, onExpandedChange]);

  const showErrors = !expanded && errorCount > 0;

  return (
    <Accordion
      variant="outlined"
      disableGutters
      square={false}
      expanded={expanded}
      onChange={(_, next) => setExpanded(next)}
      slotProps={{
        heading: { component: headingComponent },
        transition: { unmountOnExit: false },
      }}
      sx={{
        bgcolor: "background.paper",
        boxShadow: "none",
        "&::before": { display: "none" },
        // MUI rounds first/last of type with shape.borderRadius (4px); keep the 16px card radius (4 × 4px).
        "&, &:first-of-type, &:last-of-type": { borderRadius: 4 },
      }}
    >
      <AccordionSummary
        id={`${baseId}-summary`}
        aria-controls={`${baseId}-details`}
        expandIcon={<ExpandMoreIcon sx={{ color: "action.active" }} />}
        sx={{ px: 3, py: 1.25, "& .MuiAccordionSummary-content": { flexDirection: "column", gap: 0.5 } }}
      >
        <Typography variant="h6" component="span" color="text.primary" sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        {expanded && subtitle ? (
          <Typography variant="body2" component="div" color="text.secondary">
            {subtitle}
          </Typography>
        ) : null}
        {showErrors ? (
          <Typography variant="body2" component="span" sx={{ color: "error.text" }}>
            {errorLabel(errorCount)}
          </Typography>
        ) : null}
      </AccordionSummary>
      <AccordionDetails id={`${baseId}-details`} sx={{ px: 3, pt: 0, pb: 3 }}>
        <Box>{children}</Box>
      </AccordionDetails>
    </Accordion>
  );
}
