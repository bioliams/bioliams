"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { kindLabel } from "@/i18n/labels";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { backupsAfterMain } from "@/lib/place-order";

export interface PickerLocation {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  gridRows: number | null;
  gridCols: number | null;
  /** In a backup freezer: the place it copies — listed right under it. */
  mirrorOfId?: string | null;
}

interface Node extends PickerLocation {
  children: Node[];
}

/** Kinds whose contents show without a click: the big places. Racks and boxes stay folded. */
const OPEN_BY_DEFAULT = new Set(["site", "room", "freezer", "shelf"]);

/**
 * Pick a place from the storage tree, folded: freezers show their racks, and
 * a rack's boxes show only once it is opened, so a lab with hundreds of boxes
 * doesn't scroll past all of them. Typing searches every place by name.
 */
export function LocationPicker({
  id,
  locations,
  value,
  onChange,
  noneLabel,
  exclude,
  className,
  ariaLabel,
}: {
  id?: string;
  ariaLabel?: string;
  locations: PickerLocation[];
  /** The chosen place, or null for none. */
  value: string | null;
  onChange: (id: string | null) => void;
  /** Offer "none" with this label; omit to require a place. */
  noneLabel?: string;
  /** Places that can't be chosen, with everything inside them (moving a place into itself). */
  exclude?: string;
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const { roots, byId } = useMemo(() => {
    const byId = new Map<string, Node>();
    for (const l of locations) byId.set(l.id, { ...l, children: [] });
    const roots: Node[] = [];
    for (const n of byId.values()) {
      if (n.id === exclude) continue;
      const parent = n.parentId ? byId.get(n.parentId) : undefined;
      if (parent) parent.children.push(n);
      else roots.push(n);
    }
    const sort = (list: Node[]): Node[] => {
      list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const ordered = backupsAfterMain(list);
      ordered.forEach((n) => (n.children = sort(n.children)));
      return ordered;
    };
    return { roots: sort(roots), byId };
  }, [locations, exclude]);

  const pathOf = (locId: string) => {
    const names: string[] = [];
    for (let at = byId.get(locId); at; at = at.parentId ? byId.get(at.parentId) : undefined) names.unshift(at.name);
    return names.join(" › ");
  };

  // Folded except the big places, and the way down to what's chosen.
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const set = new Set(locations.filter((l) => OPEN_BY_DEFAULT.has(l.kind)).map((l) => l.id));
    const parents = new Map(locations.map((l) => [l.id, l.parentId]));
    for (let at = value ? parents.get(value) : null; at; at = parents.get(at) ?? null) set.add(at);
    return set;
  });
  const toggle = (nodeId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });

  const choose = (next: string | null) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };

  const q = query.trim().toLowerCase();
  const matches = q
    ? [...byId.values()].filter((n) => n.id !== exclude && n.name.toLowerCase().includes(q) && !insideExcluded(n))
    : [];
  function insideExcluded(n: Node) {
    for (let at: Node | undefined = n; at; at = at.parentId ? byId.get(at.parentId) : undefined) {
      if (at.id === exclude) return true;
    }
    return false;
  }

  const detail = (n: PickerLocation) =>
    `${kindLabel(t, n.kind)}${n.gridRows && n.gridCols ? ` · ${n.gridRows}×${n.gridCols}` : ""}`;

  const chosen = value ? byId.get(value) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          aria-label={ariaLabel}
          type="button"
          className={cn(
            "flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent ps-2.5 pe-2 text-start text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
            !chosen && "text-muted-foreground",
            className
          )}
        >
          <span className="min-w-0 truncate">{chosen ? pathOf(chosen.id) : (noneLabel ?? t("storage.choose"))}</span>
          <ChevronDown className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-2">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("storage.searchPlaces")}
          className="mb-2 h-8"
        />
        <div className="max-h-72 overflow-y-auto text-sm">
          {q ? (
            matches.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">{t("storage.noMatch")}</p>
            ) : (
              <ul>
                {matches.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => choose(n.id)}
                      className={cn("w-full rounded-md px-2 py-1.5 text-start hover:bg-muted", n.id === value && "bg-muted font-medium")}
                    >
                      <span className="block truncate">{n.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {pathOf(n.id)} · {detail(n)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <ul>
              {noneLabel !== undefined && (
                <li>
                  <button
                    type="button"
                    onClick={() => choose(null)}
                    className={cn("w-full rounded-md px-2 py-1.5 text-start text-muted-foreground hover:bg-muted", !value && "bg-muted")}
                  >
                    {noneLabel}
                  </button>
                </li>
              )}
              {roots.map((n) => (
                branch(n, 0)
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );

  function branch(node: Node, depth: number): React.ReactNode {
    const isOpen = expanded.has(node.id);
    const hasChildren = node.children.length > 0;
    const Chevron = isOpen ? ChevronDown : ChevronRight;
    return (
      <li key={node.id}>
        <div
          className={cn("flex items-center rounded-md hover:bg-muted", node.id === value && "bg-muted font-medium")}
          style={{ paddingInlineStart: depth * 14 }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-label={node.name}
              aria-expanded={isOpen}
              onClick={() => toggle(node.id)}
              className="flex size-7 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <Chevron className={cn("size-4", !isOpen && "rtl:-scale-x-100")} />
            </button>
          ) : (
            <span className="size-7 shrink-0" />
          )}
          <button
            type="button"
            onClick={() => choose(node.id)}
            className="flex min-w-0 flex-1 items-baseline gap-2 py-1.5 pe-2 text-start"
          >
            <span className="min-w-0 truncate">{node.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {detail(node)}
              {hasChildren && !isOpen ? ` · ${t.num(node.children.length)}` : ""}
            </span>
          </button>
        </div>
        {hasChildren && isOpen && (
          <ul>
            {node.children.map((c) => branch(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  }
}
