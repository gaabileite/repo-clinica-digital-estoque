/**
 * Preferências da execução isolada (main.tsx), que sobrevivem ao recarregar a página. No shell não valem: o tema
 * é dele e não há troca de perfil. Sem armazenamento no navegador, tudo segue como se nada estivesse gravado.
 */
const THEME_KEY = 'estoque-theme';
const PROFILE_SWITCH_KEY = 'estoque-profile-switched';

/** Tema escuro gravado; nulo quando nada foi escolhido ainda. */
export function readStoredTheme(): boolean | null {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'dark' ? true : value === 'light' ? false : null;
  } catch {
    return null;
  }
}

export function storeTheme(dark: boolean): void {
  try {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  } catch {
    // Sem armazenamento: o tema vale até recarregar a página.
  }
}

/** Marca que a página vai recarregar por uma troca de perfil (vale só para o próximo carregamento). */
export function markProfileSwitch(): void {
  try {
    sessionStorage.setItem(PROFILE_SWITCH_KEY, '1');
  } catch {
    // Sem armazenamento: depois da troca, uma tela não permitida mostra "Acesso restrito", como antes.
  }
}

/** Lê e apaga a marca de troca de perfil: verdadeiro uma única vez, no carregamento logo depois da troca. */
export function consumeProfileSwitch(): boolean {
  try {
    const switched = sessionStorage.getItem(PROFILE_SWITCH_KEY) === '1';
    sessionStorage.removeItem(PROFILE_SWITCH_KEY);
    return switched;
  } catch {
    return false;
  }
}
