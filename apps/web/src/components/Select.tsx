"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  /** Second line in the list (not shown in the closed trigger). */
  sub?: string;
  /** Small thumbnail, e.g. a card image. */
  image?: string;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  id?: string;
  "aria-label"?: string;
  /** Show a filter box. Defaults to on for lists longer than 8. */
  searchable?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
};

/**
 * The one dropdown used across the app: styled trigger, dark popover list, check on the selected item,
 * optional thumbnails and search, full keyboard support (arrows, Home/End, Enter, Esc, type to jump).
 */
export function Select({ value, onChange, options, placeholder = "Select…", className = "", id, searchable, icon, disabled, ...rest }: Props) {
  const autoId = useId();
  const listId = `${id ?? autoId}-list`;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const typed = useRef({ text: "", at: 0 });

  const withSearch = searchable ?? options.length > 8;
  const selected = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, query]);

  function openList() {
    if (disabled) return;
    const r = root.current?.getBoundingClientRect();
    if (r) setUp(window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom);
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }
  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) button.current?.focus();
  }
  function choose(o: SelectOption | undefined) {
    if (!o) return;
    onChange(o.value);
    close();
  }

  // close on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // keep the active item in view
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => Math.min(shown.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(shown.length - 1);
        break;
      case "Enter":
        e.preventDefault();
        choose(shown[active]);
        break;
      case "Escape":
        e.preventDefault();
        close();
        break;
      case "Tab":
        close(false);
        break;
      default:
        // type to jump (only when there is no search box taking the keys)
        if (!withSearch && e.key.length === 1) {
          const now = Date.now();
          typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
          const i = shown.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
          if (i >= 0) setActive(i);
        }
    }
  }

  return (
    <div ref={root} className={`relative ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={button}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={rest["aria-label"]}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : openList())}
        className={`flex w-full items-center gap-2 rounded-xl border bg-ink-900 py-2.5 pl-3 pr-3 text-left text-base transition sm:text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
          open ? "border-gold" : "border-ink-500 hover:border-ink-500/80 hover:bg-ink-800"
        }`}
      >
        {icon && <span className="shrink-0 text-neutral-400">{icon}</span>}
        {selected?.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={selected.image} alt="" className="h-6 w-[18px] shrink-0 rounded-sm object-contain" />
        )}
        <span className={`min-w-0 flex-1 truncate ${selected ? "text-neutral-100" : "text-neutral-500"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={`ml-1 h-4 w-4 shrink-0 text-neutral-400 transition-transform ${open ? "rotate-180 text-gold" : ""}`} />
      </button>

      {open && (
        <div
          className={`absolute left-0 z-50 w-full min-w-[14rem] overflow-hidden rounded-xl border border-ink-500 bg-ink-800 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] ${
            up ? "bottom-full mb-1.5" : "top-full mt-1.5"
          }`}
        >
          {withSearch && (
            <div className="flex items-center gap-2 border-b border-ink-600 px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                placeholder="Search…"
                aria-label="Filter options"
                className="w-full bg-transparent text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
          )}
          <ul ref={list} id={listId} role="listbox" tabIndex={-1} className="max-h-72 overflow-auto p-1">
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-neutral-500">No matches</li>}
            {shown.map((o, i) => {
              const isSel = o.value === value;
              return (
                <li
                  key={o.value || "__empty"}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${
                    i === active ? "bg-ink-700" : ""
                  } ${isSel ? "text-gold" : "text-neutral-200"}`}
                >
                  {o.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={o.image} alt="" loading="lazy" className="h-8 w-6 shrink-0 rounded-sm object-contain" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.sub && <span className="block truncate text-xs text-neutral-500">{o.sub}</span>}
                  </span>
                  <Check className={`h-4 w-4 shrink-0 ${isSel ? "opacity-100" : "opacity-0"}`} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
