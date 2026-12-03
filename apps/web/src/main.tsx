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

/** Quadro de teste da execução isolada; não é carregado pelo shell. */
function StandaloneFrame() {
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
          <App standalone notificationInbox={notificationInbox} />
        </ReportsPreviewContext.Provider>
      </BudgetPreviewContext.Provider>
    </div>
  );
}

/**
 * Só no `pnpm dev`: troca o perfil da sessão de desenvolvimento (cabeçalhos x-dev-*) e recarrega a página,
 * para testar o módulo como Administrador, Almoxarife, Controlador ou Superuser sem shell nem IAM.
 */
function DevProfilePicker() {
  const current = readDevSession() ?? defaultDevSession();
  const switchProfile = (profile: DevProfile) => {
    if (saveDevSession(switchDevProfile(current, profile))) window.location.reload();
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

// No pnpm dev, acerta a sessão às clínicas do banco local; se a API subir depois do web, recarrega uma vez quando
// as clínicas mudarem. Fora dele, só desenha.
void syncDevSession({
  onReady: () =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <StandaloneFrame />
      </StrictMode>,
    ),
  onChangedAfterReady: () => window.location.reload(),
});
