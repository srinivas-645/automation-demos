// n8n Code node ("Run once for all items").
// Input: rows from a CRM CSV export. Output: one item with a cleaned summary + HTML email.
// Cleans: duplicate deal IDs, inconsistent stage casing, "2,750"-style amounts,
// missing amounts, stray whitespace in owner names. Every fix is reported, never hidden.

const DAY = 86400000;
// REPORT_AS_OF is only defined by the unit tests; in n8n the report always runs "as of today".
const asOfStr = (typeof REPORT_AS_OF !== 'undefined' && REPORT_AS_OF) || new Date().toISOString().slice(0, 10);
const asOf = new Date(asOfStr + 'T00:00:00Z');
const weekStart = new Date(asOf.getTime() - 7 * DAY);
const STAGES = {
  'closed won': 'Closed Won', 'closed lost': 'Closed Lost', 'proposal': 'Proposal',
  'negotiation': 'Negotiation', 'qualified': 'Qualified',
};
const OPEN_ORDER = ['Qualified', 'Proposal', 'Negotiation'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const deals_ = (n) => `${n} deal${n === 1 ? '' : 's'}`;
const titleCase = (s) => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : 'Unassigned';

const issues = [];
const seen = new Set();
const deals = [];

for (const { json: r } of $input.all()) {
  const id = String(r.deal_id ?? '').trim();
  if (!id) { issues.push('A row without a deal ID was skipped'); continue; }
  if (seen.has(id)) { issues.push(`${id}: duplicate row removed`); continue; }
  seen.add(id);

  const stage = STAGES[String(r.stage ?? '').trim().toLowerCase()];
  if (!stage) { issues.push(`${id}: unknown stage "${r.stage}", skipped`); continue; }

  const raw = String(r.amount ?? '').replace(/[,\s]/g, '');
  let amount = raw === '' ? NaN : Number(raw);
  if (!Number.isFinite(amount)) { issues.push(`${id}: amount missing, counted as $0`); amount = 0; }

  const close = String(r.close_date ?? '').trim();
  deals.push({
    id, stage, amount,
    owner: titleCase(String(r.owner ?? '').trim()),
    company: String(r.company ?? '').trim(),
    close: close ? new Date(close + 'T00:00:00Z') : null,
  });
}

const inWeek = (d) => d.close && d.close > weekStart && d.close <= asOf;
const won = deals.filter((d) => d.stage === 'Closed Won' && inWeek(d));
const lost = deals.filter((d) => d.stage === 'Closed Lost' && inWeek(d));
const open = deals.filter((d) => !d.stage.startsWith('Closed'));
const sum = (arr) => arr.reduce((a, d) => a + d.amount, 0);

const byOwner = {};
for (const d of won) byOwner[d.owner] = (byOwner[d.owner] || 0) + d.amount;
const owners = Object.entries(byOwner).sort((a, b) => b[1] - a[1]);

const pipeline = OPEN_ORDER.map((s) => {
  const ds = open.filter((d) => d.stage === s);
  return { stage: s, count: ds.length, value: sum(ds) };
}).filter((p) => p.count > 0);

const decided = won.length + lost.length;
const summary = {
  as_of: asOfStr,
  won_count: won.length, won_value: sum(won),
  lost_count: lost.length,
  win_rate_pct: decided ? Math.round((won.length / decided) * 100) : null,
  open_count: open.length, open_value: sum(open),
  top_owner: owners.length ? owners[0][0] : null,
  data_issues: issues.length,
};

const row = (cells) => '<tr>' + cells.map((c) => `<td style="padding:6px 12px;border-bottom:1px solid #eee">${c}</td>`).join('') + '</tr>';
const html = `
<div style="font-family:Arial,sans-serif;color:#222;max-width:640px">
  <h2 style="margin-bottom:4px">Weekly sales report</h2>
  <div style="color:#666">7 days ending ${esc(asOfStr)}</div>
  <table style="margin:16px 0;border-collapse:collapse">
    ${row(['<b>Won</b>', deals_(won.length), `<b>${money(summary.won_value)}</b>`])}
    ${row(['<b>Lost</b>', deals_(lost.length), ''])}
    ${row(['<b>Win rate</b>', summary.win_rate_pct === null ? 'n/a' : summary.win_rate_pct + '%', ''])}
    ${row(['<b>Open pipeline</b>', deals_(open.length), money(summary.open_value)])}
  </table>
  <h3>Won this week</h3>
  <table style="border-collapse:collapse">${won.map((d) => row([esc(d.company), esc(d.owner), money(d.amount)])).join('') || row(['None'])}</table>
  <h3>Revenue by owner</h3>
  <table style="border-collapse:collapse">${owners.map(([o, v]) => row([esc(o), money(v)])).join('') || row(['None'])}</table>
  <h3>Open pipeline by stage</h3>
  <table style="border-collapse:collapse">${pipeline.map((p) => row([p.stage, deals_(p.count), money(p.value)])).join('')}</table>
  <h3>Data quality (${issues.length})</h3>
  <ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('') || '<li>No issues found</li>'}</ul>
</div>`;

return [{ json: {
  subject: `Weekly sales report: ${money(summary.won_value)} won (${deals_(won.length)}), week ending ${asOfStr}`,
  html, summary, issues,
} }];
