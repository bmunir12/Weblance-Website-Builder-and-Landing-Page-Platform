import { db } from './db';
import { getEnv } from './env';
import { enqueueJob, processJobsOnce, registerJobHandler } from './jobs';

export const EMAIL_SEND_JOB = 'email.send';

export interface TransactionalEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
  template?: string;
}

/**
 * Persists an email in the outbox and enqueues delivery as a background job.
 * The email row is the source of truth (and what the E2E suite reads tokens from).
 */
export async function sendTransactionalEmail(input: TransactionalEmailInput): Promise<{ messageId: string }> {
  const message = await db.emailMessage.create({
    data: {
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text ?? null,
      template: input.template ?? null,
      status: 'QUEUED',
    },
    select: { id: true },
  });

  await enqueueJob({
    type: EMAIL_SEND_JOB,
    payload: { messageId: message.id },
    maxAttempts: 5,
  });

  // With the local transport there is no external dependency, so deliver inline
  // to keep development and tests free of a separately running worker process.
  // The web process never imports the worker entrypoint, so the mailer must
  // make sure its own job handler is registered before draining the queue.
  if (getEnv().MAIL_TRANSPORT === 'local') {
    registerMailerJobHandlers();
    await processJobsOnce('inline-mailer', 10);
  }

  return { messageId: message.id };
}

/**
 * Delivers a queued EmailMessage using the configured transport.
 * - local: marks the message SENT and logs it (no external delivery).
 * - smtp: intentionally not enabled until the SMTP adapter ships; the job fails
 *         loudly and is retried/dead-lettered rather than being silently dropped.
 */
export async function deliverEmailMessage(messageId: string): Promise<void> {
  const message = await db.emailMessage.findUnique({ where: { id: messageId } });
  if (!message) throw new Error(`Email message ${messageId} not found.`);
  if (message.status === 'SENT') return;

  const env = getEnv();
  try {
    if (env.MAIL_TRANSPORT === 'local') {
      console.log(`[mail:local] to=${message.to} subject="${message.subject}" id=${message.id}`);
    } else if (env.MAIL_TRANSPORT === 'smtp') {
      throw new Error('SMTP transport is not enabled in this build. Set MAIL_TRANSPORT=local or configure an SMTP adapter.');
    } else {
      throw new Error(`Unsupported MAIL_TRANSPORT "${String(env.MAIL_TRANSPORT)}".`);
    }
    await db.emailMessage.update({
      where: { id: message.id },
      data: { status: 'SENT', sentAt: new Date(), attempts: { increment: 1 }, error: null },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await db.emailMessage.update({
      where: { id: message.id },
      data: { status: 'FAILED', attempts: { increment: 1 }, error: reason },
    });
    throw error;
  }
}

let registered = false;

/** Registers job handlers owned by the mailer (called by the worker entrypoint). */
export function registerMailerJobHandlers(): void {
  if (registered) return;
  registered = true;
  registerJobHandler(EMAIL_SEND_JOB, async (payload) => {
    const messageId = typeof payload.messageId === 'string' ? payload.messageId : '';
    if (!messageId) throw new Error('email.send job is missing messageId.');
    await deliverEmailMessage(messageId);
  });
}
