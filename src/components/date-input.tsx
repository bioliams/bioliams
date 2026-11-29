"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { useT } from "@/i18n/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  formatJalaliInput,
  isoToJalali,
  jalaliMonthLength,
  jalaliToIso,
  jalaliWeekday,
  parseJalaliInput,
  todayJalali,
} from "@/lib/jalali";

type DateInputProps = {
  id?: string;
  /** ISO "YYYY-MM-DD", or "" for no date. */
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  disabled?: boolean;
  /**
   * When the reader is done with the date — picked from the calendar, or
   * left the field — for fields that save on their own rather than in a form.
   */
  onCommit?: (iso: string) => void;
  "aria-label"?: string;
};

/**
 * A date field that always speaks ISO "YYYY-MM-DD" to its parent, but shows
 * the reader's calendar: the browser's native picker in English, a Solar
 * Hijri (Jalali) field and month grid in Persian.
 */
export function DateInput(props: DateInputProps) {
  const t = useT();
  if (t.locale !== "fa") {
    const { id, value, onChange, className, disabled, onCommit } = props;
    return (
      <Input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onCommit?.(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={className}
        disabled={disabled}
        aria-label={props["aria-label"]}
      />
    );
  }
  return <JalaliDateInput {...props} />;
}

const faDigits = new Intl.NumberFormat("fa-IR", { useGrouping: false });
const fa = (n: number) => faDigits.format(n);
const toFaDigits = (s: string) => s.replace(/\d/g, (d) => fa(Number(d)));

function JalaliDateInput({
  id,
  value,
  onChange,
  className,
  disabled,
  onCommit,
  "aria-label": ariaLabel,
}: DateInputProps) {
  const t = useT();
  const [text, setText] = useState(() => toFaDigits(formatJalaliInput(value)));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(value);

  // Follow the parent when it changes the value (reset, prefill), but don't
  // clobber what the reader is typing if it already means the same day.
  if (seen !== value) {
    setSeen(value);
    const typed = text.trim() === "" ? "" : parseJalaliInput(text);
    if (typed !== value) {
      setText(toFaDigits(formatJalaliInput(value)));
      setInvalid(false);
    }
  }

  function onType(next: string) {
    setText(next);
    if (next.trim() === "") {
      setInvalid(false);
      if (value !== "") onChange("");
      return;
    }
    const iso = parseJalaliInput(next);
    setInvalid(iso === null);
    if (iso && iso !== value) onChange(iso);
  }

  function onBlur() {
    // A half-typed date would otherwise sit on screen while the form still holds the old one.
    if (invalid) {
      setText(toFaDigits(formatJalaliInput(value)));
      setInvalid(false);
    }
    onCommit?.(value);
  }

  function pick(iso: string) {
    onChange(iso);
    setText(toFaDigits(formatJalaliInput(iso)));
    setInvalid(false);
    setOpen(false);
    onCommit?.(iso);
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        dir="ltr"
        inputMode="numeric"
        placeholder="سال/ماه/روز"
        value={text}
        onChange={(e) => onType(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => e.key === "Enter" && onCommit && e.currentTarget.blur()}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        title={invalid ? t("common.datePicker.invalid") : undefined}
        className="pe-9 text-end"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={t("common.datePicker.open")}
            className="absolute end-0.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          >
            <CalendarDays />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" dir="rtl" className="w-auto">
          <JalaliCalendar value={value} onPick={pick} onClear={() => pick("")} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function JalaliCalendar({
  value,
  onPick,
  onClear,
}: {
  value: string;
  onPick: (iso: string) => void;
  onClear: () => void;
}) {
  const t = useT();
  const selected = isoToJalali(value);
  const today = todayJalali();
  const [view, setView] = useState(() => ({
    jy: (selected ?? today).jy,
    jm: (selected ?? today).jm,
  }));

  const shiftMonth = (delta: number) =>
    setView(({ jy, jm }) => {
      const index = jy * 12 + (jm - 1) + delta;
      return { jy: Math.floor(index / 12), jm: (index % 12) + 1 };
    });

  const lead = jalaliWeekday(view.jy, view.jm, 1);
  const days = jalaliMonthLength(view.jy, view.jm);
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];

  const same = (d: { jy: number; jm: number; jd: number } | null, day: number) =>
    d !== null && d.jy === view.jy && d.jm === view.jm && d.jd === day;

  return (
    <div className="w-64 space-y-2">
      <div className="flex items-center justify-between gap-1">
        <div className="flex">
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(-12)} aria-label={t("common.datePicker.previousYear")}>
            <ChevronsRight />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => shiftMonth(-1)}
            aria-label={t("common.datePicker.previousMonth")}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="text-sm font-medium">
          {JALALI_MONTHS[view.jm - 1]} {fa(view.jy)}
        </div>
        <div className="flex">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => shiftMonth(1)}
            aria-label={t("common.datePicker.nextMonth")}
          >
            <ChevronLeft />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => shiftMonth(12)} aria-label={t("common.datePicker.nextYear")}>
            <ChevronsLeft />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {JALALI_WEEKDAYS.map((w) => (
          <div key={w} className="py-1 text-muted-foreground">
            {w}
          </div>
        ))}
        {cells.map((day, i) =>
          day === null ? (
            <div key={`blank-${i}`} />
          ) : (
            <button
              key={day}
              type="button"
              onClick={() => onPick(jalaliToIso(view.jy, view.jm, day))}
              className={cn(
                "h-8 rounded-md text-sm transition-colors hover:bg-muted",
                same(today, day) && "ring-1 ring-ring",
                same(selected, day) && "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              {fa(day)}
            </button>
          ),
        )}
      </div>

      <div className="flex justify-between pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPick(jalaliToIso(today.jy, today.jm, today.jd))}
        >
          {t("common.datePicker.today")}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            {t("common.datePicker.clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
