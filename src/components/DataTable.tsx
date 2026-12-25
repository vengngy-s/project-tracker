import { clsx } from 'clsx';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, Select } from './ui';

export interface Col<T> { key: string; header: string; render: (row: T) => ReactNode; sort?: (row: T) => string | number | null; className?: string }

export function DataTable<T extends { $id: string }>({ rows, columns, initialSort, onOpen, empty }: {
  rows: T[]; columns: Col<T>[]; initialSort: { key: string; desc?: boolean }; onOpen: (row: T) => void; empty: ReactNode;
}) {
  const [sort, setSort] = useState({ desc: false, ...initialSort });
  const [size, setSize] = useState(25);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  useEffect(() => { if (page >= pages) setPage(pages - 1); }, [page, pages]);

  const by = columns.find((c) => c.key === sort.key)?.sort;
  const sorted = by ? [...rows].sort((a, b) => {
    const x = by(a), y = by(b);
    // Blanks always go last.
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    const n = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return sort.desc ? -n : n;
  }) : rows;
  const start = page * size;

  return (
    <Card className="overflow-hidden">
      {!rows.length ? empty : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/60 text-xs text-muted-fg">
                <tr>{columns.map((c) => {
                  const on = sort.key === c.key;
                  const Arrow = sort.desc ? ArrowDown : ArrowUp;
                  return (
                    <th key={c.key} scope="col" aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : undefined} className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {c.sort ? <button className="inline-flex items-center gap-1 hover:text-fg" onClick={() => { setSort({ key: c.key, desc: on ? !sort.desc : false }); setPage(0); }}>
                        {c.header}{on && <Arrow className="size-3" />}</button> : c.header}
                    </th>
                  );
                })}</tr>
              </thead>
              <tbody className="divide-y">
                {sorted.slice(start, start + size).map((r) => (
                  <tr key={r.$id} onClick={() => onOpen(r)} className="cursor-pointer hover:bg-muted/50">
                    {columns.map((c, i) => (
                      <td key={c.key} className={clsx('px-3 py-2.5 align-top', c.className ?? 'whitespace-nowrap')}>
                        {i === 0 ? <button className="text-left font-medium text-primary hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{c.render(r)}</button> : c.render(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-muted-fg">
            <span className="tabular-nums">{start + 1}–{Math.min(start + size, rows.length)} of {rows.length.toLocaleString()}</span>
            <div className="flex items-center gap-2">
              <Select aria-label="Rows per page" className="w-auto" value={size} onChange={(e) => { setSize(+e.target.value); setPage(0); }}
                options={[25, 50, 100].map((n) => ({ value: String(n), label: `${n} rows` }))} />
              <Button variant="outline" aria-label="Previous page" className="px-2" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
              <Button variant="outline" aria-label="Next page" className="px-2" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
