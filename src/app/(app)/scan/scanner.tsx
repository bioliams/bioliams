"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/i18n/client";

/** Pull the record ID out of whatever the camera read. */
export function codeFromScan(raw: string): string {
  const value = raw.trim();
  try {
    const url = new URL(value);
    const match = url.pathname.match(/\/s\/([^/]+)$/);
    if (match) return decodeURIComponent(match[1]).toUpperCase();
  } catch {
    // Not a URL — a plain display ID, e.g. from a 1D barcode.
  }
  return value.toUpperCase();
}

/**
 * The character a key stands for on a US keyboard, from the physical key
 * (`KeyboardEvent.code`) rather than the active layout. A USB scanner "types"
 * by pressing keys, so on a computer set to Persian `SMP-000014` arrives as
 * Persian letters; reading the key itself gets the label's text back.
 */
const US_KEYS: Record<string, [plain: string, shifted: string]> = {
  Minus: ["-", "_"],
  Equal: ["=", "+"],
  Slash: ["/", "?"],
  Period: [".", ">"],
  Comma: [",", "<"],
  Semicolon: [";", ":"],
  Quote: ["'", '"'],
  BracketLeft: ["[", "{"],
  BracketRight: ["]", "}"],
  Backslash: ["\\", "|"],
  Backquote: ["`", "~"],
  Space: [" ", " "],
};
const DIGIT_SHIFTED = ")!@#$%^&*(";

export function usKeyChar(code: string, shift: boolean): string | null {
  const letter = code.match(/^Key([A-Z])$/);
  if (letter) return shift ? letter[1] : letter[1].toLowerCase();
  const digit = code.match(/^(?:Digit|Numpad)([0-9])$/);
  if (digit) return shift && code.startsWith("Digit") ? DIGIT_SHIFTED[Number(digit[1])] : digit[1];
  const other = US_KEYS[code];
  return other ? other[shift ? 1 : 0] : null;
}

type Detector = {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
};

export function Scanner() {
  const router = useRouter();
  const t = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"idle" | "running" | "unsupported" | "denied">("idle");
  const [manual, setManual] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  async function start() {
    const Ctor = (window as unknown as { BarcodeDetector?: new (o: object) => Detector })
      .BarcodeDetector;
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setState("running");

      const detector = new Ctor({ formats: ["qr_code", "code_128"] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const found = await detector.detect(videoRef.current);
          if (found.length > 0) {
            stop();
            router.push(`/s/${encodeURIComponent(codeFromScan(found[0].rawValue))}`);
            return;
          }
        } catch {
          // A frame that can't be decoded is normal; keep looking.
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setState("denied");
    }
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-md border bg-muted">
        <video
          ref={videoRef}
          playsInline
          muted
          className={state === "running" ? "aspect-square w-full object-cover" : "hidden"}
        />
        {state !== "running" && (
          <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">
              {state === "unsupported"
                ? t("misc.scan.unsupported")
                : state === "denied"
                  ? t("misc.scan.denied")
                  : t("misc.scan.point")}
            </p>
            {state !== "unsupported" && <Button onClick={start}>{t("misc.scan.start")}</Button>}
          </div>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) router.push(`/s/${encodeURIComponent(codeFromScan(manual))}`);
        }}
      >
        <Input
          ref={inputRef}
          // Ready for a USB scanner the moment the page opens.
          autoFocus
          dir="ltr"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          onKeyDown={(e) => {
            // Whatever the keyboard layout, take the key's Latin character —
            // IDs and label links are Latin, and Persian layouts garble them.
            if (e.ctrlKey || e.altKey || e.metaKey || e.nativeEvent.isComposing) return;
            const ch = usKeyChar(e.nativeEvent.code, e.shiftKey);
            if (ch === null || ch === e.key) return;
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart ?? manual.length;
            const end = el.selectionEnd ?? manual.length;
            const next = manual.slice(0, start) + ch + manual.slice(end);
            setManual(next);
            requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1));
          }}
          placeholder={t("misc.scan.placeholder")}
          className="font-mono"
        />
        <Button type="submit" variant="outline">
          {t("misc.scan.open")}
        </Button>
      </form>
    </div>
  );
}
