import nodemailer from 'nodemailer';

export type PriceChangeRecord = {
  player_id: number;
  web_name: string;
  team_short_name: string;
  change_type: 'Riser' | 'Faller' | string;
  price_change: number;
  now_cost: number;
  selected_by_percent: string | number;
  change_date: string;
};

export type EmailSendResult = {
  sent: boolean;
  provider: 'resend' | 'smtp' | 'none';
  recipient: string;
  messageId?: string;
  error?: string;
};

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateIndonesian(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildRowsHtml(records: PriceChangeRecord[], isRiser: boolean): string {
  if (records.length === 0) {
    return `<tr><td colspan="5" style="padding:14px;text-align:center;color:#64748b;font-size:13px;">Tidak ada pemain ${isRiser ? 'naik' : 'turun'} harga hari ini.</td></tr>`;
  }

  return records
    .map((p) => {
      const delta = Math.abs(Number(p.price_change)).toFixed(1);
      const nowCost = Number(p.now_cost).toFixed(1);
      const ownership = escapeHtml(p.selected_by_percent ?? '0.0');
      const badgeColor = isRiser ? '#059669' : '#e11d48';
      const badgeBg = isRiser ? '#ecfdf5' : '#fff1f2';
      const arrow = isRiser ? '+' : '-';

      return `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:10px 12px;font-weight:700;color:#0f172a;font-size:13px;">${escapeHtml(p.web_name)}</td>
          <td style="padding:10px 12px;color:#475569;font-size:12px;font-weight:600;">${escapeHtml(p.team_short_name || '-')}</td>
          <td style="padding:10px 12px;color:#0f172a;font-family:monospace;font-size:13px;">&pound;${escapeHtml(nowCost)}m</td>
          <td style="padding:10px 12px;font-family:monospace;font-size:12px;font-weight:700;">
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${badgeBg};color:${badgeColor};">
              ${arrow}&pound;${escapeHtml(delta)}m
            </span>
          </td>
          <td style="padding:10px 12px;color:#64748b;font-size:12px;text-align:right;">${ownership}%</td>
        </tr>
      `;
    })
    .join('');
}

function buildPlainText(dateLabel: string, risers: PriceChangeRecord[], fallers: PriceChangeRecord[]): string {
  const formatLine = (p: PriceChangeRecord, sign: string) =>
    `- ${p.web_name} (${p.team_short_name || '-'}) | £${Number(p.now_cost).toFixed(1)}m (${sign}£${Math.abs(Number(p.price_change)).toFixed(1)}m) | Own: ${p.selected_by_percent ?? '0.0'}%`;

  const riserLines = risers.length > 0 ? risers.map((p) => formatLine(p, '+')).join('\n') : '- Tidak ada';
  const fallerLines = fallers.length > 0 ? fallers.map((p) => formatLine(p, '-')).join('\n') : '- Tidak ada';

  return [
    `ERA SUPER LEAGUE — Catatan Perubahan Harga FPL (${dateLabel})`,
    '',
    `PEMAIN NAIK HARGA (${risers.length}):`,
    riserLines,
    '',
    `PEMAIN TURUN HARGA (${fallers.length}):`,
    fallerLines,
    '',
    'Data otomatis tercatat ke Supabase dari FPL API.',
  ].join('\n');
}

function buildHtmlEmail(dateLabel: string, risers: PriceChangeRecord[], fallers: PriceChangeRecord[]): string {
  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #cbd5e1;">
    <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
      <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:#f5c451;text-transform:uppercase;">Era Super League • FPL Price Changes</div>
      <h1 style="margin:6px 0 4px;font-size:20px;line-height:1.3;">Laporan Perubahan Harga Pemain</h1>
      <div style="font-size:13px;color:#94a3b8;">Tanggal: ${escapeHtml(dateLabel)} (Data Tersimpan ke Supabase)</div>
    </div>

    <div style="padding:20px 24px;">
      <div style="display:flex;gap:12px;margin-bottom:20px;">
        <div style="flex:1;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#047857;text-transform:uppercase;">Naik Harga</div>
          <div style="font-size:22px;font-weight:900;color:#065f46;margin-top:2px;">${risers.length} Pemain</div>
        </div>
        <div style="flex:1;background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#be123c;text-transform:uppercase;">Turun Harga</div>
          <div style="font-size:22px;font-weight:900;color:#9f1239;margin-top:2px;">${fallers.length} Pemain</div>
        </div>
      </div>

      <h2 style="font-size:15px;color:#047857;margin:18px 0 8px;">▲ Pemain Naik Harga (${risers.length})</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;">
            <th style="padding:8px 12px;">Pemain</th>
            <th style="padding:8px 12px;">Klub</th>
            <th style="padding:8px 12px;">Harga</th>
            <th style="padding:8px 12px;">Perubahan</th>
            <th style="padding:8px 12px;text-align:right;">Own %</th>
          </tr>
        </thead>
        <tbody>
          ${buildRowsHtml(risers, true)}
        </tbody>
      </table>

      <h2 style="font-size:15px;color:#be123c;margin:24px 0 8px;">▼ Pemain Turun Harga (${fallers.length})</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;">
            <th style="padding:8px 12px;">Pemain</th>
            <th style="padding:8px 12px;">Klub</th>
            <th style="padding:8px 12px;">Harga</th>
            <th style="padding:8px 12px;">Perubahan</th>
            <th style="padding:8px 12px;text-align:right;">Own %</th>
          </tr>
        </thead>
        <tbody>
          ${buildRowsHtml(fallers, false)}
        </tbody>
      </table>

      <p style="margin:22px 0 0;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:14px;">
        Email ini dikirim otomatis setelah data perubahan harga FPL berhasil dicatat ke database Supabase (Era Super League).
      </p>
    </div>
  </div>
</body>
</html>`;
}

export async function sendPriceChangeEmail(params: {
  dateStr: string;
  risers: PriceChangeRecord[];
  fallers: PriceChangeRecord[];
}): Promise<EmailSendResult> {
  const recipient = (process.env.PRICE_CHANGE_NOTIFY_EMAIL || 'agus.triyono@gmail.com').trim();
  if (!EMAIL_REGEX.test(recipient)) {
    return {
      sent: false,
      provider: 'none',
      recipient,
      error: 'Alamat email penerima PRICE_CHANGE_NOTIFY_EMAIL tidak valid.',
    };
  }

  const sortByOwnershipDesc = (a: PriceChangeRecord, b: PriceChangeRecord) =>
    Number(b.selected_by_percent || 0) - Number(a.selected_by_percent || 0);

  const risers = [...params.risers].sort(sortByOwnershipDesc);
  const fallers = [...params.fallers].sort(sortByOwnershipDesc);
  const dateLabel = formatDateIndonesian(params.dateStr);
  const subject = `[FPL Price Changes] ${dateLabel}: ${risers.length} Naik, ${fallers.length} Turun`;
  const html = buildHtmlEmail(dateLabel, risers, fallers);
  const text = buildPlainText(dateLabel, risers, fallers);

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const from = (process.env.RESEND_FROM_EMAIL || 'Era Super League <onboarding@resend.dev>').trim();
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [recipient],
          subject,
          html,
          text,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          sent: false,
          provider: 'resend',
          recipient,
          error: payload?.message || `Resend HTTP ${response.status}`,
        };
      }

      return {
        sent: true,
        provider: 'resend',
        recipient,
        messageId: payload?.id,
      };
    } catch (err: any) {
      return {
        sent: false,
        provider: 'resend',
        recipient,
        error: err?.message || 'Gagal menghubungi Resend API.',
      };
    }
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const rawSmtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && rawSmtpPass) {
    const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const smtpPass = host.toLowerCase().includes('gmail')
      ? rawSmtpPass.replace(/\s+/g, '')
      : rawSmtpPass;
    const from = (process.env.SMTP_FROM_EMAIL || `Era Super League <${smtpUser}>`).trim();

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: port === 587,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from,
        to: recipient,
        subject,
        text,
        html,
      });

      return {
        sent: true,
        provider: 'smtp',
        recipient,
        messageId: info?.messageId,
      };
    } catch (err: any) {
      return {
        sent: false,
        provider: 'smtp',
        recipient,
        error: err?.message || 'Gagal mengirim email melalui SMTP.',
      };
    }
  }

  return {
    sent: false,
    provider: 'none',
    recipient,
    error: 'RESEND_API_KEY atau SMTP_USER/SMTP_PASS belum dikonfigurasi di environment variables.',
  };
}
