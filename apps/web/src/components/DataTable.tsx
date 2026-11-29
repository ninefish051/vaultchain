"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search, X } from "lucide-react";
import { Select } from "./Select";

/**
 * Reusable list table for CRUD pages: column config, sorting, search + filter toolbar,
 * a slot for actions (e.g. "New"), and pagination with a page-size picker.
 *
 *   <DataTable
 *     rows={orders}
 *     rowKey={(o) => o.orderId}
 *     columns={[
 *       { key: "id", title: "Order", render: (o) => <Link …>{short(o.orderId)}</Link> },
 *       { key: "price", title: "Price", align: "right", render: (o) => usd(o.priceUsd), sort: (a, b) => a.priceUsd - b.priceUsd },
 *       { key: "actions", title: "", fixed: "right", render: (o) => <button …>Edit</button> },
 *     ]}
 *     search={{ placeholder: "Search…", text: (o) => [o.orderId, o.buyer] }}
 *     filters={[{ key: "status", label: "Status", value: (o) => o.status }]}
 *     actions={<button className="btn-gold">New</button>}
 *   />
 *
 * Paging, sorting and filtering run in the browser on `rows`. For data paged by the server, pass
 * `remote` (the current page, the total and onChange) and give `rows` for that page only; search,
 * filters and sorting are then up to the caller.
 */

export type Column<T> = {
  key: string;
  title: ReactNode;
  render: (row: T, index: number) => ReactNode;
  /** Comparator; makes the header clickable (ascending → descending → off). */
  sort?: (a: T, b: T) => number;
  align?: "left" | "right" | "center";
  /** CSS width, e.g. "8rem" or 120. */
  width?: string | number;
  /** Allow the cell to wrap (cells stay on one line by default). */
  wrap?: boolean;
  /** Keep the column in view when the table scrolls sideways (e.g. the actions column on the right). */
  fixed?: "left" | "right";
  className?: string;
};

export type Filter<T> = {
  key: string;
  /** Shown as "All {label}" when nothing is picked, e.g. "statuses". */
  label: string;
  value: (row: T) => string;
  /** Defaults to the distinct values found in the rows, sorted. */
  options?: { value: string; label: string }[];
};

type Remote = { page: number; pageSize: number; total: number; onChange: (page: number, pageSize: number) => void };

type Props<T> = {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  search?: { placeholder?: string; text: (row: T) => (string | number | undefined | null)[] };
  filters?: Filter<T>[];
  /** Right side of the toolbar: buttons such as "New" or "Export". */
  actions?: ReactNode;
  /** Shown above the table, under the toolbar (e.g. an error). */
  notice?: ReactNode;
  pageSize?: number;
  pageSizeOptions?: number[];
  loading?: boolean;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  /** Initial sort, e.g. { key: "created", dir: "desc" }. */
  defaultSort?: { key: string; dir: "asc" | "desc" };
  remote?: Remote;
};

const alignClass = { left: "text-left", right: "text-right", center: "text-center" } as const;

