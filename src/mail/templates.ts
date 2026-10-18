import { PRODUCT_NAME, ROLE_LABELS, type Role } from '@stayledger/contracts';
import type { MailMessage } from './mail.service.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface Layout {
  to: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  footnote?: string;
}

/** Plain, accessible transactional email with a text alternative. */
function render({ to, subject, greeting, paragraphs, action, footnote }: Layout): MailMessage {
  const text = [
    greeting,
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...(action ? [`${action.label}: ${action.url}`, ''] : []),
    ...(footnote ? [footnote, ''] : []),
    `— ${PRODUCT_NAME}`,
  ].join('\n');

  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#115E59;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(action.label)}</a></p>
       <p style="color:#57534E;font-size:13px">Or paste this link into your browser:<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>`
    : '';
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#F5F5F0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1C1917">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px">
    <p style="font-weight:700;font-size:15px;margin:0 0 24px">${PRODUCT_NAME}</p>
    <div style="background:#ffffff;border:1px solid #E7E5E4;border-radius:12px;padding:28px">
      <p style="margin:0 0 16px">${escapeHtml(greeting)}</p>
      ${paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.55">${escapeHtml(p)}</p>`).join('')}
      ${button}
      ${footnote ? `<p style="color:#57534E;font-size:13px;margin:16px 0 0">${escapeHtml(footnote)}</p>` : ''}
    </div>
  </div></body></html>`;
  return { to, subject, text, html };
}

export const mailTemplates = {
  verifyEmail(to: string, name: string, url: string): MailMessage {
    return render({
      to,
      subject: `Confirm your email for ${PRODUCT_NAME}`,
      greeting: `Hi ${name},`,
      paragraphs: [
        'Confirm your email address to finish creating your account. The link expires in 24 hours.',
        'The link asks for the password you chose when you signed up, so only you can finish. If you do not remember it, reset your password from that page instead.',
      ],
      action: { label: 'Confirm email', url },
      footnote: 'If you did not sign up, you can ignore this email.',
    });
  },

  accountExists(to: string, name: string, signInUrl: string, resetUrl: string): MailMessage {
    return render({
      to,
      subject: `You already have a ${PRODUCT_NAME} account`,
      greeting: `Hi ${name},`,
      paragraphs: [
        'Someone tried to create an account with this email address, but you already have one.',
        `If it was you, sign in instead. If you have forgotten your password, reset it here: ${resetUrl}`,
      ],
      action: { label: 'Sign in', url: signInUrl },
      footnote: 'If it was not you, no action is needed. Your account is unchanged.',
    });
  },

  resetPassword(to: string, name: string, url: string): MailMessage {
    return render({
      to,
      subject: `Reset your ${PRODUCT_NAME} password`,
      greeting: `Hi ${name},`,
      paragraphs: [
        'We received a request to reset your password. The link expires in 1 hour and can be used once.',
        'Resetting your password signs you out on every device.',
      ],
      action: { label: 'Choose a new password', url },
      footnote: 'If you did not ask for this, ignore this email; your password stays the same.',
    });
  },

  invitation(
    to: string,
    inviterName: string,
    organizationName: string,
    role: Role,
    url: string,
  ): MailMessage {
    return render({
      to,
      subject: `${inviterName} invited you to ${organizationName} on ${PRODUCT_NAME}`,
      greeting: 'Hello,',
      paragraphs: [
        `${inviterName} invited you to join the ${organizationName} workspace as ${ROLE_LABELS[role]}.`,
        'The invitation expires in 7 days.',
      ],
      action: { label: 'View invitation', url },
      footnote: 'If you were not expecting this invitation, you can ignore this email.',
    });
  },

  alert(
    to: string,
    organizationName: string,
    title: string,
    message: string,
    url: string,
  ): MailMessage {
    return render({
      to,
      subject: `[${organizationName}] ${title}`,
      greeting: 'Hello,',
      paragraphs: [message],
      action: { label: 'Open in Stayledger', url },
      footnote:
        'You receive these emails for critical alerts in workspaces where you manage operations.',
    });
  },
};
