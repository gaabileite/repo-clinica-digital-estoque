import { Injectable } from '@nestjs/common';
import { MOCK_CLINIC_DENTISTRY_ID } from '../mock-ids';
import type { RequestsAdapter, SupplyRequest, SupplyRequestStatus } from './requests.adapter';

/** Requisições fixas. São devolvidas para qualquer clínica que pedir, com o id dessa clínica preenchido. */
const TEMPLATES: Array<Omit<SupplyRequest, 'clinicId'>> = [
  {
    id: 'mock-request-1',
    number: 'REQ-0001',
    requestedOn: '2026-10-28',
    status: 'open',
    items: [
      { itemId: 'mock-item-1', quantity: '20.000' },
      { itemId: 'mock-item-2', quantity: '5.000' },
    ],
  },
  {
    id: 'mock-request-2',
    number: 'REQ-0002',
    requestedOn: '2026-10-20',
    status: 'cancelled',
    items: [{ itemId: 'mock-item-1', quantity: '10.000' }],
  },
  {
    id: 'mock-request-3',
    number: 'REQ-0003',
    requestedOn: '2026-11-02',
    status: 'open',
    items: [{ itemId: 'mock-item-3', quantity: '8.000' }],
  },
];

const forClinic = (clinicId: string): SupplyRequest[] =>
  TEMPLATES.map((template) => ({ ...structuredClone(template), clinicId }));

/**
 * Módulo de Solicitações simulado. Responde as mesmas três requisições para qualquer clínica, para a tela de entradas
 * poder ser construída e testada em qualquer banco. Os ids de insumo são inventados: o módulo real usará ids reais.
 */
@Injectable()
export class MockRequestsAdapter implements RequestsAdapter {
  async listRequests(filter: { clinicId: string; status?: SupplyRequestStatus }) {
    return forClinic(filter.clinicId).filter((r) => filter.status === undefined || r.status === filter.status);
  }

  async getRequest(requestId: string) {
    // O id não diz a que clínica pertence, então a resposta leva a primeira clínica simulada.
    return forClinic(MOCK_CLINIC_DENTISTRY_ID).find((r) => r.id === requestId) ?? null;
  }
}
