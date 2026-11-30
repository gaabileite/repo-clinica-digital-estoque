import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../config/app.config';
import { IS_PUBLIC_KEY } from './access.decorators';
import type { AuthContext } from './auth-context';
import { isProfile } from './profile';
import { TokenVerifier } from './token-verifier';
import { UserCacheService } from './user-cache.service';

/**
 * Identifica quem chama (E0-H4).
 * 1. `Authorization: Bearer <token>`: o token do IAM é verificado. Se ele vier e for inválido, a resposta é 401,
 *    mesmo que os cabeçalhos de desenvolvimento também estejam lá.
 * 2. Senão, os cabeçalhos de desenvolvimento (x-dev-*), só com DEV_AUTH_ENABLED=true (nunca em produção).
 * 3. Senão, 401.
 * Usuário que o IAM inativou (`user_cache.active = false`) recebe 403 `USER_INACTIVE`, mesmo com token válido:
 * o histórico fica, mas ele não opera mais o módulo. Usuário que ainda não está no cache passa.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly tokenVerifier: TokenVerifier,
    private readonly users: UserCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();

    const token = readBearerToken(request);
    if (token !== undefined) {
      const auth = await this.tokenVerifier.verify(token);
      if (!auth) throw new UnauthorizedException({ code: 'UNAUTHORIZED', detail: 'Token inválido ou expirado.' });
      await this.assertActive(auth.userId);
      request.auth = auth;
      return true;
    }

    const auth = this.config.devAuthEnabled ? readDevAuth(request) : undefined;
    if (!auth) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', detail: 'Autenticação necessária.' });
    }
    await this.assertActive(auth.userId);
    request.auth = auth;
    return true;
  }

  private async assertActive(userId: string): Promise<void> {
    const cached = await this.users.find(userId);
    if (cached && !cached.active) {
      throw new ForbiddenException({
        code: 'USER_INACTIVE',
        detail: 'Usuário inativado no IAM: ele não opera mais o módulo.',
      });
    }
  }
}

function readBearerToken(request: Request): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(request.header('authorization') ?? '');
  return match?.[1]?.trim() || undefined;
}

function readDevAuth(request: Request): AuthContext | undefined {
  const userId = request.header('x-dev-user');
  const profile = request.header('x-dev-profile');
  if (!userId || !isProfile(profile)) return undefined;
  const clinics = (request.header('x-dev-clinics') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return { userId, profile, clinicIds: clinics };
}
