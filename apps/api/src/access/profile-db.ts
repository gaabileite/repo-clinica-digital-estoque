import type { Profile as DbProfile } from '@prisma/client';
import type { Profile } from './profile';

/** Nossos perfis são texto em minúsculas; o enum do banco é em maiúsculas. Estes mapas convertem nos dois sentidos. */
export const TO_DB_PROFILE: Record<Profile, DbProfile> = {
  superuser: 'SUPERUSER',
  admin: 'ADMIN',
  warehouse: 'WAREHOUSE',
  'budget-controller': 'BUDGET_CONTROLLER',
};

export const FROM_DB_PROFILE: Record<DbProfile, Profile> = {
  SUPERUSER: 'superuser',
  ADMIN: 'admin',
  WAREHOUSE: 'warehouse',
  BUDGET_CONTROLLER: 'budget-controller',
};
