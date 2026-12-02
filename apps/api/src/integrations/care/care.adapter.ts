export const CARE_ADAPTER = Symbol('CARE_ADAPTER');

/** Um procedimento clínico do catálogo do Atendimento. */
export interface CareProcedure {
  id: string;
  clinicId: string;
  name: string;
}

/** Uma vez em que um procedimento foi feito num paciente. */
export interface CareProcedureExecution {
  id: string;
  clinicId: string;
  procedureId: string;
  status: 'completed' | 'cancelled';
  /** Instante ISO 8601 (UTC). */
  occurredAt: string;
}

export interface CareAdapter {
  /** D-08: catálogo de procedimentos de uma clínica (usado para ligar um pacote a um procedimento). */
  listProcedures(clinicId: string): Promise<CareProcedure[]>;

  /** D-09: uma execução, ou nulo quando o id não existe. */
  getProcedureExecution(executionId: string): Promise<CareProcedureExecution | null>;
}
