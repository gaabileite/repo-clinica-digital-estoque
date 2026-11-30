/**
 * Sessão de desenvolvimento da execução isolada (`pnpm dev`): quem o módulo finge ser quando não há shell nem
 * token do IAM. Vira os cabeçalhos x-dev-*, que a API só aceita com DEV_AUTH_ENABLED=true. Fora do modo de
 * desenvolvimento do Vite (build, shell) não existe sessão de desenvolvimento.
 *
 * Sem nada gravado no navegador, vale o Administrador nas duas clínicas de demonstração do seed, cujos IDs são
 * fixos (apps/api/prisma/seed.mjs). O seletor de perfil da execução isolada grava outra sessão.
 */
export type DevProfile = 'superuser' | 'admin' | 'warehouse' | 'budget-controller';

export interface DevSession {
  userId: string;
  profile: DevProfile;
  clinicIds: string[];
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
    v.clinicIds.every((id) => typeof id === 'string')
  );
}

/** A sessão gravada no navegador, ou a padrão; nula fora do modo de desenvolvimento. */
export function readDevSession(): DevSession | null {
  if (!import.meta.env.DEV) return null;
  try {
    const raw = localStorage.getItem(DEV_SESSION_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isDevSession(parsed)) return parsed;
    }
  } catch {
    // Navegador sem armazenamento ou valor corrompido: segue com a sessão padrão.
  }
  return defaultDevSession();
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
 * Nome da clínica para os seletores. A API ainda não expõe o nome das clínicas (só os IDs, em `/me/permissions`),
 * então só as clínicas de demonstração do seed ganham nome, e só em desenvolvimento; as demais mostram o ID.
 */
export function clinicLabel(id: string): string {
  if (!import.meta.env.DEV) return id;
  return SEED_CLINICS.find((clinic) => clinic.id === id)?.name ?? id;
}
