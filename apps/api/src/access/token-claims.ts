import type { AuthContext } from './auth-context';
import { isProfile } from './profile';

/**
 * Converte as claims de um token do IAM já verificado no AuthContext (contrato, seção 2):
 * `sub` (id do usuário), `profile` e `clinic_ids`.
 * Devolve undefined quando falta uma claim ou ela tem o formato errado, para quem chama responder 401.
 * Se o IAM um dia usar outros nomes de claim, este é o único arquivo que muda.
 */
export function authContextFromClaims(claims: Record<string, unknown>): AuthContext | undefined {
  const userId = claims.sub;
  const profile = claims.profile;
  if (typeof userId !== 'string' || userId === '') return undefined;
  if (!isProfile(profile)) return undefined;

  // O superuser não pertence a nenhuma clínica (requisito RF-02), então a claim pode faltar para ele.
  const rawClinicIds = claims.clinic_ids ?? (profile === 'superuser' ? [] : undefined);
  if (!Array.isArray(rawClinicIds) || !rawClinicIds.every((id) => typeof id === 'string')) return undefined;

  return { userId, profile, clinicIds: rawClinicIds as string[] };
}
