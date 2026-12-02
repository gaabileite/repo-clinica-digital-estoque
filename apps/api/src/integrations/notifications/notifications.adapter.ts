export const NOTIFICATIONS_ADAPTER = Symbol('NOTIFICATIONS_ADAPTER');

export type NotificationChannel = 'app' | 'email' | 'whatsapp';

/** Uma categoria de alerta que o Estoque registra na plataforma (contrato, D-12). */
export interface NotificationCategory {
  id: string; // ex.: 'stock.critical-level'
  name: string;
  /** Canais ligados por padrão nesta categoria. */
  defaultChannels: NotificationChannel[];
}

/** Um alerta a entregar (contrato, D-13). */
export interface SendNotificationInput {
  categoryId: string;
  clinicId: string;
  /** O Estoque decide quem recebe (pelo adaptador do IAM) e manda os ids dos usuários. */
  recipientUserIds: string[];
  title: string;
  body: string;
  /** Alertas com o mesmo groupKey podem ser juntados num resumo pela plataforma. */
  groupKey: string;
  /** Mesmo dedupeKey = mesmo alerta: a plataforma não pode entregá-lo duas vezes. */
  dedupeKey: string;
}

export interface NotificationsAdapter {
  /** D-12: registra (ou atualiza) uma categoria de alerta. */
  registerCategory(category: NotificationCategory): Promise<void>;

  /** D-13: envia um alerta. `deduplicated` é verdadeiro quando este dedupeKey já tinha sido enviado. */
  send(input: SendNotificationInput): Promise<{ notificationId: string; deduplicated: boolean }>;
}
