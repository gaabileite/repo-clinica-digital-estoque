import type { ReactNode } from 'react';
import type { CatalogItemDto, LotDto } from '@/lib/api-client/models';

export const amount = (value: string | number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(Number(value));

const civilDate = (iso: string | null) => {
  if (!iso) return 'Sem validade';
  const [year, month, day] = iso.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : iso;
};

const expiryNote: Partial<Record<LotDto['status'], [string, string]>> = {
  expiring: [' · a vencer', 'text-warning-text'],
  expired: [' · vencido', 'text-danger-text'],
};

/**
 * Resumo do insumo escolhido, na coluna ao lado do formulário de Saídas e Devolução: nome, código, unidade, saldo
 * utilizável e os lotes (o primeiro pela FEFO marcado). `children` acrescenta o que é da tela (em Saídas, de quais
 * lotes a saída sai). Sem insumo escolhido, um aviso ocupa o lugar, para a coluna não ficar em branco.
 */
export function ItemSummary({
  item,
  lots,
  children,
}: {
  item: CatalogItemDto | null | undefined;
  lots: { data?: LotDto[]; isPending: boolean; isError: boolean; refetch: () => unknown };
  children?: ReactNode;
}) {
  if (!item) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface-muted p-5 text-sm text-muted">
        Escolha um insumo para ver aqui o saldo e os lotes.
      </div>
    );
  }

  const usable = lots.data?.filter((lot) => lot.usable).reduce((sum, lot) => sum + Number(lot.quantity), 0);

  return (
    <section
      aria-label={`Resumo de ${item.name}`}
      className="space-y-4 rounded-xl border border-line bg-surface p-5 text-sm"
    >
      <header>
        <p className="text-xs font-semibold tracking-wide text-muted">{item.code}</p>
        <h2 className="text-lg font-bold text-heading">{item.name}</h2>
        {!item.active && (
          <span className="mt-1 inline-flex rounded-full border border-danger-line bg-danger-subtle px-2 py-0.5 text-xs font-semibold text-danger-text">
            Inativo
          </span>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-muted">Unidade</dt>
          <dd className="font-semibold text-heading">{item.unit}</dd>
        </div>
        <div>
          <dt className="text-muted">Saldo utilizável</dt>
          <dd className="font-semibold text-heading">
            {usable === undefined ? '—' : `${amount(usable)} ${item.unit}`}
          </dd>
        </div>
      </dl>

      <div>
        <h3 className="mb-2 font-semibold text-heading">Lotes</h3>
        {lots.isPending ? (
          <p className="text-muted">Carregando lotes...</p>
        ) : lots.isError ? (
          <p className="text-danger-text">
            Não foi possível carregar os lotes.{' '}
            <button type="button" className="underline" onClick={() => void lots.refetch()}>
              Tentar novamente
            </button>
          </p>
        ) : !lots.data?.length ? (
          <p className="text-muted">Nenhum lote registrado.</p>
        ) : (
          <table className="w-full text-left">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="pb-1 font-medium">
                  Lote
                </th>
                <th scope="col" className="pb-1 font-medium">
                  Validade
                </th>
                <th scope="col" className="pb-1 text-right font-medium">
                  Saldo
                </th>
              </tr>
            </thead>
            <tbody>
              {lots.data.map((lot) => {
                const [note, noteClass] = expiryNote[lot.status] ?? ['', ''];
                return (
                  <tr key={lot.id} className="border-t border-line">
                    <td className="py-1.5 pr-2 font-medium text-heading">
                      {lot.lotCode}
                      {lot.suggested && <span className="ml-1 text-xs font-normal text-muted">(FEFO)</span>}
                    </td>
                    <td className={`py-1.5 pr-2 ${noteClass}`}>
                      {civilDate(lot.expiresOn)}
                      {note}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{amount(lot.quantity)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {children}
    </section>
  );
}
