export interface EmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
}

export async function sendResendEmail(
  resendApiKey: string | undefined,
  opts: EmailOptions
): Promise<{ sent: boolean; skipped?: boolean }> {
  if (!resendApiKey) {
    return { sent: false, skipped: true };
  }
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: opts.from ?? (process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'),
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        ...(opts.html ? { html: opts.html } : {}),
      }),
    });
    return { sent: resp.ok };
  } catch {
    return { sent: false };
  }
}
