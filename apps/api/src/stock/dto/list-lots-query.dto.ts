import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

/** Query de GET /clinics/{clinicId}/items/{itemId}/lots (E-13). */
export class ListLotsQueryDto {
  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'false',
    description:
      'Inclui os lotes zerados, depois dos lotes com saldo, nunca utilizáveis nem sugeridos (usado na devolução ao lote original).',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeEmpty?: 'true' | 'false';
}
