import { UnauthorizedException } from '@nestjs/common';
import type { AuthContext } from './auth-context';

/**
 * Estreita o valor opcional de `@CurrentAuth()` para um AuthContext de verdade.
 * O AuthGuard sempre o preenche nas rotas protegidas; isto só satisfaz o tipo.
 */
export function requireAuth(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw new UnauthorizedException({ code: 'UNAUTHORIZED', detail: 'Autenticação necessária.' });
  return auth;
}
