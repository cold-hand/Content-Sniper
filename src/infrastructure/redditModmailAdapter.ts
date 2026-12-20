import type { ModmailPort } from "../application/ports.js";
import type { ModmailAlert } from "../domain/types.js";

export interface DevvitModMailClient {
  createModNotification(params: {
    subject: string;
    bodyMarkdown: string;
    subredditId: `t5_${string}`;
  }): Promise<string>;
}

/**
 * Infrastructure adapter delivering Modmail notifications via Devvit's ModMailService.
 */
export class DevvitModmailAdapter implements ModmailPort {
  private readonly modMail: DevvitModMailClient;

  constructor(modMail: DevvitModMailClient) {
    this.modMail = modMail;
  }

  async sendNotification(subredditId: `t5_${string}`, alert: ModmailAlert): Promise<string> {
    return this.modMail.createModNotification({
      subredditId,
      subject: alert.subject,
      bodyMarkdown: alert.bodyMarkdown,
    });
  }
}
