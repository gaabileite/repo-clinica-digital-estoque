import { Injectable, Logger, OnModuleInit, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_PERMISSIONS, PERMISSIONS, type Permission } from './permissions';
import { PROFILES, type Profile } from './profile';
import { FROM_DB_PROFILE, TO_DB_PROFILE } from './profile-db';

export type PermissionMatrix = Record<Profile, readonly Permission[]>;

export interface RolePermissions {
  role: Profile;
  permissions: Permission[];
}

const isPermission = (value: string): value is Permission => (PERMISSIONS as readonly string[]).includes(value);

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((permission) => b.includes(permission));

/** Monta a matriz a partir das linhas gravadas. Perfil sem linhas fica com o padrão (requisito RF-03). */
export function buildMatrix(rows: Array<{ profile: Profile; permission: string }>): PermissionMatrix {
  const saved = new Map<Profile, Permission[]>();
  for (const row of rows) {
    if (!isPermission(row.permission)) continue; // ignora o que sobrar de desconhecido na tabela
    const list = saved.get(row.profile) ?? [];
    list.push(row.permission);
    saved.set(row.profile, list);
  }
  const matrix = {} as PermissionMatrix;
  for (const profile of PROFILES) matrix[profile] = saved.get(profile) ?? DEFAULT_PERMISSIONS[profile];
  return matrix;
}

/** Regras que a nova lista de permissões precisa seguir. Devolve o problema, ou undefined quando está tudo certo. */
export function validateReplacement(
  profile: Profile,
  permissions: readonly Permission[],
): { code: string; detail: string } | undefined {
  if (permissions.length === 0) {
    return { code: 'STOCK_PERMISSIONS_EMPTY', detail: 'Um perfil precisa ter pelo menos uma permissão.' };
  }
  if (permissions.includes('stock:service')) {
    return {
      code: 'STOCK_PERMISSION_NOT_ALLOWED',
      detail: 'stock:service é o escopo de serviço para serviço e não pode ser dado a um perfil de usuário.',
    };
  }
  if (profile === 'superuser' && !permissions.includes('stock:admin')) {
    return {
      code: 'STOCK_ADMIN_REQUIRED',
      detail: 'O superuser precisa manter stock:admin, senão ninguém mais consegue editar as permissões.',
    };
  }
  return undefined;
}

/**
 * A matriz de permissões que os guards usam (requisito RF-03).
 * Fica em memória para o guard não consultar o banco a cada requisição, e é atualizada logo depois de uma
 * mudança, então as novas permissões valem a partir da próxima requisição.
 * Limitação: com várias instâncias da API, as outras só percebem depois de chamar reload().
 */
@Injectable()
export class PermissionMatrixService implements OnModuleInit {
  private readonly logger = new Logger(PermissionMatrixService.name);
  private matrix: PermissionMatrix = { ...DEFAULT_PERMISSIONS };

  constructor(private readonly prisma: PrismaService) {}

  /**
   * A primeira leitura tem que funcionar. Se ela falhasse e a API subisse com o padrão, qualquer restrição que o
   * superuser gravou seria desfeita sem aviso (o padrão é mais permissivo); por isso a API se recusa a subir.
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.load();
    } catch (error) {
      throw new Error(
        'Não foi possível ler a matriz de permissões (role_permissions) ao iniciar. A API não sobe para não reabrir permissões que o superuser restringiu.',
        { cause: error },
      );
    }
  }

  /** Síncrono de propósito: o guard chama isto a cada requisição. */
  permissionsOf(profile: Profile): readonly Permission[] {
    return this.matrix[profile];
  }

  all(): RolePermissions[] {
    return PROFILES.map((role) => ({ role, permissions: [...this.matrix[role]] }));
  }

  /** Lê de novo a matriz gravada. Se falhar, mantém a que já está em memória (nunca volta ao padrão). */
  async reload(): Promise<void> {
    try {
      await this.load();
    } catch (error) {
      this.logger.warn(`Could not re-read role_permissions, keeping the matrix in memory: ${String(error)}`);
    }
  }

  /** E-52: troca as permissões de um perfil, com a entrada de auditoria na mesma transação. */
  async replace(profile: Profile, permissions: Permission[], userId: string): Promise<RolePermissions> {
    const unique = [...new Set(permissions)];
    const problem = validateReplacement(profile, unique);
    if (problem) throw new UnprocessableEntityException(problem);

    const before = this.matrix[profile];
    if (sameSet(before, unique)) return { role: profile, permissions: [...before] }; // nada a mudar nem a auditar

    const dbProfile = TO_DB_PROFILE[profile];
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { profile: dbProfile } });
      await tx.rolePermission.createMany({ data: unique.map((permission) => ({ profile: dbProfile, permission })) });
      await tx.auditEntry.create({
        data: {
          userId,
          action: 'update',
          entity: 'role-permissions',
          entityId: profile,
          before: { permissions: [...before] },
          after: { permissions: unique },
        },
      });
    });

    // Só depois que a transação deu certo: uma gravação que falhou nunca muda quem pode fazer o quê.
    this.matrix = { ...this.matrix, [profile]: unique };
    return { role: profile, permissions: [...unique] };
  }

  private async load(): Promise<void> {
    const rows = await this.prisma.rolePermission.findMany();
    this.matrix = buildMatrix(
      rows.map((row) => ({ profile: FROM_DB_PROFILE[row.profile], permission: row.permission })),
    );
  }
}
