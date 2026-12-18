"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Open sheets, oldest first. Sheets can stack (title → actor → title): only the top one
// answers Escape, and the page behind stays locked until the last one closes.
const openSheets: symbol[] = [];
let unlockedOverflow = ["", ""];

/**
 * Bottom sheet on phones, centred dialog from `sm` up. The body scrolls; the optional footer
 * stays pinned above the home indicator so primary actions are always reachable.
 */
export default function Sheet({
  label,
  onClose,
  footer,
  className = "sm:max-w-md",
  children,
}: {
  label: string;
  onClose: () => void;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const self = Symbol();
    // iOS Safari only honours scroll lock when it's on <html> as well as <body>.
    const html = document.documentElement.style;
    const body = document.body.style;
    if (openSheets.length === 0) {
      unlockedOverflow = [html.overflow, body.overflow];
      html.overflow = body.overflow = "hidden";
    }
    openSheets.push(self);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openSheets.at(-1) === self) {
        e.stopImmediatePropagation(); // the sheet below becomes the top one; don't close it too
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      openSheets.splice(openSheets.indexOf(self), 1);
      if (openSheets.length === 0) [html.overflow, body.overflow] = unlockedOverflow;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`sheet-in flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line bg-panel shadow-2xl sm:max-h-[88dvh] sm:rounded-2xl ${className}`}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden />
        <div className={`overflow-y-auto overscroll-contain px-5 pt-3 sm:pt-5 ${footer ? "pb-4" : "pb-safe-5"}`}>
          {children}
        </div>
        {footer && <div className="shrink-0 border-t border-line px-5 pt-3 pb-safe-3">{footer}</div>}
      </div>
    </div>
  );
}
