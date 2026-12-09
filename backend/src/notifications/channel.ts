/** A rendered message, ready for any channel. Channels use the parts they support. */
export interface OutgoingMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Files sent with the message (email only). */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/**
 * One way of delivering notifications (email today). A WhatsApp or SMS channel implements the
 * same interface and is registered in notificationService, without touching the callers.
 */
export interface NotificationChannel {
  /** Stored in notification_log.channel, e.g. 'email'. */
  readonly name: string;
  /** False when required settings are missing; callers skip sending instead of failing. */
  isConfigured(): boolean;
  /** Delivers one message. Throws on failure — notificationService catches and records it. */
  send(message: OutgoingMessage): Promise<void>;
}
