import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsIn } from 'class-validator';
import { PERMISSIONS, type Permission } from '../../access/permissions';
import { PROFILES, type Profile } from '../../access/profile';

/** Um perfil e as permissões dele, como devolvidos pelas E-51 e E-52. */
export class RolePermissionsDto {
  @ApiProperty({ enum: [...PROFILES], example: 'warehouse' })
  role!: Profile;

  @ApiProperty({ enum: [...PERMISSIONS], isArray: true, example: ['stock:read', 'stock:withdraw'] })
  permissions!: Permission[];
}

/**
 * Corpo de PUT /roles/{role}/permissions (E-52): a nova lista completa do perfil.
 * Lista vazia e itens repetidos NÃO são conferidos aqui de propósito: o serviço responde a lista vazia
 * com 422 STOCK_PERMISSIONS_EMPTY (código do contrato) e remove os repetidos. Conferir aqui faria o pipe
 * de validação responder 400 antes de o serviço rodar.
 */
export class ReplaceRolePermissionsDto {
  @ApiProperty({ enum: [...PERMISSIONS], isArray: true, example: ['stock:read', 'stock:withdraw'] })
  @IsArray()
  @IsIn([...PERMISSIONS], { each: true })
  permissions!: Permission[];
}
