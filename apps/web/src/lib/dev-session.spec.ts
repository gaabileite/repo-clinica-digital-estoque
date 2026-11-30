import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clinicLabel,
  defaultDevSession,
  DEV_SESSION_KEY,
  readDevSession,
  saveDevSession,
  SEED_CLINICS,
} from './dev-session';

/** localStorage em memória: os testes do web rodam em ambiente node. */
function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('sessão de desenvolvimento', () => {
  beforeEach(() => vi.stubGlobal('localStorage', fakeStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('sem nada gravado, é o Administrador nas duas clínicas com dados do seed', () => {
    expect(readDevSession()).toEqual({
      userId: 'dev-admin',
      profile: 'admin',
      clinicIds: [SEED_CLINICS[0].id, SEED_CLINICS[1].id],
    });
  });

  it('usa a sessão gravada pelo seletor de perfil', () => {
    expect(saveDevSession(defaultDevSession('warehouse'))).toBe(true);
    expect(readDevSession()).toMatchObject({ userId: 'dev-warehouse', profile: 'warehouse' });
  });

  it.each([
    ['JSON inválido', '{'],
    ['perfil desconhecido', JSON.stringify({ userId: 'x', profile: 'root', clinicIds: [] })],
    ['sem usuário', JSON.stringify({ userId: ' ', profile: 'admin', clinicIds: [] })],
    ['clínicas fora do formato', JSON.stringify({ userId: 'x', profile: 'admin', clinicIds: 'a,b' })],
  ])('volta à sessão padrão com %s gravado', (_, raw) => {
    localStorage.setItem(DEV_SESSION_KEY, raw);
    expect(readDevSession()).toEqual(defaultDevSession());
  });

  it('dá nome às clínicas do seed e mostra o ID das demais', () => {
    expect(clinicLabel(SEED_CLINICS[0].id)).toBe('Clínica-Escola de Odontologia');
    expect(clinicLabel('22222222-2222-4222-8222-222222222222')).toBe('22222222-2222-4222-8222-222222222222');
  });
});
