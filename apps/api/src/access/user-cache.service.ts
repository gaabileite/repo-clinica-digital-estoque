import { Injectable } from '@nestjs/common';
import type { Prisma, Profile as DbProfile } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { Profile } from './profile';

/** Nossos perfis são texto em minúsculas; o enum do banco é em maiúsculas. Estes mapas convertem nos dois sentidos. */
const TO_DB: Record<Profile, DbProfile> = {
  superuser: 'SUPERUSER',
  admin: 'ADMIN',
  warehouse: 'WAREHOUSE',
  'budget-controller': 'BUDGET_CONTROLLER',
};

const FROM_DB: Record<DbProfile, Profile> = {
  SUPERUSER: 'superuser',
  ADMIN: 'admin',
  WAREHOUSE: 'warehouse',
  BUDGET_CONTROLLER: 'budget-controller',
};

export interface CachedUser {
  id: string;
  name: string;
  profile: Profile;
  active: boolean;
}

/**
 * Cópia local dos usuários do IAM (só id, nome e perfil, requisito RNF-06).
 * O IAM é dono dos usuários; esta cópia é mantida em dia pelos eventos iam.user.*.
 * Todo método aceita uma transação opcional, para quem chama agrupar com outras gravações.
 */
@Injectable()
export class UserCacheService {
  constructor(private readonly prisma: PrismaService) {}

  /** Cria o usuário, ou atualiza nome e perfil. `active` só muda quando é informado. */
  async upsert(
    user: { id: string; name: string; profile: Profile; active?: boolean },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const base = { name: user.name, profile: TO_DB[user.profile] };
    await (tx ?? this.prisma).userCache.upsert({
      where: { id: user.id },
      create: { id: user.id, ...base, active: user.active ?? true },
      update: user.active === undefined ? base : { ...base, active: user.active },
    });
  }

  /** Marca o usuário como inativo (nunca apaga: o histórico continua apontando para ele). */
  async deactivate(userId: string, tx?: Prisma.TransactionClient): Promise<void> {
    await (tx ?? this.prisma).userCache.updateMany({ where: { id: userId }, data: { active: false } });
  }

  async find(userId: string, tx?: Prisma.TransactionClient): Promise<CachedUser | null> {
    const row = await (tx ?? this.prisma).userCache.findUnique({ where: { id: userId } });
    return row ? { id: row.id, name: row.name, profile: FROM_DB[row.profile], active: row.active } : null;
  }
}
