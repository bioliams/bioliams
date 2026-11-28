/**
 * An amount with its unit — "50 mL" — kept together as one left-to-right
 * piece, so Persian (right-to-left) text around it can't reorder it into
 * "mL 50".
 */
export function Amount({
  value,
  unit,
  className,
}: {
  value: React.ReactNode;
  unit?: string | null;
  className?: string;
}) {
  return (
    <bdi dir="ltr" className={className}>
      {value}
      {unit ? ` ${unit}` : null}
    </bdi>
  );
}
