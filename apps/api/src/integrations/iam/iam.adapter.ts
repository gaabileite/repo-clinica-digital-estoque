import type { Profile } from '../../access/profile';

export const IAM_ADAPTER = Symbol('IAM_ADAPTER');

/** Um usuário como o módulo IAM o descreve. */
export interface IamUser {
  id: string;
  name: string;
  profile: Profile;
  /** Clínicas a que o usuário pertence. O superuser não tem nenhuma (e enxerga todas). */
  clinicIds: string[];
  active: boolean;
}

export interface ListUsersFilter {
  clinicId?: string;
  profile?: Profile;
  /** Quando verdadeiro, os usuários inativos ficam de fora. */
  activeOnly?: boolean;
}

export interface IamAdapter {
  /** D-03: um usuário, ou nulo quando o id não existe. */
  getUser(userId: string): Promise<IamUser | null>;

  /** D-04: usuários filtrados por clínica, perfil e situação (usado para achar os destinatários dos alertas). */
  listUsers(filter?: ListUsersFilter): Promise<IamUser[]>;

  /** D-05: vários usuários de uma vez (no máximo 100 ids). Ids desconhecidos simplesmente ficam de fora. */
  getUsers(userIds: string[]): Promise<IamUser[]>;
}
