import { Module } from '@nestjs/common';
import { DevController } from './dev.controller';

/** Rotas de apoio à execução isolada; respondem só com DEV_AUTH_ENABLED=true (ver DevController). */
@Module({ controllers: [DevController] })
export class DevModule {}
