export const ORGANIZATION_ADAPTER = Symbol('ORGANIZATION_ADAPTER');

/** Uma clínica como o módulo de Organização a descreve. */
export interface OrgClinic {
  id: string;
  name: string;
  address: string;
  manager: string;
  active: boolean;
}

export interface OrganizationAdapter {
  /** D-06: todas as clínicas ativas da rede (usado pelo superuser). */
  listActiveClinics(): Promise<OrgClinic[]>;

  /** D-07: uma clínica (ativa ou não), ou nula quando o id não existe. */
  getClinic(clinicId: string): Promise<OrgClinic | null>;
}
