import { ReactNode, useEffect, useId, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

export type ModalVariant = "center" | "slideRight";

/** How long the panel takes to grow/shrink (keep in sync with the duration-300 class below). */
export const PANEL_RESIZE_MS = 300;

function ExpandIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

function CollapseIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** "slideRight" = panel slides in from the right (Skydark-style). Default "center". */
  variant?: ModalVariant;
  /** Optional action (e.g. Edit icon) shown in the header next to the title. */
  rightAction?: ReactNode;
  /** Optional smaller line shown under the title (e.g. date and meal). */
  subtitle?: ReactNode;
  /**
   * slideRight only. When set, the header's left button toggles between the normal
   * side panel and a full-width panel (instead of closing it), and a separate close
   * button appears on the right.
   */
  onToggleExpand?: () => void;
  /** Whether the panel is currently full width (used with onToggleExpand). */
  expanded?: boolean;
  /** "top" stacks the dialog above another open dialog (e.g. a picker or confirmation opened from a side panel). */
  layer?: "base" | "top";
}

export default function Modal({ open, onClose, title, children, variant = "center", rightAction, subtitle, onToggleExpand, expanded = false, layer = "base" }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Initial focus: keep a field that already took focus (autoFocus), otherwise
    // focus a [data-autofocus] field, otherwise the dialog itself. Stealing focus
    // from an autofocused text field made the on-screen keyboard flash and close.
    const timer = window.setTimeout(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (dialog.contains(document.activeElement) && document.activeElement !== dialog) return;
      const preferred = dialog.querySelector<HTMLElement>("[data-autofocus]");
      (preferred ?? dialog).focus();
    }, 0);
    const handleKey = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (!dialog || dialogs[dialogs.length - 1] !== dialog) return;
      if (e.key === "Escape") { e.preventDefault(); onCloseRef.current(); }
      if (e.key === "Tab") {
        const nodes = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter(el => !el.hidden && el.getAttribute("aria-hidden") !== "true");
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (!first) { e.preventDefault(); dialog.focus(); return; }
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      // The dialog stays in the page while its closing animation plays, so make sure
      // nothing inside it keeps focus (a focused text field keeps the on-screen
      // keyboard open). Then return focus to whatever opened the dialog, but never
      // to a field inside the dialog: an autoFocus field is already focused when
      // this effect runs, so `previous` can be that field.
      const dialog = dialogRef.current;
      const active = document.activeElement as HTMLElement | null;
      if (dialog && active && dialog.contains(active)) active.blur();
      if (previous && previous.isConnected && !(dialog && dialog.contains(previous))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);

  const isSlideRight = variant === "slideRight";
  const resizable = isSlideRight && !!onToggleExpand;
  const fullWidth = resizable && expanded;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`fixed inset-0 bg-black/30 ${layer === "top" ? "z-[60]" : "z-40"}`}
            onClick={onClose}
            aria-hidden
          />
          <div
            className={
              isSlideRight
                ? `fixed inset-0 ${layer === "top" ? "z-[70]" : "z-50"} flex justify-end pointer-events-none`
                : `fixed inset-0 ${layer === "top" ? "z-[70]" : "z-50"} flex items-center justify-center p-4 pb-[var(--sk-dialog-bottom)] pointer-events-none`
            }
          >
            <motion.div
              initial={isSlideRight ? { x: "100%" } : { opacity: 0, scale: 0.95 }}
              animate={isSlideRight ? { x: 0 } : { opacity: 1, scale: 1 }}
              exit={isSlideRight ? { x: "100%" } : { opacity: 0, scale: 0.95 }}
              transition={{ type: "tween", duration: 0.25, ease: "easeInOut" }}
              className={
                isSlideRight
                  ? `bg-white w-full flex flex-col h-[100dvh] overflow-hidden pointer-events-auto shadow-skydark-modal ${
                      resizable ? "transition-[max-width,border-radius] duration-300 ease-in-out" : ""
                    } ${fullWidth ? "max-w-full rounded-none" : "max-w-md sm:max-w-lg rounded-l-2xl"}`
                  : "bg-white rounded-modal shadow-skydark-modal max-w-lg w-full max-h-[calc(100dvh-1rem-var(--sk-dialog-bottom))] overflow-hidden flex flex-col pointer-events-auto"
              }
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              ref={dialogRef}
              tabIndex={-1}
            >
              <div className={`grid items-center gap-3 p-4 border-b border-gray-200 shrink-0 ${resizable ? "grid-cols-[1fr_auto_1fr]" : "grid-cols-[auto_1fr_auto]"}`}>
                {resizable ? (
                  <div className="flex justify-start">
                    <button
                      type="button"
                      onClick={onToggleExpand}
                      className="btn-icon -ml-1"
                      aria-label={expanded ? "Collapse panel" : "Expand panel"}
                      aria-pressed={expanded}
                    >
                      {expanded ? <CollapseIcon /> : <ExpandIcon />}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-icon -ml-1"
                    aria-label="Close"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                )}
                <div className={`min-w-0 text-center ${resizable ? "max-w-[50vw]" : ""}`}>
                  <h2 id={titleId} className={`text-lg font-semibold text-skydark-text ${resizable ? "truncate" : ""}`}>
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-sm text-skydark-text-secondary truncate">{subtitle}</p>
                  )}
                </div>
                {resizable ? (
                  <div className="flex items-center justify-end gap-2">
                    {rightAction ?? null}
                    <button type="button" onClick={onClose} className="btn-icon" aria-label="Close">
                      <XIcon />
                    </button>
                  </div>
                ) : (
                  <div className="w-11 flex justify-end">{rightAction ?? null}</div>
                )}
              </div>
              {/* A side panel runs to the bottom of the screen, so its content keeps clear of the system bar itself;
                  a centered dialog is already positioned above it. */}
              <div className={`p-4 ${isSlideRight ? "pb-[var(--sk-dialog-bottom)]" : ""} overflow-auto overscroll-contain flex-1 min-h-0`}>{children}</div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
