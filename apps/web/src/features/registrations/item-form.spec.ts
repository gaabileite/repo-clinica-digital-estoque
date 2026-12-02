import { describe, expect, it } from 'vitest';
import { initialItemValues, toItemPayload, validateItemForm } from './item-form';

const filled = { ...initialItemValues(), name: ' Luva M ', categoryId: 'c1', unit: 'cx' };

describe('formulário de insumo', () => {
  it('novo insumo começa com reposição de 7 dias, alerta de 30 e controle de lote', () => {
    expect(initialItemValues()).toMatchObject({
      estimatedLeadTimeDays: '7',
      expiryAlertLeadDays: '30',
      tracksLotAndExpiry: true,
    });
  });

  it('aceita o formulário completo e aponta cada campo inválido, na ordem do formulário', () => {
    expect(validateItemForm(filled, ['c1'])).toEqual({});
    const invalid = validateItemForm(
      { ...filled, name: ' ', categoryId: 'inativa', unit: '', estimatedLeadTimeDays: '1.5', recordsTemperature: true },
      ['c1'],
    );
    expect(Object.keys(invalid)).toEqual(['name', 'categoryId', 'unit', 'estimatedLeadTimeDays', 'temperatureRange']);
  });

  it('só confere a antecedência de alerta quando o insumo controla validade', () => {
    expect(validateItemForm({ ...filled, expiryAlertLeadDays: 'x' }, ['c1'])).toHaveProperty('expiryAlertLeadDays');
    expect(validateItemForm({ ...filled, expiryAlertLeadDays: 'x', tracksLotAndExpiry: false }, ['c1'])).toEqual({});
  });

  it('o corpo zera o alerta sem controle de validade e só leva a temperatura quando é registrada', () => {
    expect(toItemPayload({ ...filled, tracksLotAndExpiry: false, temperatureRange: '2 a 8 °C' })).toEqual({
      name: 'Luva M',
      categoryId: 'c1',
      unit: 'cx',
      tracksLotAndExpiry: false,
      estimatedLeadTimeDays: 7,
      expiryAlertLeadDays: 0,
      recordsTemperature: false,
    });
    expect(toItemPayload({ ...filled, recordsTemperature: true, temperatureRange: ' 2 a 8 °C ' })).toMatchObject({
      temperatureRange: '2 a 8 °C',
    });
  });
});
