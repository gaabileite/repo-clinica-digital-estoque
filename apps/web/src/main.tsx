import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/standalone.css';
import { App } from './App';
import { BudgetPreviewContext } from './features/budget/preview-data';
import { demoBudget } from './features/budget/demo-budget';
import { createDemoInbox } from './features/notifications/demo-inbox';
import { createReportsDemo } from './features/reports/demo-reports';
import { ReportsPreviewContext } from './features/reports/preview-data';
import {
  DEV_PROFILES,
  defaultDevSession,
  readDevSession,
  saveDevSession,
  switchDevProfile,
  syncDevSession,
  type DevProfile,
} from './lib/dev-session';
import { consumeProfileSwitch, markProfileSwitch, readStoredTheme, storeTheme } from './lib/standalone-prefs';

/**
 * Quadro de teste da execução isolada; não é carregado pelo shell. `afterProfileSwitch`: a página acabou de recarregar
 * por uma troca de perfil, então uma tela que o novo perfil não acessa dá lugar ao Painel.
 */
function StandaloneFrame({ afterProfileSwitch }: { afterProfileSwitch: boolean }) {
  const [notificationInbox] = useState(() => {
    const demo = new URLSearchParams(window.location.search).get('demo-notificacoes') === '1';
    return demo ? createDemoInbox() : undefined;
  });
  const [showBudgetPreview] = useState(() => new URLSearchParams(window.location.search).get('demo-orcamento') === '1');
  const [reportsPreview] = useState(() => {
    const demo = new URLSearchParams(window.location.search).get('demo-relatorios') === '1';
    return demo ? createReportsDemo() : null;
  });
  const [darkTheme, setDarkTheme] = useState(() => document.documentElement.classList.contains('dark'));

  const toggleTheme = () => {
    const nextDark = !darkTheme;
    document.documentElement.classList.toggle('dark', nextDark);
    storeTheme(nextDark);
    setDarkTheme(nextDark);
  };

  return (
    <div className="mx-auto max-w-6xl p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span>Execução isolada do módulo. O cabeçalho e o menu da plataforma não aparecem aqui.</span>
        {import.meta.env.DEV && <DevProfilePicker />}
        <button
          type="button"
          aria-label="Alternar entre tema claro e escuro"
          aria-pressed={darkTheme}
          onClick={toggleTheme}
          className="rounded-md border border-line-strong bg-surface px-3 py-2 text-body hover:bg-surface-muted"
        >
          Tema: {darkTheme ? 'escuro' : 'claro'}
        </button>
      </div>
      <BudgetPreviewContext.Provider value={showBudgetPreview ? demoBudget : null}>
        <ReportsPreviewContext.Provider value={reportsPreview}>
          <App standalone notificationInbox={notificationInbox} homeIfRestricted={afterProfileSwitch} />
        </ReportsPreviewContext.Provider>
      </BudgetPreviewContext.Provider>
    </div>
  );
}

/**
 * Só no `pnpm dev`: troca o perfil da sessão de desenvolvimento (cabeçalhos x-dev-*) e recarrega a página,
 * para testar o módulo como Administrador, Almoxarife, Controlador ou Superuser sem shell nem IAM. É o mesmo
 * usuário de testes mudando de papel: a tela atual e o tema continuam, e só uma tela que o novo perfil não acessa
 * dá lugar ao Painel.
 */
function DevProfilePicker() {
  const current = readDevSession() ?? defaultDevSession();
  const switchProfile = (profile: DevProfile) => {
    if (!saveDevSession(switchDevProfile(current, profile))) return;
    markProfileSwitch();
    window.location.reload();
  };
  return (
    <label className="flex items-center gap-2">
      Perfil de desenvolvimento
      <select
        value={current.profile}
        onChange={(event) => switchProfile(event.target.value as DevProfile)}
        className="rounded-md border border-line-strong bg-surface px-2 py-2 text-body"
      >
        {DEV_PROFILES.map((p) => (
          <option key={p.profile} value={p.profile}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Inicia a execução isolada. Roda uma vez por página: lê a marca de troca de perfil (que só vale uma vez), aplica o
 * tema gravado antes de desenhar (a página não pisca no tema claro) e, no pnpm dev, acerta a sessão às clínicas do
 * banco local, recarregando uma vez se a API subir depois do web com outras clínicas. Fora do pnpm dev, só desenha.
 */
function bootstrap(root: HTMLElement) {
  const storedDarkTheme = readStoredTheme();
  if (storedDarkTheme !== null) document.documentElement.classList.toggle('dark', storedDarkTheme);
  const afterProfileSwitch = consumeProfileSwitch();
  void syncDevSession({
    onReady: () =>
      createRoot(root).render(
        <StrictMode>
          <StandaloneFrame afterProfileSwitch={afterProfileSwitch} />
        </StrictMode>,
      ),
    onChangedAfterReady: () => window.location.reload(),
  });
}

// No pnpm dev, o proxy de entrada do Module Federation avalia este módulo duas vezes. Sem a marca no #root, a página
// ganhava duas cópias do app (duas raízes do React no mesmo elemento), cada uma com o próprio estado e as próprias
// chamadas à API.
const rootElement = document.getElementById('root')!;
if (rootElement.dataset.mounted !== 'true') {
  rootElement.dataset.mounted = 'true';
  bootstrap(rootElement);
}
