import type { CreateItemDto } from '@/lib/api-client/models';
import type { ItemDetail } from './api';

/** Valores do formulário de insumo, como o usuário digita (números ainda em texto). */
export interface ItemFormValues {
  name: string;
  categoryId: string;
  unit: string;
  estimatedLeadTimeDays: string;
  expiryAlertLeadDays: string;
  tracksLotAndExpiry: boolean;
  recordsTemperature: boolean;
  temperatureRange: string;
}

/** Valores iniciais: os do insumo em edição, ou os padrões do cadastro (reposição de 7 dias, alerta de 30). */
export function initialItemValues(item?: ItemDetail['item']): ItemFormValues {
  return {
    name: item?.name ?? '',
    categoryId: item?.categoryId ?? '',
    unit: item?.unit ?? '',
    estimatedLeadTimeDays: String(item?.estimatedLeadTimeDays ?? 7),
    expiryAlertLeadDays: String(item?.expiryAlertLeadDays ?? 30),
    tracksLotAndExpiry: item?.tracksLotAndExpiry ?? true,
    recordsTemperature: item?.recordsTemperature ?? false,
    temperatureRange: item?.temperatureRange ?? '',
  };
}

const isWholeDays = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value));

/** Erros por campo, na ordem do formulário (o primeiro recebe o foco). Vazio quando está tudo certo. */
export function validateItemForm(values: ItemFormValues, categoryIds: string[]): Record<string, string> {
  const invalid: Record<string, string> = {};
  if (!values.name.trim()) invalid.name = 'Informe o nome do insumo.';
  if (!categoryIds.includes(values.categoryId)) invalid.categoryId = 'Selecione uma categoria da clínica.';
  if (!values.unit) invalid.unit = 'Selecione a unidade de medida.';
  if (!isWholeDays(values.estimatedLeadTimeDays)) {
    invalid.estimatedLeadTimeDays = 'Informe um número inteiro de dias, a partir de zero.';
  }
  if (values.tracksLotAndExpiry && !isWholeDays(values.expiryAlertLeadDays)) {
    invalid.expiryAlertLeadDays = 'Informe um número inteiro de dias, a partir de zero.';
  }
  if (values.recordsTemperature && !values.temperatureRange.trim()) {
    invalid.temperatureRange = 'Informe a temperatura de armazenamento.';
  }
  return invalid;
}

/** Corpo de E-02/E-04. Sem controle de validade, a antecedência de alerta vai zerada; a temperatura só vai quando é registrada. */
export function toItemPayload(values: ItemFormValues): CreateItemDto {
  return {
    name: values.name.trim(),
    categoryId: values.categoryId,
    unit: values.unit,
    tracksLotAndExpiry: values.tracksLotAndExpiry,
    estimatedLeadTimeDays: Number(values.estimatedLeadTimeDays),
    expiryAlertLeadDays: values.tracksLotAndExpiry ? Number(values.expiryAlertLeadDays) : 0,
    recordsTemperature: values.recordsTemperature,
    ...(values.recordsTemperature ? { temperatureRange: values.temperatureRange.trim() } : {}),
  };
}
