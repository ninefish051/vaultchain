"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Dialog for confirmations and small forms (row actions in tables, etc.).
 * Closes on Esc, the × button or a click on the backdrop (unless `busy`), and returns focus on close.
 *
 *   <Modal open={!!target} title="Take down listing" onClose={() => setTarget(undefined)}
 *          footer={<><button className="btn-ghost" …>Cancel</button><button className="btn-danger" …>Remove</button></>}>
 *     …form…
 *   </Modal>
 */
export function Modal({ open, title, children, footer, onClose, busy, width = "max-w-md" }: {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  /** Blocks closing while an action is in flight. */
  busy?: boolean;
  width?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // Latest values without re-running the open/close effect on every render.
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // focus the first field, or the panel itself
    requestAnimationFrame(() => (panel.current?.querySelector<HTMLElement>("input, textarea, select, button[data-autofocus]") ?? panel.current)?.focus());
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className={`relative flex max-h-[calc(100dvh-2rem)] w-full ${width} flex-col rounded-2xl border border-ink-500 bg-ink-800 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] focus:outline-none`}
      >
        <div className="flex items-center justify-between border-b border-ink-600 px-5 py-4">
          <div className="font-semibold">{title}</div>
          <button className="text-neutral-400 hover:text-white disabled:opacity-30" onClick={onClose} disabled={busy} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ink-600 px-5 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
