import type { ReactNode } from 'react';

/** Cabeçalho das telas: título, uma linha opcional de explicação logo abaixo e as ações à direita. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-line bg-surface p-6 shadow-xs sm:flex-row sm:items-center sm:p-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-heading sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-3xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
