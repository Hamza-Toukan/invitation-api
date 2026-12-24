import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { NotificationProvider, SendNotificationResult } from './notification-provider.interface';

@Injectable()
export class HttpNotificationProvider implements NotificationProvider {
  private async send(channel: 'SMS' | 'WHATSAPP', phoneNumber: string, payload: Record<string, unknown>, dispatchId?: string): Promise<SendNotificationResult> {
    const url = process.env.NOTIFICATION_DELIVERY_URL;
    if (!url || (process.env.NODE_ENV === 'production' && !url.startsWith('https://'))) {
      throw new ServiceUnavailableException('Notification provider is not configured securely');
    }
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.NOTIFICATION_DELIVERY_TOKEN ? { Authorization: `Bearer ${process.env.NOTIFICATION_DELIVERY_TOKEN}` } : {}),
        ...(dispatchId ? { 'Idempotency-Key': dispatchId } : {}),
      },
      body: JSON.stringify({ channel, phoneNumber, ...payload, ...(dispatchId ? { dispatchId } : {}) }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (dispatchId && (response.status >= 500 || response.status === 408 || response.status === 409)) {
        throw new Error('Gateway outcome could not be confirmed');
      }
      return { success: false, error: `Provider returned ${response.status}` };
    }
    const data = await response.json().catch(() => null) as { messageId?: string; success?: boolean } | null;
    if (data?.success === false) return { success: false, error: 'Provider rejected the message' };
    return { success: true, messageId: typeof data?.messageId === 'string' ? data.messageId : undefined };
  }

  sendSms(phoneNumber: string, message: string) {
    return this.send('SMS', phoneNumber, { message });
  }

  sendWhatsApp(phoneNumber: string, templateName: string, parameters: Record<string, string>, dispatchId?: string) {
    return this.send('WHATSAPP', phoneNumber, { templateName, parameters }, dispatchId);
  }
}
