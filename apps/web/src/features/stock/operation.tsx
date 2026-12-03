import { useContext, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ModuleSessionContext } from '@/app/ModuleProviders';
import { EmptyState } from '@/components/ui';
import { stockControllerLots } from '@/lib/api-client';
import { ApiError } from '@/lib/api-client/custom-fetch';
import { clinicLabel } from '@/lib/dev-session';
import { findItem, itemCatalogQuery, normalizeCode } from './item-catalog';

export const inputClass = 'min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-body';
export const submitClass =
  'min-h-11 rounded-lg bg-brand-primary px-4 py-2 font-semibold text-on-brand disabled:opacity-50';

export function OperationClinic({ children }: { children: (id: string) => ReactNode }) {
  const session = useContext(ModuleSessionContext);
  const clinics = session?.clinics ?? [];
  const [selected, setSelected] = useState('');
  const clinicId = clinics.includes(selected) ? selected : clinics[0];
  if (!session?.permissions.includes('stock:withdraw') || !clinicId) {
    return <EmptyState title="Operação indisponível" description="Selecione uma clínica autorizada na sua sessão." />;
  }
  return (
    <>
      {clinics.length > 1 && (
        <label className="mb-4 block max-w-md text-sm font-medium">
          Clínica
          <select className={inputClass} value={clinicId} onChange={(event) => setSelected(event.target.value)}>
            {clinics.map((clinic) => (
              <option key={clinic} value={clinic}>
                {clinicLabel(clinic)}
              </option>
            ))}
          </select>
        </label>
      )}
      {children(clinicId)}
    </>
  );
}

/**
 * Layout das operações (Saídas e Devolução): campos à esquerda e o resumo do insumo à direita, em telas largas; no
 * celular, campos, resumo e por fim o botão de confirmar, para conferir o resumo antes de confirmar.
 */
export function OperationLayout({
  onSubmit,
  busy,
  fields,
  summary,
  actions,
}: {
  onSubmit: (event: FormEvent) => void;
  busy: boolean;
  fields: ReactNode;
  summary: ReactNode;
  actions: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-xl border border-line bg-surface p-5">
        {fields}
      </fieldset>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">{summary}</div>
      <div className="space-y-3 lg:col-start-1">{actions}</div>
    </form>
  );
}

export function validQuantity(value: string) {
  return /^\d+(\.\d{1,3})?$/.test(value) && /[1-9]/.test(value);
}

/**
 * O insumo com o código digitado, tirado da lista de insumos da clínica (uma consulta só para a tela inteira, e não
 * uma por letra digitada). `data` é nulo enquanto o código não corresponde a nenhum insumo cadastrado.
 */
export function useOperationItem(clinicId: string, rawCode: string) {
  const code = normalizeCode(rawCode);
  return useQuery({ ...itemCatalogQuery(clinicId), select: (items) => (code ? findItem(items, code) : null) });
}

/**
 * Lotes do insumo em ordem FEFO. Com `includeEmpty`, vêm também os lotes zerados (a devolução volta ao lote original).
 */
export function useOperationLots(
  clinicId: string,
  itemId?: string,
  { includeEmpty = false }: { includeEmpty?: boolean } = {},
) {
  return useQuery({
    queryKey: ['stock', 'operation-lots', clinicId, itemId, includeEmpty],
    enabled: Boolean(itemId),
    retry: false,
    queryFn: async ({ signal }) =>
      (await stockControllerLots(clinicId, itemId!, includeEmpty ? { includeEmpty: 'true' } : undefined, { signal }))
        .data.data,
  });
}

/**
 * Nome e unidade do insumo identificado, logo abaixo do campo do código, só no celular: em telas largas o resumo ao
 * lado já mostra o insumo. Carregamento, erro e código não cadastrado aparecem no próprio campo (ItemCodeField).
 */
export function OperationItemStatus({ query }: { query: ReturnType<typeof useOperationItem> }) {
  return query.data ? (
    <p role="status" className="text-sm lg:hidden">
      {query.data.name} · {query.data.unit}
    </p>
  ) : null;
}

export function operationError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 501) return 'Esta operação ainda não está disponível na API.';
    if (error.status === 403) return 'Sem permissão para operar nesta clínica.';
    if (error.status === 401) return 'Sessão expirada. Entre novamente.';
    const problem = error.problem as { detail?: string } | undefined;
    if (typeof problem?.detail === 'string') return problem.detail;
  }
  return 'Não foi possível confirmar a operação. Confira o estado antes de repetir.';
}

// Uma tentativa repetida com os mesmos dados conserva a chave de idempotência.
export function useStockOperation<T, R = unknown>(clinicId: string, send: (body: T, key: string) => Promise<R>) {
  const client = useQueryClient();
  const attempt = useRef<{ body: string; key: string } | null>(null);
  return useMutation({
    retry: false,
    mutationFn: (body: T) => {
      const serialized = JSON.stringify(body);
      if (attempt.current?.body !== serialized) {
        attempt.current = { body: serialized, key: crypto.randomUUID() };
      }
      return send(body, attempt.current.key);
    },
    onSuccess: async () => {
      attempt.current = null;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['stock'] }),
        client.invalidateQueries({ queryKey: ['movements'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
        client.invalidateQueries({ queryKey: ['registrations', clinicId] }),
        client.invalidateQueries({ queryKey: ['receipt-notes', clinicId] }),
      ]);
    },
  });
}
