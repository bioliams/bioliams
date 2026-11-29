"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Bot,
  Boxes,
  ClipboardList,
  FlaskConical,
  HandHelping,
  History,
  KeyRound,
  LayoutDashboard,
  Package,
  ScanLine,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TestTubes,
  Users,
  Warehouse,
  FolderKanban,
  Loader2Icon,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Icons by name, so the server-rendered layout can pick one without passing a component. */
const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  notifications: Bell,
  scan: ScanLine,
  storage: Warehouse,
  inventory: Package,
  useStock: FlaskConical,
  purchasing: ShoppingCart,
  biobank: HandHelping,
  results: TestTubes,
  assistant: Sparkles,
  types: Boxes,
  members: Users,
  roles: ShieldCheck,
  projects: FolderKanban,
  apiKeys: KeyRound,
  ai: Bot,
  audit: History,
  record: ClipboardList,
  settings: Settings,
};

export interface NavItem {
  href: string;
  label: string;
  icon?: keyof typeof ICONS;
  /** Record types are told apart by their colour dot instead of an icon. */
  color?: string | null;
  badge?: number;
  /** Match this path only, so a parent doesn't light up on its sub-pages. */
  exact?: boolean;
  /** Light up on everything under this path instead of under `href`. */
  match?: string;
  /**
   * Fetch the whole page ahead of time, so a click draws it at once. Off for
   * pages whose numbers must be current to the second (stock levels).
   */
  prefetch?: boolean;
}

export interface NavSection {
  label?: string;
  links: NavItem[];
}

function isActive(pathname: string, item: NavItem) {
  if (item.match) return pathname.startsWith(item.match);
  return item.href === "/" || item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

/** A small spinner on the link you clicked, while its page is on the way. */
function NavPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <Loader2Icon className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />;
}

/** The app's navigation, grouped: same list on desktop and in the phone menu. */
export function AppNav({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-4 text-sm">
      {sections.map((section, i) => (
        <div key={i} className="space-y-0.5">
          {section.label && (
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {section.label}
            </p>
          )}
          {section.links.map((item) => {
            const Icon = item.icon ? ICONS[item.icon] : null;
            const active = isActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={item.prefetch ? true : undefined}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-muted-foreground transition-colors",
                  "hover:bg-sidebar-accent/60 hover:text-foreground",
                  active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                )}
              >
                {active && (
                  <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-primary" aria-hidden />
                )}
                {Icon ? (
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      active ? "text-primary" : "text-muted-foreground/70 group-hover:text-foreground"
                    )}
                  />
                ) : (
                  <span
                    className="mx-1 inline-block size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color ?? "#64748b" }}
                  />
                )}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <NavPending />
                {item.badge ? (
                  <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white tabular-nums">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/**
 * Tabs across the top of the settings pages: the sidebar has one way in, and
 * these move between them. Scrolls sideways on a phone rather than wrapping.
 */
export function SettingsTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  // Personal pages under /settings (your password) aren't lab settings: no tabs.
  if (!items.some((item) => isActive(pathname, item))) return null;
  return (
    <nav className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      <ul className="flex w-max gap-1 rounded-xl border bg-card p-1 shadow-[var(--shadow-soft)]">
        {items.map((item) => {
          const Icon = item.icon ? ICONS[item.icon] : null;
          const active = isActive(pathname, item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors",
                  "hover:bg-muted hover:text-foreground",
                  active && "bg-primary/10 font-medium text-foreground"
                )}
              >
                {Icon && <Icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground/70")} />}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
