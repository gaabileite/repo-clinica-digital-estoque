import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeProfileSwitch, markProfileSwitch, readStoredTheme, storeTheme } from './standalone-prefs';

/** Armazenamento em memória: os testes do web rodam em ambiente node. */
function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('preferências da execução isolada', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    vi.stubGlobal('sessionStorage', fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('guarda o tema escolhido para o próximo carregamento', () => {
    expect(readStoredTheme()).toBeNull();
    storeTheme(true);
    expect(readStoredTheme()).toBe(true);
    storeTheme(false);
    expect(readStoredTheme()).toBe(false);
  });

  it('a marca de troca de perfil vale uma única vez', () => {
    expect(consumeProfileSwitch()).toBe(false);
    markProfileSwitch();
    expect(consumeProfileSwitch()).toBe(true);
    expect(consumeProfileSwitch()).toBe(false);
  });

  it('sem armazenamento no navegador, segue como se nada estivesse gravado', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
      removeItem: () => {
        throw new Error('bloqueado');
      },
    };
    vi.stubGlobal('localStorage', broken);
    vi.stubGlobal('sessionStorage', broken);
    expect(() => storeTheme(true)).not.toThrow();
    expect(readStoredTheme()).toBeNull();
    expect(() => markProfileSwitch()).not.toThrow();
    expect(consumeProfileSwitch()).toBe(false);
  });
});
