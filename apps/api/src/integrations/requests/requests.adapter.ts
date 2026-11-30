export const REQUESTS_ADAPTER = Symbol('REQUESTS_ADAPTER');

export type SupplyRequestStatus = 'open' | 'approved' | 'cancelled';

export interface SupplyRequestItem {
  /** As requisições referenciam os insumos pelo id (decisão D3 do contrato). */
  itemId: string;
  /** String decimal, como toda quantidade da API (ex.: "20.000"). */
  quantity: string;
}

/** Uma requisição de suprimento, com os campos mínimos de que o Estoque precisa (requisito RF-21). */
export interface SupplyRequest {
  id: string;
  number: string;
  clinicId: string;
  /** Data civil da requisição (AAAA-MM-DD). */
  requestedOn: string;
  status: SupplyRequestStatus;
  items: SupplyRequestItem[];
}

export interface RequestsAdapter {
  /** D-10: requisições de uma clínica, com filtro opcional por situação (o Estoque pede as 'open'). */
  listRequests(filter: { clinicId: string; status?: SupplyRequestStatus }): Promise<SupplyRequest[]>;

  /** D-11: uma requisição com os itens, ou nula quando o id não existe. */
  getRequest(requestId: string): Promise<SupplyRequest | null>;
}
