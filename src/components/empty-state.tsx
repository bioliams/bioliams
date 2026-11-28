import { cn } from "@/lib/utils";

type Art = "tubes" | "box" | "clipboard" | "clear" | "flask";

/**
 * What a page says when there's nothing on it yet: a small drawing, a line
 * on what belongs here, and the way to add the first one. A blank table
 * teaches nothing; this tells people where they are and what to do.
 */
export function EmptyState({
  art,
  title,
  hint,
  action,
  className,
  compact,
}: {
  art: Art;
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  /** Smaller, for use inside a card. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 py-6" : "gap-3 py-14",
        className
      )}
    >
      <Illustration art={art} className={compact ? "h-16" : "h-28"} />
      <p className={cn("font-medium", compact ? "text-sm" : "text-base")}>{title}</p>
      {hint && <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{hint}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/** Line drawings in the theme's colours, so they suit light, dark and any brand. */
function Illustration({ art, className }: { art: Art; className?: string }) {
  const common = {
    viewBox: "0 0 160 120",
    fill: "none",
    "aria-hidden": true,
    className: cn("w-auto", className),
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const ink = "var(--muted-foreground)";
  const one = "var(--primary)";
  const two = "var(--brand-2)";
  const floor = <ellipse cx="80" cy="108" rx="58" ry="6" fill="var(--muted)" />;

  switch (art) {
    case "tubes":
      return (
        <svg {...common}>
          {floor}
          <rect x="30" y="64" width="100" height="14" rx="3" stroke={ink} strokeWidth="2" />
          {[48, 68, 88, 108].map((x, i) => (
            <g key={x}>
              <path d={`M${x - 6} 30 v52 a6 6 0 0 0 12 0 v-52`} stroke={ink} strokeWidth="2" />
              <path
                d={`M${x - 6} ${58 + i * 4} v24 a6 6 0 0 0 12 0 v-24 z`}
                fill={i % 2 ? two : one}
                opacity="0.55"
              />
              <rect x={x - 8} y="24" width="16" height="6" rx="2" fill={i % 2 ? two : one} />
            </g>
          ))}
          <path d="M30 78 v26 M130 78 v26" stroke={ink} strokeWidth="2" />
        </svg>
      );
    case "box":
      return (
        <svg {...common}>
          {floor}
          <path d="M34 44 L80 28 L126 44 L80 60 Z" stroke={ink} strokeWidth="2" fill="var(--card)" />
          <path d="M34 44 V88 L80 104 V60" stroke={ink} strokeWidth="2" />
          <path d="M126 44 V88 L80 104" stroke={ink} strokeWidth="2" />
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <circle
                key={`${r}${c}`}
                cx={58 + c * 22 - r * 0}
                cy={38 + r * 8 + c * 0}
                r="3.2"
                fill={(r + c) % 3 === 0 ? one : (r + c) % 3 === 1 ? two : "var(--muted)"}
                opacity={(r + c) % 3 === 2 ? 1 : 0.7}
              />
            ))
          )}
          <path d="M98 18 l4 -8 M108 22 l8 -4 M90 14 v-8" stroke={two} strokeWidth="2" />
        </svg>
      );
    case "clipboard":
      return (
        <svg {...common}>
          {floor}
          <rect x="46" y="20" width="68" height="84" rx="6" stroke={ink} strokeWidth="2" fill="var(--card)" />
          <rect x="64" y="14" width="32" height="12" rx="4" fill={one} opacity="0.8" />
          {[44, 58, 72, 86].map((y, i) => (
            <g key={y}>
              <circle cx="60" cy={y} r="3" fill={i < 2 ? two : "var(--muted)"} />
              <path d={`M70 ${y} h${i === 3 ? 20 : 32}`} stroke={ink} strokeWidth="2" opacity="0.6" />
            </g>
          ))}
        </svg>
      );
    case "clear":
      return (
        <svg {...common}>
          {floor}
          <circle cx="80" cy="58" r="34" fill={two} opacity="0.14" />
          <circle cx="80" cy="58" r="24" stroke={two} strokeWidth="3" fill="var(--card)" />
          <path d="M69 58 l8 8 l15 -16" stroke={one} strokeWidth="4" />
          <path d="M120 26 l3 -7 M128 34 l7 -3 M36 30 l-6 -5 M32 44 h-8" stroke={one} strokeWidth="2" opacity="0.7" />
        </svg>
      );
    case "flask":
    default:
      return (
        <svg {...common}>
          {floor}
          <path d="M68 18 h24 M72 18 v26 L46 92 a8 8 0 0 0 7 12 h54 a8 8 0 0 0 7 -12 L88 44 V18" stroke={ink} strokeWidth="2" fill="var(--card)" />
          <path d="M57 74 h46 l10 18 a6 6 0 0 1 -5 9 H52 a6 6 0 0 1 -5 -9 z" fill={one} opacity="0.5" />
          <circle cx="70" cy="86" r="3" fill="var(--card)" />
          <circle cx="86" cy="80" r="2" fill="var(--card)" />
          <circle cx="100" cy="30" r="4" stroke={two} strokeWidth="2" />
          <circle cx="110" cy="16" r="2.5" fill={two} />
        </svg>
      );
  }
}
