import type { ReactElement } from "react";
import type { DsNavItem } from "@sisoc/ui/ds";
import HomeIcon from "@mui/icons-material/Home";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import type { NavigationNode } from "../types";

const GROUP_ID = "situacion-de-calle";
const IGNORED_IDS = new Set(["inicio", "mi_cuenta"]);
const MAX_DEPTH = 3;

/** Figma labels and icons for the two Situación de Calle entries. Order = Figma order. */
const FIGMA_ITEMS: Record<string, { label: string; icon: ReactElement }> = {
  datacalle_relevamientos_listar: { label: "Relevamientos", icon: <LocationOnIcon /> },
  dispositivos_listar: { label: "Dispositivos", icon: <HomeIcon /> },
};
const FIGMA_ORDER = Object.keys(FIGMA_ITEMS);

const leavesOf = (node: NavigationNode): NavigationNode[] =>
  node.children.length === 0 ? [node] : node.children.flatMap(leavesOf);

function leafItem(node: NavigationNode): DsNavItem | null {
  if (!node.href) return null;
  const figma = FIGMA_ITEMS[node.id];
  if (!figma) return { label: node.label, to: node.href };
  // Casos belong to a relevamiento: their page keeps Relevamientos selected.
  const alsoActiveFor = node.id === "datacalle_relevamientos_listar" ? ["/datacalle/casos"] : undefined;
  return { label: figma.label, icon: figma.icon, to: node.href, ...(alsoActiveFor ? { alsoActiveFor } : {}) };
}

function mapNode(node: NavigationNode, depth: number): DsNavItem[] {
  if (node.children.length === 0) {
    const item = leafItem(node);
    return item ? [item] : [];
  }
  // A node that would sit below the third level is replaced by its descendant leaves.
  if (depth >= MAX_DEPTH) return leavesOf(node).flatMap((leaf) => mapNode(leaf, depth));
  const children = node.children.flatMap((child) => mapNode(child, depth + 1));
  return children.length > 0 ? [{ label: node.label, children }] : [];
}

/**
 * Server menu -> `DsNavItem[]` for the Situación de Calle DS shell.
 *  a. `mi_cuenta` is dropped (it goes to the user menu through `accountHref`).
 *  b. Focused rule (Figma, "Sidebar de Coordinación: solo Relevamientos y Dispositivos"): when,
 *     ignoring `inicio` and `mi_cuenta`, every leaf of the tree lives in the `situacion-de-calle`
 *     group, only its leaves are returned as level-1 items (Relevamientos, then Dispositivos).
 *  c. Otherwise the tree is mapped generically (`inicio` included), keeping server order and permission filtering:
 *     links without href and groups left empty are omitted, the two Figma entries get their
 *     label and icon wherever they appear, and nodes below level 3 are flattened into leaves.
 */
export function toDsNavigation(nodes: NavigationNode[]): DsNavItem[] {
  const relevant = nodes.filter((n) => !IGNORED_IDS.has(n.id));

  const findGroup = (list: NavigationNode[]): NavigationNode | undefined => {
    for (const n of list) {
      if (n.id === GROUP_ID) return n;
      const found = findGroup(n.children);
      if (found) return found;
    }
    return undefined;
  };
  const group = findGroup(relevant);
  if (group) {
    const groupLeaves = leavesOf(group).filter((l) => l.href);
    const allLeaves = relevant.flatMap(leavesOf).filter((l) => l.href);
    const onlyGroup = allLeaves.length === groupLeaves.length && allLeaves.every((l) => groupLeaves.includes(l));
    if (onlyGroup && groupLeaves.every((l) => l.id in FIGMA_ITEMS)) {
      return [...groupLeaves]
        .sort((a, b) => FIGMA_ORDER.indexOf(a.id) - FIGMA_ORDER.indexOf(b.id))
        .flatMap((leaf) => leafItem(leaf) ?? []);
    }
  }
  return nodes.filter((n) => n.id !== "mi_cuenta").flatMap((n) => mapNode(n, 1));
}

/** Destination of the account entry for the user menu, if the server menu has one. */
export function accountHrefOf(nodes: NavigationNode[]): string | undefined {
  return nodes.find((n) => n.id === "mi_cuenta")?.href ?? undefined;
}
