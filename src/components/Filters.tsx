import { Search, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button, Input, Select, type Option } from './ui';

/** Filters live in the web address, so a filtered view can be bookmarked or shared. */
export function useFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>;
  const set = (k: K, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  const clear = () => setParams((p) => { keys.forEach((k) => p.delete(k)); return p; }, { replace: true });
  return { values, set, clear, any: keys.some((k) => values[k]) };
}
export interface FilterDef<K extends string> { key: K; label: string; options?: readonly Option[]; type?: 'search' | 'date' }

export function FilterBar<K extends string>({ filters, state }: { filters: FilterDef<K>[]; state: ReturnType<typeof useFilters<K>> }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-2">
      {filters.map((f) => f.type === 'search' ? (
        <div key={f.key} className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-fg" />
          <Input aria-label={f.label} placeholder={f.label} className="pl-9" value={state.values[f.key]} onChange={(e) => state.set(f.key, e.target.value)} />
        </div>
      ) : f.type === 'date' ? (
        <label key={f.key} className="flex items-center gap-1.5 whitespace-nowrap text-muted-fg">{f.label}
          <Input type="date" className="w-auto" value={state.values[f.key]} onChange={(e) => state.set(f.key, e.target.value)} /></label>
      ) : (
        <Select key={f.key} aria-label={f.label} empty={f.label} options={f.options ?? []} className="w-[calc(50%-0.25rem)] sm:w-44"
          value={state.values[f.key]} onChange={(e) => state.set(f.key, e.target.value)} />
      ))}
      {state.any && <Button variant="ghost" onClick={state.clear}><X className="size-4" />Clear</Button>}
    </div>
  );
}
export const toOptions = (rows: { $id: string; name: string }[]) => rows.map((r) => ({ value: r.$id, label: r.name }));
export const yearsOf = (rows: { year: number }[]) => [...new Set(rows.map((r) => r.year))].sort((a, b) => b - a).map(String);
