import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Corpo de POST /clinics/{clinicId}/returns (E-24, RF-13). */
export class CreateReturnDto {
  @ApiProperty({ example: 'INS-0001', maxLength: 40 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;

  @ApiProperty({ example: '1.000' })
  @IsString()
  @IsNotEmpty()
  quantity!: string;

  @ApiPropertyOptional({ description: 'Lote existente. Sem ele, informe newLotCode e newLotExpiresOn.' })
  @IsOptional()
  @IsUUID()
  lotId?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  newLotCode?: string;

  @ApiPropertyOptional({ example: '2027-03-01' })
  @IsOptional()
  @IsString()
  newLotExpiresOn?: string;

  @ApiProperty({ description: 'Quem retirou e devolveu.', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  returnedBy!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
