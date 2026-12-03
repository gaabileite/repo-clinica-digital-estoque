import { useState, type FormEvent } from 'react';
import { ErrorState, PageHeader } from '@/components/ui';
import {
  inputClass,
  submitClass,
  OperationClinic,
  OperationItemStatus,
  OperationLayout,
  operationError,
  useOperationItem,
  useOperationLots,
  validQuantity,
} from '@/features/stock/operation';
import { ItemCodeField } from '@/features/stock/item-code-field';
import { amount, ItemSummary } from '@/features/stock/item-summary';
import type { AvailabilityDto, WithdrawalDto } from '@/lib/api-client/models';
import { useAvailability, useWithdrawal } from './api';
import { UndoWithdrawal } from './UndoWithdrawal';
import { buildWithdrawalBody, canSubmitWithdrawal, requirementsOf, type WithdrawalKind } from './withdrawal-form';

export function WithdrawalsPage() {
  return (
    <>
      <PageHeader title="Saídas" />
      <OperationClinic>{(clinicId) => <WithdrawalForm key={clinicId} clinicId={clinicId} />}</OperationClinic>
    </>
  );
}

function WithdrawalForm({ clinicId }: { clinicId: string }) {
  const [code, setCode] = useState('');
  const [quantity, setQuantity] = useState('');
  const [kind, setKind] = useState<WithdrawalKind>('consumption');
  const [lotId, setLotId] = useState('');
  const [recipient, setRecipient] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [lastWithdrawal, setLastWithdrawal] = useState<WithdrawalDto>();
  const item = useOperationItem(clinicId, code);
  const lots = useOperationLots(clinicId, item.data?.id);
  const availability = useAvailability(clinicId, item.data?.id, quantity, lotId);
  const mutation = useWithdrawal(clinicId);
  const needs = requirementsOf(kind);
  const preview = availability.data;
  const usableLots = lots.data?.filter((lot) => lot.usable) ?? [];
  const draft = { code, quantity, kind, lotId, recipient, reason };
  const canSubmit = canSubmitWithdrawal(draft, {
    itemActive: Boolean(item.data?.active),
    availabilityConfirmed: Boolean(preview?.available) && !availability.isFetching && !availability.isError,
    usableLotIds: usableLots.map((lot) => lot.id),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || !item.data || mutation.isPending) return;
    setNotice('');
    mutation.mutate(buildWithdrawalBody(draft, item.data.code), {
      onSuccess: (result) => {
        setLastWithdrawal(result);
        setNotice('Saída registrada com sucesso.');
        setQuantity('');
        setLotId('');
        setRecipient('');
        setReason('');
      },
    });
  }

  return (
    <>
      {lastWithdrawal && (
        <UndoWithdrawal key={lastWithdrawal.movements?.[0]?.id} clinicId={clinicId} withdrawal={lastWithdrawal} />
      )}
      <OperationLayout
        onSubmit={submit}
        busy={mutation.isPending}
        fields={
          <>
            <ItemCodeField
              clinicId={clinicId}
              value={code}
              required
              onChange={(value) => {
                setCode(value);
                setLotId('');
                setNotice('');
              }}
            />
            <OperationItemStatus query={item} />
            {item.data && !item.data.active && (
              <p role="alert" className="text-sm text-danger-text">
                Insumo inativo.
              </p>
            )}
            <label className="block text-sm font-medium">
              Quantidade
              <input
                className={inputClass}
                inputMode="decimal"
                value={quantity}
                required
                onChange={(event) => setQuantity(event.target.value.replace(',', '.'))}
              />
            </label>
            {quantity && !validQuantity(quantity) && (
              <p role="alert" className="text-sm text-danger-text">
                Informe quantidade positiva com até três casas decimais.
              </p>
            )}
            <label className="block text-sm font-medium">
              Tipo de saída
              <select
                className={inputClass}
                value={kind}
                onChange={(event) => setKind(event.target.value as WithdrawalKind)}
              >
                <option value="consumption">Consumo</option>
                <option value="damage-discard">Descarte por avaria</option>
                <option value="loan">Empréstimo</option>
                <option value="donation">Doação</option>
              </select>
            </label>
            {needs.recipient && (
              <label className="block text-sm font-medium">
                Destinatário
                <input
                  className={inputClass}
                  required
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                />
              </label>
            )}
            {needs.reason && (
              <label className="block text-sm font-medium">
                Motivo
                <input
                  className={inputClass}
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            )}
            {usableLots.length > 0 && (
              <label className="block text-sm font-medium">
                Lote
                <select className={inputClass} value={lotId} onChange={(event) => setLotId(event.target.value)}>
                  <option value="">Automático (FEFO)</option>
                  {usableLots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.lotCode} — {lot.expiresOn ?? 'sem validade'} ({lot.quantity})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {preview?.warnings?.map((warning) => (
              <p key={warning.code} role="alert" className="text-sm text-warning-text">
                {warning.message}
              </p>
            ))}
          </>
        }
        summary={
          <ItemSummary item={item.data} lots={lots}>
            <WithdrawalPreview
              query={availability}
              unit={item.data?.unit ?? ''}
              ready={validQuantity(quantity)}
              chosenLot={usableLots.find((lot) => lot.id === lotId)?.lotCode}
            />
          </ItemSummary>
        }
        actions={
          <>
            {mutation.isError && <ErrorState title="Saída não confirmada" message={operationError(mutation.error)} />}
            {notice && (
              <p role="status" className="text-success-text">
                {notice}
              </p>
            )}
            <button className={submitClass} type="submit" disabled={!canSubmit || mutation.isPending}>
              {mutation.isPending ? 'Registrando...' : 'Confirmar saída'}
            </button>
          </>
        }
      />
    </>
  );
}

/**
 * Prévia da E-14 no resumo do insumo: se o saldo utilizável cobre a quantidade e de quais lotes a saída sai (pela
 * FEFO, ou do lote escolhido). Sem quantidade válida, só diz o que vai aparecer.
 */
function WithdrawalPreview({
  query,
  unit,
  ready,
  chosenLot,
}: {
  query: { data?: AvailabilityDto; isFetching: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  unit: string;
  ready: boolean;
  chosenLot?: string;
}) {
  const preview = query.data;
  return (
    <div className="space-y-2 border-t border-line pt-4" role="status">
      <h3 className="font-semibold text-heading">Nesta saída</h3>
      {!ready ? (
        <p className="text-muted">Informe a quantidade para ver de quais lotes a saída sai.</p>
      ) : query.isFetching ? (
        <p className="text-muted">Calculando...</p>
      ) : query.isError ? (
        <p className="text-danger-text">
          {operationError(query.error)}{' '}
          <button type="button" className="underline" onClick={() => void query.refetch()}>
            Tentar novamente
          </button>
        </p>
      ) : !preview ? null : !preview.available ? (
        <p className="text-danger-text">
          Saldo insuficiente: faltam {amount(preview.shortfall)} {unit}.
        </p>
      ) : chosenLot ? (
        <p>
          Sai {amount(preview.requestedQuantity)} {unit} do lote <strong className="text-heading">{chosenLot}</strong>.
        </p>
      ) : (
        <table className="w-full text-left">
          <thead className="text-xs text-muted">
            <tr>
              <th scope="col" className="pb-1 font-medium">
                Sai do lote
              </th>
              <th scope="col" className="pb-1 text-right font-medium">
                Quantidade
              </th>
            </tr>
          </thead>
          <tbody>
            {preview.allocations.map((allocation) => (
              <tr key={allocation.lotId} className="border-t border-line">
                <td className="py-1.5 font-medium text-heading">{allocation.lotCode}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {amount(allocation.quantity)} {unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
