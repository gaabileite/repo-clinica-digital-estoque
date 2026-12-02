import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clinicLabel,
  defaultDevSession,
  DEV_SESSION_KEY,
  prepareDevSession,
  readDevSession,
  reconcileDevSession,
  saveDevSession,
  SEED_CLINICS,
  switchDevProfile,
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

  describe('banco local com outras clínicas (sem db:reset)', () => {
    const BANCO = [
      { id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Odontologia (banco antigo)' },
      { id: 'aaaaaaaa-0000-4000-8000-000000000002', name: 'Fisioterapia (banco antigo)' },
    ];

    it('a troca de perfil mantém as clínicas e os nomes da sessão', () => {
      const current = {
        ...defaultDevSession('admin'),
        clinicIds: [BANCO[1].id],
        clinicNames: { [BANCO[1].id]: 'Fisio' },
      };
      expect(switchDevProfile(current, 'warehouse')).toEqual({
        userId: 'dev-warehouse',
        profile: 'warehouse',
        clinicIds: [BANCO[1].id],
        clinicNames: { [BANCO[1].id]: 'Fisio' },
      });
    });

    it('sessão nova usa as clínicas do banco, com os nomes', () => {
      expect(reconcileDevSession(null, BANCO)).toEqual({
        ...defaultDevSession(),
        clinicIds: BANCO.map((c) => c.id),
        clinicNames: { [BANCO[0].id]: BANCO[0].name, [BANCO[1].id]: BANCO[1].name },
      });
    });

    it('mantém só as clínicas gravadas que existem no banco; se nenhuma existe, usa as do banco', () => {
      const saved = { ...defaultDevSession('warehouse'), clinicIds: [BANCO[1].id, SEED_CLINICS[0].id] };
      expect(reconcileDevSession(saved, BANCO)).toMatchObject({ profile: 'warehouse', clinicIds: [BANCO[1].id] });
      const stale = { ...defaultDevSession('warehouse'), clinicIds: [SEED_CLINICS[0].id] };
      expect(reconcileDevSession(stale, BANCO)).toMatchObject({
        profile: 'warehouse',
        clinicIds: BANCO.map((c) => c.id),
      });
    });

    it('banco sem clínicas: nada a acertar', () => {
      expect(reconcileDevSession(null, [])).toEqual(defaultDevSession());
    });

    it('ao abrir, grava a sessão acertada e passa a mostrar o nome das clínicas do banco', async () => {
      await prepareDevSession(async () => BANCO);
      expect(readDevSession()?.clinicIds).toEqual(BANCO.map((c) => c.id));
      expect(clinicLabel(BANCO[0].id)).toBe('Odontologia (banco antigo)');
    });

    it('sem resposta da API, não grava nada e segue com a sessão de antes', async () => {
      saveDevSession(defaultDevSession('warehouse'));
      await prepareDevSession(async () => {
        throw new Error('API fora do ar');
      });
      expect(readDevSession()).toEqual(defaultDevSession('warehouse'));
    });
  });
});
