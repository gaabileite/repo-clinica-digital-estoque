import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isProfile, type Profile } from '../../access/profile';
import { UserCacheService } from '../../access/user-cache.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { CloudEvent } from '../event-types';
import { ProcessedEventsService } from '../processed-events.service';

/**
 * O que o IAM manda sobre um usuário em iam.user.created e iam.user.updated.
 * Este formato é uma premissa até a equipe do IAM confirmá-lo (ver a lista de pendências no PR).
 */
export interface IamUserData {
  id: string;
  name: string;
  profile: Profile;
  active?: boolean;
}

export function parseIamUserData(data: unknown): IamUserData | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const { id, name, profile, active } = data as Record<string, unknown>;
  if (typeof id !== 'string' || id === '') return undefined;
  if (typeof name !== 'string' || name === '') return undefined;
  if (!isProfile(profile)) return undefined;
  return { id, name, profile, active: typeof active === 'boolean' ? active : undefined };
}

function readUserId(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const id = (data as Record<string, unknown>).id;
  return typeof id === 'string' && id !== '' ? id : undefined;
}

/**
 * V-01: mantém em dia a cópia local dos usuários do IAM (requisito RF-02).
 * A entrega é "pelo menos uma vez": o mesmo evento pode chegar duas vezes, então o id de cada evento é reservado
 * na mesma transação que aplica o efeito dele (decisão D6).
 */
@Injectable()
export class IamUserConsumer {
  constructor(
    private readonly prisma: PrismaService,
    private readonly processedEvents: ProcessedEventsService,
    private readonly users: UserCacheService,
  ) {}

  async handle(event: CloudEvent): Promise<void> {
    const kind = /iam\.user\.(created|updated|deactivated)$/.exec(event.type)?.[1];
    if (!kind) return; // não é um evento que interessa a este consumidor

    if (kind === 'deactivated') {
      const userId = readUserId(event.data);
      if (!userId) throw new Error(`Event ${event.id}: payload without a user id.`);
      await this.applyOnce(event, (tx) => this.users.deactivate(userId, tx));
      return;
    }

    const user = parseIamUserData(event.data);
    if (!user) throw new Error(`Event ${event.id}: unusable user payload.`);
    await this.applyOnce(event, (tx) => this.users.upsert(user, tx));
  }

  /** Aplica o efeito só na primeira vez que este id de evento aparece, tudo numa transação. */
  private applyOnce(event: CloudEvent, effect: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const firstTime = await this.processedEvents.claim(event.id, event.type, tx);
      if (!firstTime) return;
      await effect(tx);
    });
  }
}
