import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clinicLabel,
  defaultDevSession,
  DEV_SESSION_KEY,
  readDevSession,
  reconcileDevSession,
  saveDevSession,
  SEED_CLINICS,
  switchDevProfile,
  syncDevSession,
  DEV_SYNC_ATTEMPTS,
  devSyncDelayMs,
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

    /** Sincronização com a API: registra o que aconteceu, sem esperar de verdade entre as tentativas. */
    function run(fetchClinics: () => Promise<typeof BANCO>) {
      const calls = { ready: 0, changed: 0, waits: [] as number[] };
      const done = syncDevSession({
        fetchClinics,
        onReady: () => (calls.ready += 1),
        onChangedAfterReady: () => (calls.changed += 1),
        wait: async (ms) => void calls.waits.push(ms),
      });
      return { calls, done };
    }
    const failsThen = (failures: number) => {
      let n = 0;
      return async () => {
        n += 1;
        if (n <= failures) throw new Error('API ainda subindo');
        return BANCO;
      };
    };

    it('API no ar ao abrir: grava a sessão acertada, desenha uma vez e não recarrega', async () => {
      const { calls, done } = run(async () => BANCO);
      await done;
      expect(calls).toEqual({ ready: 1, changed: 0, waits: [] });
      expect(readDevSession()?.clinicIds).toEqual(BANCO.map((c) => c.id));
      expect(clinicLabel(BANCO[0].id)).toBe('Odontologia (banco antigo)');
    });

    it('API sobe depois do web: desenha com a sessão padrão, tenta de novo e avisa a mudança quando ela responde', async () => {
      const { calls, done } = run(failsThen(1));
      await done;
      expect(calls).toEqual({ ready: 1, changed: 1, waits: [1000] });
      expect(readDevSession()?.clinicIds).toEqual(BANCO.map((c) => c.id));
    });

    it('resposta tardia com as mesmas clínicas da sessão: não recarrega à toa', async () => {
      saveDevSession({ ...defaultDevSession(), clinicIds: BANCO.map((c) => c.id) });
      const { calls, done } = run(failsThen(2));
      await done;
      expect(calls).toEqual({ ready: 1, changed: 0, waits: [1000, 2000] });
    });

    it('API nunca responde: tenta um número limitado de vezes, desenha uma vez e não grava nada', async () => {
      saveDevSession(defaultDevSession('warehouse'));
      let tries = 0;
      const { calls, done } = run(async () => {
        tries += 1;
        throw new Error('API fora do ar');
      });
      await done;
      expect(tries).toBe(DEV_SYNC_ATTEMPTS);
      expect(calls.ready).toBe(1);
      expect(calls.changed).toBe(0);
      expect(calls.waits).toEqual([1000, 2000, 4000, 8000, 10000, 10000, 10000]);
      expect(readDevSession()).toEqual(defaultDevSession('warehouse'));
    });

    it('a espera entre tentativas cresce e para em 10 s', () => {
      expect([1, 2, 3, 4, 5, 9].map(devSyncDelayMs)).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
    });
  });
});
