import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthContext } from '../access/auth-context';
import { PermissionMatrixService, type RolePermissions } from '../access/permission-matrix.service';
import type { Permission } from '../access/permissions';
import { isProfile } from '../access/profile';
import type { MyPermissionsDto } from './dto/my-permissions.dto';

@Injectable()
export class PermissionsService {
  constructor(private readonly matrix: PermissionMatrixService) {}

  /** E-50: o que quem chama pode fazer, pela matriz atual. Devolve cópias, para ninguém editar a matriz. */
  mine(auth: AuthContext): MyPermissionsDto {
    return {
      profile: auth.profile,
      permissions: [...this.matrix.permissionsOf(auth.profile)],
      clinics: [...auth.clinicIds],
    };
  }

  /** E-51 */
  roles(): RolePermissions[] {
    return this.matrix.all();
  }

  /** E-52 */
  async replace(role: string, permissions: Permission[], auth: AuthContext): Promise<RolePermissions> {
    if (!isProfile(role)) throw new NotFoundException({ code: 'NOT_FOUND', detail: `Perfil desconhecido: ${role}.` });
    return this.matrix.replace(role, permissions, auth.userId);
  }
}
