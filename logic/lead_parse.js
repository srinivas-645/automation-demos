// n8n Code node ("Run once for all items"), after the LLM HTTP Request.
// Never trusts the model blindly: unknown categories or unparseable output fall back
// to "warm" and are flagged for a human, so no lead is ever lost.

const ALLOWED = new Set(['hot', 'warm', 'cold', 'spam']);
// Form text is untrusted: escape it before it goes into the sales alert email.
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

return $input.all().map((item, i) => {
  const v = $('Validate lead').itemMatching(i).json;
  let ai = null;
  try {
    ai = JSON.parse(item.json.choices[0].message.content);
  } catch (e) {
    ai = null;
  }
  const cat = ai && String(ai.category || '').toLowerCase();
  let category = ALLOWED.has(cat) ? cat : 'warm';
  let reason = ALLOWED.has(cat) && ai.reason ? String(ai.reason).slice(0, 500)
    : 'AI response was unreadable, so this lead is flagged for manual review';
  let draft_reply = ai && typeof ai.draft_reply === 'string' ? ai.draft_reply.slice(0, 2000) : '';
  if (v.honeypot) {
    category = 'spam';
    reason = 'Hidden form field was filled (bot submission)';
    draft_reply = '';
  }
  const l = v.lead;
  const alert_subject = `Hot lead: ${l.name} (${l.company || 'no company'})`.replace(/[\r\n]+/g, ' ');
  const alert_html = `<div style="font-family:Arial,sans-serif;color:#222;max-width:640px">
<h2 style="color:#c0392b;margin:0 0 12px">Hot lead</h2>
<p><b>${esc(l.name)}</b> &lt;${esc(l.email)}&gt;${l.company ? ' · ' + esc(l.company) : ''}</p>
<p><b>Why hot:</b> ${esc(reason)}</p>
<p><b>Message:</b><br>${esc(l.message).replace(/\n/g, '<br>')}</p>
<p style="background:#f6f6f6;padding:10px;border-left:3px solid #2e86de"><b>Suggested reply (review before sending):</b><br>${esc(draft_reply)}</p></div>`;
  return { json: { ...l, category, reason, draft_reply, alert_subject, alert_html } };
});
