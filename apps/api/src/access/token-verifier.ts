import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { AppConfig } from '../config/app.config';
import type { AuthContext } from './auth-context';
import { authContextFromClaims } from './token-claims';

/**
 * Só algoritmos assimétricos: o IAM assina com a chave privada e nós conferimos com a pública.
 * O Keycloak usa RS256 por padrão. Nunca acrescente 'none' nem um algoritmo HS* aqui.
 */
const ACCEPTED_ALGORITHMS = ['RS256'];

export interface TokenVerifierOptions {
  /** Quem precisa ter assinado o token (claim `iss`). */
  issuer: string;
  /** Para quem o token precisa ter sido emitido (claim `aud`). Sem valor, não é conferido. */
  audience?: string;
  /** Acha a chave pública que corresponde ao cabeçalho do token (o conjunto de chaves do IAM). */
  getKey: JWTVerifyGetKey;
}

/**
 * Confere um token de acesso do IAM (assinatura, emissor, audiência e validade) e converte as claims
 * no AuthContext. Sem opções (IAM não configurado), não aceita nada.
 */
export class TokenVerifier {
  constructor(private readonly options?: TokenVerifierOptions) {}

  async verify(token: string): Promise<AuthContext | undefined> {
    if (!this.options) return undefined;
    try {
      const { payload } = await jwtVerify(token, this.options.getKey, {
        issuer: this.options.issuer,
        audience: this.options.audience,
        algorithms: ACCEPTED_ALGORITHMS,
        clockTolerance: 5, // segundos de diferença tolerados entre os dois relógios
      });
      return authContextFromClaims(payload);
    } catch {
      // Assinatura ruim, vencido, emissor ou audiência errados, token malformado... tudo significa "não autenticado".
      return undefined;
    }
  }
}

/** Monta o verificador a partir da configuração. As chaves são baixadas no primeiro uso e guardadas pelo jose. */
export function createTokenVerifier(config: AppConfig): TokenVerifier {
  if (!config.iamIssuer || !config.iamJwksUrl) return new TokenVerifier();
  return new TokenVerifier({
    issuer: config.iamIssuer,
    audience: config.iamAudience,
    getKey: createRemoteJWKSet(new URL(config.iamJwksUrl)),
  });
}
