/**
 * Sessão de desenvolvimento da execução isolada (`pnpm dev`): quem o módulo finge ser quando não há shell nem
 * token do IAM. Vira os cabeçalhos x-dev-*, que a API só aceita com DEV_AUTH_ENABLED=true. Fora do modo de
 * desenvolvimento do Vite (build, shell) não existe sessão de desenvolvimento.
 *
 * Ao abrir, `syncDevSession` pergunta à API as clínicas ativas do banco local (GET /dev/clinics) e acerta a
 * sessão: mantém as clínicas gravadas que existem e, se nenhuma existir (sessão nova ou banco trocado), usa as do
 * banco. Assim funciona em qualquer banco local, sem `pnpm db:reset`. Enquanto a API não responde, vale a sessão
 * gravada ou, sem nada gravado, o Administrador nas clínicas do seed (IDs fixos em apps/api/prisma/seed.mjs); as
 * tentativas continuam, com limite, e a sessão é acertada assim que a API responder.
 * A troca de perfil muda só usuário e perfil: as clínicas continuam as da sessão.
 */
export type DevProfile = 'superuser' | 'admin' | 'warehouse' | 'budget-controller';

export interface DevSession {
  userId: string;
  profile: DevProfile;
  clinicIds: string[];
  /** Nome de cada clínica, vindo do banco local; os seletores mostram o nome em vez do ID. */
  clinicNames?: Record<string, string>;
}

/** Uma clínica ativa do banco local, como GET /dev/clinics devolve. */
export interface DevClinic {
  id: string;
  name: string;
}

export const DEV_SESSION_KEY = 'estoque-dev-session';

/** Clínicas de demonstração do seed, com os mesmos IDs fixos. */
export const SEED_CLINICS = [
  { id: '0d0d0001-5eed-4000-8000-000000000001', name: 'Clínica-Escola de Odontologia' },
  { id: '0d0d0001-5eed-4000-8000-000000000002', name: 'Clínica-Escola de Fisioterapia' },
  { id: '0d0d0001-5eed-4000-8000-000000000003', name: 'NPI — Núcleo da Pessoa Idosa' },
] as const;

/** Usuários de desenvolvimento que o seed põe no cache de usuários (os nomes aparecem no livro). */
export const DEV_PROFILES: { profile: DevProfile; userId: string; label: string }[] = [
  { profile: 'admin', userId: 'dev-admin', label: 'Administrador' },
  { profile: 'warehouse', userId: 'dev-warehouse', label: 'Almoxarife' },
  { profile: 'budget-controller', userId: 'dev-budget', label: 'Controlador orçamentário' },
  { profile: 'superuser', userId: 'dev-superuser', label: 'Superuser' },
];

const PROFILES = new Set<string>(DEV_PROFILES.map((p) => p.profile));

/** Sessão padrão de um perfil: o usuário de desenvolvimento dele, nas duas clínicas com dados do seed. */
export function defaultDevSession(profile: DevProfile = 'admin'): DevSession {
  const userId = DEV_PROFILES.find((p) => p.profile === profile)?.userId ?? 'dev-admin';
  return { userId, profile, clinicIds: [SEED_CLINICS[0].id, SEED_CLINICS[1].id] };
}

function isDevSession(value: unknown): value is DevSession {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.userId === 'string' &&
    v.userId.trim() !== '' &&
    typeof v.profile === 'string' &&
    PROFILES.has(v.profile) &&
    Array.isArray(v.clinicIds) &&
    v.clinicIds.every((id) => typeof id === 'string') &&
    (v.clinicNames === undefined || (typeof v.clinicNames === 'object' && v.clinicNames !== null))
  );
}

