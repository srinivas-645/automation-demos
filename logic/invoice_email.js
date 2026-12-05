// n8n Code node ("Run once for all items"), after the "invoices due for a reminder" query.
// Writes a polite, stage-appropriate reminder per invoice.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEMPLATES = {
  pre_due: {
    subject: (r) => `Friendly reminder: invoice ${r.invoice_no} is due on ${r.due_date}`,
    body: (r, amt) => `This is a friendly reminder that invoice <b>${esc(r.invoice_no)}</b> for <b>${amt}</b> is due on <b>${esc(r.due_date)}</b>. If it's already scheduled, thank you, and please ignore this note.`,
  },
  due: {
    subject: (r) => `Invoice ${r.invoice_no} is now due`,
    body: (r, amt) => `Invoice <b>${esc(r.invoice_no)}</b> for <b>${amt}</b> was due on <b>${esc(r.due_date)}</b>. Could you let us know when we can expect payment? If you've already paid, thank you, and please reply so we can update our records.`,
  },
  overdue_7: {
    subject: (r) => `Overdue: invoice ${r.invoice_no} (${r.days_overdue} days)`,
    body: (r, amt) => `Invoice <b>${esc(r.invoice_no)}</b> for <b>${amt}</b> is now <b>${esc(r.days_overdue)} days overdue</b> (due ${esc(r.due_date)}). Please arrange payment at your earliest convenience, or reply if there's an issue with the invoice that we can help resolve.`,
  },
};

return $input.all().map(({ json: r }) => {
  const t = TEMPLATES[r.stage];
  if (!t) throw new Error(`Unknown reminder stage "${r.stage}" for ${r.invoice_no}`);
  const amt = `${r.currency} ${Number(r.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return { json: {
    invoice_no: r.invoice_no,
    stage: r.stage,
    to: r.client_email,
    subject: t.subject(r),
    html: `<div style="font-family:Arial,sans-serif;color:#222">
<p>Hello ${esc(r.client_name)} team,</p>
<p>${t.body(r, amt)}</p>
<p>Thank you,<br>Accounts team</p></div>`,
  } };
});
