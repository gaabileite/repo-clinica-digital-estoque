import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  NotificationCategory,
  NotificationsAdapter,
  SendNotificationInput,
} from './notifications.adapter';

/**
 * Módulo de Notificações simulado. Não entrega nada: guarda o que recebeu,
 * para os testes conferirem. A memória se perde quando a API reinicia.
 */
@Injectable()
export class MockNotificationsAdapter implements NotificationsAdapter {
  private readonly categories = new Map<string, NotificationCategory>();
  private readonly sent: SendNotificationInput[] = [];
  /** dedupeKey -> id da notificação já enviada com essa chave. */
  private readonly sentByDedupeKey = new Map<string, string>();

  async registerCategory(category: NotificationCategory): Promise<void> {
    this.categories.set(category.id, structuredClone(category));
  }

  async send(input: SendNotificationInput) {
    const existingId = this.sentByDedupeKey.get(input.dedupeKey);
    if (existingId) return { notificationId: existingId, deduplicated: true };

    const notificationId = randomUUID();
    this.sentByDedupeKey.set(input.dedupeKey, notificationId);
    this.sent.push(structuredClone(input));
    return { notificationId, deduplicated: false };
  }

  /** Ajudantes só do simulado (fora da interface): deixam os testes inspecionar o que aconteceu. */
  getCategories(): NotificationCategory[] {
    return [...this.categories.values()];
  }

  getSent(): SendNotificationInput[] {
    return [...this.sent];
  }
}