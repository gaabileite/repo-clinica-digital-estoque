import { Controller, Get, Inject, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../access/access.decorators';
import { APP_CONFIG, type AppConfig } from '../config/app.config';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Apoio à execução isolada do módulo (`pnpm dev`), fora do contrato e do OpenAPI. Só responde com
 * DEV_AUTH_ENABLED=true, a mesma condição dos cabeçalhos x-dev-*, que a API recusa em produção; sem ela, 404.
 * Pública porque o web precisa das clínicas antes de montar a sessão de desenvolvimento.
 */
@ApiExcludeController()
@Public()
@Controller('dev')
export class DevController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  /** Clínicas ativas do banco local (id e nome), para a sessão de desenvolvimento usar IDs que existem. */
  @Get('clinics')
  async clinics(): Promise<Array<{ id: string; name: string }>> {
    if (!this.config.devAuthEnabled) throw new NotFoundException();
    return this.prisma.clinic.findMany({
      where: { active: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
}