// Pinned cells need opaque backgrounds that match the translucent ones of the rest of the row
// (ink-700/50 header and ink-700/30 hover, both over the ink-800 panel), or scrolled content shows through.
const PIN_BG = { head: "bg-[#18181a]", body: "bg-ink-800 group-hover:bg-[#161618]" } as const;
const PIN_SHADOW = { left: "shadow-[8px_0_10px_-8px_rgba(0,0,0,0.7)]", right: "shadow-[-8px_0_10px_-8px_rgba(0,0,0,0.7)]" } as const;

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  search,
  filters = [],
  actions,
  notice,
  pageSize: initialPageSize = 20,
  pageSizeOptions = [10, 20, 50, 100],
  loading,
  empty = "No data",
  onRowClick,
  defaultSort,
  remote,
}: Props<T>) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | undefined>(defaultSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  // Which sides have hidden content, so pinned columns show a shadow only when something is under them.
  const scroller = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setHidden((h) => (h.left === left && h.right === right ? h : { left, right }));
  }, []);
  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);

  // filter → search → sort (local mode only)
  const filtered = useMemo(() => {
    if (remote) return rows;
    let out = rows.filter((r) => filters.every((f) => !picked[f.key] || f.value(r) === picked[f.key]));
    const text = q.trim().toLowerCase();
    if (search && text) out = out.filter((r) => search.text(r).some((v) => v !== undefined && v !== null && String(v).toLowerCase().includes(text)));
    const col = sort && columns.find((c) => c.key === sort.key);
    if (col?.sort) {
      const cmp = col.sort;
      out = [...out].sort((a, b) => (sort!.dir === "asc" ? cmp(a, b) : cmp(b, a)));
    }
    return out;
  }, [rows, filters, picked, q, search, sort, columns, remote]);

  const total = remote ? remote.total : filtered.length;
  const size = remote ? remote.pageSize : pageSize;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(remote ? remote.page : page, pages);
  const shown = remote ? rows : filtered.slice((current - 1) * size, current * size);

  // back to page 1 whenever the result set changes shape
  useEffect(() => {
    if (!remote) setPage(1);
  }, [q, picked, sort, pageSize, remote]);

  const go = (p: number, s = size) => (remote ? remote.onChange(p, s) : (setPage(p), setPageSize(s)));
  const filterOptions = (f: Filter<T>) => f.options ?? [...new Set(rows.map(f.value))].sort().map((v) => ({ value: v, label: v }));
  const anyFilter = !!q || Object.values(picked).some(Boolean);
  const hasToolbar = !!search || filters.length > 0 || !!actions;

  /** Classes for a pinned header or body cell. */
  function pin(c: Column<T>, part: "head" | "body") {
    if (!c.fixed) return "";
    const side = c.fixed;
    return `sticky ${side === "right" ? "right-0" : "left-0"} z-10 ${PIN_BG[part]} ${hidden[side] ? PIN_SHADOW[side] : ""}`;
  }

  function toggleSort(key: string) {
    setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : undefined));
  }

  return (
    <div>
      {hasToolbar && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {search && (
            <label className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
              <input className="input pl-9 pr-8" placeholder={search.placeholder ?? "Search…"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
              {q && (
                <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white" onClick={() => setQ("")} aria-label="Clear search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>
          )}
          {filters.map((f) => (
            <Select
              key={f.key}
              className="w-full sm:w-48"
              aria-label={f.label}
              value={picked[f.key] ?? ""}
              onChange={(v) => setPicked((p) => ({ ...p, [f.key]: v }))}
              options={[{ value: "", label: `All ${f.label}` }, ...filterOptions(f)]}
            />
          ))}
          {anyFilter && !remote && (
            <button className="px-1 text-sm text-neutral-400 hover:text-white" onClick={() => { setQ(""); setPicked({}); }}>
              Reset
            </button>
          )}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {notice}

      <div className="panel overflow-hidden">
        <div ref={scroller} onScroll={measure} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-ink-700/50 text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                {columns.map((c) => {
                  const dir = sort?.key === c.key ? sort.dir : undefined;
                  return (
                    <th
                      key={c.key}
                      style={{ width: c.width }}
                      aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}
                      className={`whitespace-nowrap px-4 py-3 font-medium ${alignClass[c.align ?? "left"]} ${pin(c, "head")}`}
                    >
                      {c.sort && !remote ? (
                        <button className={`inline-flex items-center gap-1 uppercase hover:text-neutral-200 ${dir ? "text-gold" : ""}`} onClick={() => toggleSort(c.key)}>
                          {c.title}
                          {dir === "asc" ? <ArrowUp className="h-3 w-3" /> : dir === "desc" ? <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-50" />}
                        </button>
                      ) : (
                        c.title
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className={loading ? "opacity-50" : ""}>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-14 text-center text-neutral-500">
                    {loading ? "Loading…" : anyFilter ? "Nothing matches the search or filters" : empty}
                  </td>
                </tr>
              ) : (
                shown.map((r, i) => (
                  <tr
                    key={rowKey(r)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    className={`group border-t border-ink-700 align-top hover:bg-ink-700/30 ${onRowClick ? "cursor-pointer" : ""}`}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={`px-4 py-2.5 ${c.wrap ? "" : "whitespace-nowrap"} ${alignClass[c.align ?? "left"]} ${pin(c, "body")} ${c.className ?? ""}`}>
                        {c.render(r, (current - 1) * size + i)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager total={total} page={current} pages={pages} pageSize={size} pageSizeOptions={pageSizeOptions} onChange={go} />
      </div>
    </div>
  );
}

/** "Total N · ‹ 1 2 … 9 › · 20 / page". Always shown so the total is visible. */
function Pager({ total, page, pages, pageSize, pageSizeOptions, onChange }: {
  total: number; page: number; pages: number; pageSize: number; pageSizeOptions: number[];
  onChange: (page: number, pageSize: number) => void;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700 px-4 py-3 text-sm">
      <span className="text-neutral-500">{total === 0 ? "0 items" : `${from}–${to} of ${total}`}</span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <PageButton disabled={page <= 1} onClick={() => onChange(page - 1, pageSize)} label="Previous page"><ChevronLeft className="h-4 w-4" /></PageButton>
          {pageList(page, pages).map((p, i) =>
            p === "…" ? (
              <span key={`gap${i}`} className="px-1 text-neutral-600">…</span>
            ) : (
              <PageButton key={p} active={p === page} onClick={() => onChange(p, pageSize)} label={`Page ${p}`}>{p}</PageButton>
            ),
          )}
          <PageButton disabled={page >= pages} onClick={() => onChange(page + 1, pageSize)} label="Next page"><ChevronRight className="h-4 w-4" /></PageButton>
        </div>
        <Select
          className="w-32"
          aria-label="Rows per page"
          value={String(pageSize)}
          onChange={(v) => onChange(1, Number(v))}
          options={pageSizeOptions.map((n) => ({ value: String(n), label: `${n} / page` }))}
        />
      </div>
    </div>
  );
}

function PageButton({ children, onClick, disabled, active, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean; label: string }) {
  return (
    <button
      aria-label={label}
      aria-current={active ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 tabular-nums transition disabled:cursor-not-allowed disabled:opacity-30 ${
        active ? "border border-gold text-gold" : "text-neutral-400 hover:bg-ink-700 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

/** 1 … 4 5 [6] 7 8 … 20 */
function pageList(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, page - 2);
  const end = Math.min(pages - 1, page + 2);
  if (start > 2) out.push("…");
  for (let p = start; p <= end; p++) out.push(p);
  if (end < pages - 1) out.push("…");
  out.push(pages);
  return out;
}