/** A sessão gravada no navegador, ou nula se não há nenhuma válida. */
function readSavedDevSession(): DevSession | null {
  try {
    const raw = localStorage.getItem(DEV_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDevSession(parsed) ? parsed : null;
  } catch {
    // Navegador sem armazenamento ou valor corrompido: é como não haver sessão.
    return null;
  }
}

/** A sessão gravada no navegador, ou a padrão; nula fora do modo de desenvolvimento. */
export function readDevSession(): DevSession | null {
  if (!import.meta.env.DEV) return null;
  return readSavedDevSession() ?? defaultDevSession();
}

/** Troca de perfil: muda usuário e perfil e mantém as clínicas (e os nomes) da sessão atual. */
export function switchDevProfile(current: DevSession, profile: DevProfile): DevSession {
  return { ...defaultDevSession(profile), clinicIds: current.clinicIds, clinicNames: current.clinicNames };
}

/**
 * Acerta a sessão às clínicas que existem no banco local: mantém as gravadas que existem; se nenhuma existe, usa
 * todas as do banco. Sem clínicas no banco, nada a acertar.
 */
export function reconcileDevSession(saved: DevSession | null, clinics: DevClinic[]): DevSession {
  const base = saved ?? defaultDevSession();
  if (clinics.length === 0) return base;
  const existing = new Set(clinics.map((clinic) => clinic.id));
  const kept = base.clinicIds.filter((id) => existing.has(id));
  const chosen = saved && kept.length > 0 ? kept : clinics.map((clinic) => clinic.id);
  return { ...base, clinicIds: chosen, clinicNames: Object.fromEntries(clinics.map((c) => [c.id, c.name])) };
}

/** GET /dev/clinics: clínicas ativas do banco local. A API só responde com DEV_AUTH_ENABLED=true. */
export async function fetchDevClinics(): Promise<DevClinic[]> {
  const response = await fetch('/api/v1/dev/clinics');
  if (!response.ok) throw new Error(`GET /dev/clinics respondeu ${response.status}`);
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new Error('GET /dev/clinics não devolveu uma lista');
  return body.filter(
    (c): c is DevClinic =>
      typeof c === 'object' && c !== null && typeof c.id === 'string' && typeof c.name === 'string',
  );
}

/** Tentativas de buscar as clínicas da API ao abrir: cobrem a API subindo depois do web no `pnpm dev`. */
export const DEV_SYNC_ATTEMPTS = 8;

/** Espera antes da próxima tentativa: 1 s, 2 s, 4 s, 8 s e depois 10 s (cerca de 45 s no total). */
export const devSyncDelayMs = (failedAttempts: number): number => Math.min(1000 * 2 ** (failedAttempts - 1), 10_000);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const sameClinics = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export interface DevSessionSync {
  /** Desenha o módulo. Chamado uma vez: logo depois da primeira tentativa, tenha ela dado certo ou não. */
  onReady: () => void;
  /** A API respondeu depois de o módulo já estar na tela e as clínicas da sessão mudaram (o main.tsx recarrega). */
  onChangedAfterReady: () => void;
  fetchClinics?: () => Promise<DevClinic[]>;
  attempts?: number;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Acerta a sessão às clínicas do banco local ao abrir a execução isolada. A primeira tentativa decide o que aparece
 * na tela: se a API ainda não subiu, o módulo abre com a sessão de antes (ou a padrão) e as tentativas seguem em
 * segundo plano, com espera crescente e limite. Quando a API responde, a sessão acertada é gravada; se as clínicas
 * mudaram, `onChangedAfterReady` avisa, para as consultas já feitas com os IDs antigos não ficarem na tela.
 * Fora do modo de desenvolvimento, só desenha.
 */
export async function syncDevSession({
  onReady,
  onChangedAfterReady,
  fetchClinics = fetchDevClinics,
  attempts = DEV_SYNC_ATTEMPTS,
  wait = sleep,
}: DevSessionSync): Promise<void> {
  if (!import.meta.env.DEV) {
    onReady();
    return;
  }
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const clinics = await fetchClinics();
      const before = readDevSession() ?? defaultDevSession();
      const after = reconcileDevSession(readSavedDevSession(), clinics);
      saveDevSession(after);
      if (attempt === 1) onReady();
      else if (!sameClinics(before.clinicIds, after.clinicIds)) onChangedAfterReady();
      return;
    } catch {
      if (attempt === 1) onReady();
      if (attempt < attempts) await wait(devSyncDelayMs(attempt));
    }
  }
}

/** Grava a sessão escolhida. Devolve false se o navegador não deixou gravar. */
export function saveDevSession(session: DevSession): boolean {
  try {
    localStorage.setItem(DEV_SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

/** Primeira clínica da sessão de desenvolvimento: seleção inicial das telas com escolha de clínica. */
export function devClinicId(): string {
  return readDevSession()?.clinicIds[0] ?? '';
}

/** Clínicas da sessão de desenvolvimento, para quando `/me/permissions` não responde. */
export function devClinicIds(): string[] {
  return readDevSession()?.clinicIds ?? [];
}

/**
 * Nome da clínica para os seletores. A API do contrato ainda não expõe o nome das clínicas (só os IDs, em
 * `/me/permissions`), então o nome só aparece em desenvolvimento: o do banco local, guardado na sessão, ou o das
 * clínicas do seed. Fora disso, o ID.
 */
export function clinicLabel(id: string): string {
  if (!import.meta.env.DEV) return id;
  return readDevSession()?.clinicNames?.[id] ?? SEED_CLINICS.find((clinic) => clinic.id === id)?.name ?? id;
}
