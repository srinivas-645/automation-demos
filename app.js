// Browser harness for the n8n demos. The workflow logic is NOT reimplemented here:
// logic/*.js are copies of the exact Code-node scripts used in the n8n workflows,
// executed with the same $input / $ interface n8n provides.
'use strict';

const $id = (x) => document.getElementById(x);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const todayUTC = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');

// ---- Run an n8n Code-node script with n8n-style globals ----
const scripts = {};
async function loadScripts() {
  for (const f of ['crm_report', 'lead_validate', 'lead_parse', 'invoice_email']) {
    const r = await fetch(`logic/${f}.js`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`could not load ${f}.js`);
    scripts[f] = await r.text();
  }
}
function runCode(name, items, { refs = {}, asOf } = {}) {
  const $input = { all: () => items.map((json) => ({ json })) };
  const $ = (node) => ({ itemMatching: (i) => ({ json: refs[node][i] }) });
  // eslint-disable-next-line no-new-func
  return new Function('$input', '$', 'REPORT_AS_OF', scripts[name])($input, $, asOf);
}
function showMail(frameId, html) {
  // Replace the frame each time: reusing a sandboxed iframe (esp. after display:none) can render blank.
  const old = $id(frameId);
  const f = old.cloneNode(false);
  f.removeAttribute('srcdoc');
  f.style.display = 'block';
  f.srcdoc = `<!doctype html><meta charset="utf-8"><body style="margin:12px">${html}</body>`;
  old.replaceWith(f);
}
function log(id, lines) { $id(id).textContent = lines.join('\n'); }

// ---- Tabs ----
function openTab(name) {
  const b = document.querySelector(`nav.tabs button[data-tab="${name}"]`);
  if (!b) return;
  document.querySelectorAll('nav.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('section.demo').forEach((s) => s.classList.toggle('on', s.id === name));
}
document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => {
  openTab(b.dataset.tab);
  history.replaceState(null, '', '#' + b.dataset.tab);
}));
// Deep links: .../#crm, .../#lead, .../#inv open that demo directly.
openTab((location.hash || '#crm').slice(1));

// ==================== DEMO 1: CRM report ====================
const CRM_ROWS = [ // same as make_sample_data.py: offsets in days relative to today
  ['D-201', 'Asha', 'Closed Won', '4200', 'USD', -25, -4, 'Northwind Studio'],
  ['D-202', 'Ravi', 'Closed Won', '1800', 'USD', -23, -3, 'Blue Harbor Cafe'],
  ['D-203', 'Asha', 'Proposal', '6500', 'USD', -15, null, 'Lakeside Dental'],
  ['D-204', 'Meera', 'Negotiation', '3100', 'usd', -13, null, 'Granite Logistics'],
  ['D-205', 'Ravi', 'Closed Lost', '2500', 'USD', -30, -2, 'Maple & Co'],
  ['D-206', 'Meera', 'Closed Won', '2,750', 'USD', -10, -1, 'Orbit Fitness'],
  ['D-207', 'Asha', 'Qualified', '1200', 'USD', -4, null, 'Harbor Freight Partners'],
  ['D-208', ' ravi ', 'Proposal', '', 'USD', -3, null, 'Summit Labs'],
  ['D-209', 'Meera', 'closed won', '900', 'USD', -7, -2, 'Cedar Clinic'],
  ['D-201', 'Asha', 'Closed Won', '4200', 'USD', -25, -4, 'Northwind Studio'],
  ['D-190', 'Asha', 'Closed Won', '5000', 'USD', -60, -20, 'Old Deal Ltd'],
];
function sampleCsv() {
  const t = todayUTC();
  const q = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ['deal_id,owner,stage,amount,currency,created_date,close_date,company'];
  for (const [id, o, s, a, c, co, cl, comp] of CRM_ROWS) {
    lines.push([id, o, s, a, c, iso(addDays(t, co)), cl === null ? '' : iso(addDays(t, cl)), comp].map(q).join(','));
  }
  return lines.join('\n');
}
function parseCsv(text) { // RFC4180-ish: quotes, escaped quotes, commas in quotes
  const rows = []; let row = []; let cell = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') inQ = false; else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!nonEmpty.length) return [];
  const head = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
function crmRun() {
  const t0 = performance.now();
  const rows = parseCsv($id('crmCsv').value);
  const steps = [`✔ Trigger: manual run (in production: every Monday 8:00)`,
    `✔ Read CRM export: ${rows.length} rows`, `✔ Parse CSV`];
  try {
    const [{ json }] = runCode('crm_report', rows);
    steps.push(`✔ Clean data & build report: ${json.summary.won_count} won, ${json.issues.length} data issue(s) fixed or flagged`);
    steps.push(`✔ Email sales heads: "${json.subject}"`);
    $id('crmSubj').textContent = 'Subject: ' + json.subject;
    showMail('crmMail', json.html);
  } catch (e) {
    steps.push('✖ Error: ' + e.message);
  }
  steps.push(`Done in ${Math.max(1, Math.round(performance.now() - t0))} ms`);
  log('crmLog', steps);
}

// ==================== DEMO 2: Lead triage ====================
// Simulated AI: identical rules to the mock model used in automated tests (mock-llm/server.py).
// The real workflow sends the lead to an LLM with the prompt shown in the workflow file.
const HOT = /\b(budget|asap|this week|urgent|quote|ready to|contract|sign)\b/i;
const SPAM = /\b(seo services|crypto|backlinks|guest post|casino)\b/i;
const COLD = /\b(just curious|student|someday|maybe later|no budget)\b/i;
function simulatedAI(text) {
  let r;
  if (SPAM.test(text)) r = { category: 'spam', reason: 'Unsolicited sales pitch.', draft_reply: '' };
  else if (HOT.test(text)) r = { category: 'hot', reason: 'Mentions budget/timeline; ready to buy.', draft_reply: 'Thanks for the details! I can share a fixed quote today. Could we do a 15-minute call tomorrow to confirm scope?' };
  else if (COLD.test(text)) r = { category: 'cold', reason: 'Early research, no buying signal.', draft_reply: "Thanks for reaching out! Here's an overview of how we work. Happy to help whenever you're ready." };
  else r = { category: 'warm', reason: 'Relevant need, no timeline yet.', draft_reply: "Thanks for your message! Could you share a bit more about your current process and when you'd like this running?" };
  return { choices: [{ message: { content: JSON.stringify(r) } }] };
}
const PRESETS = {
  hot: ['Priya Nair', 'priya@acme.example.com', 'Acme Interiors', 'We need our HubSpot deals turned into a weekly report. Budget approved, want it live this week.'],
  warm: ['Tom Becker', 'tom@example.org', '', 'We get lots of form leads and sort them by hand. Could this be automated?'],
  cold: ['Sam Lee', 'sam@example.net', '', 'Just curious how n8n works, I am a student.'],
  spam: ['Growth Team', 'offers@spam.example', 'RankFast', 'We offer SEO services and backlinks for your website! Reply for prices.'],
  bad: ['', 'not-an-email', '', 'hi'],
};
const leadsDb = [];
function setPreset(k) {
  const [n, e, c, m] = PRESETS[k];
  $id('lName').value = n; $id('lEmail').value = e; $id('lCompany').value = c; $id('lMsg').value = m; $id('lBot').checked = false;
}
function leadRun() {
  const body = { name: $id('lName').value, email: $id('lEmail').value, company: $id('lCompany').value, message: $id('lMsg').value };
  if ($id('lBot').checked) body.website = 'http://bot-filled.example';
  const steps = ['✔ Webhook received POST /webhook/lead-intake'];
  const [v] = runCode('lead_validate', [{ body }]).map((x) => x.json);
  $id('leadSubj').textContent = ''; $id('leadMail').style.display = 'none';
  if (!v.valid) {
    steps.push('✔ Validate lead → invalid', '✔ Reply 400');
    $id('leadResult').innerHTML = `<b>HTTP 400</b>: the form shows the visitor what to fix:<pre class="log">${esc(JSON.stringify({ status: 'invalid', errors: v.errors }, null, 2))}</pre>Nothing was stored, and no AI call was made.`;
    log('leadLog', steps); return;
  }
  steps.push('✔ Validate lead → valid', '✔ Classify with AI (simulated in this demo)');
  const lead = v.lead;
  const aiResp = simulatedAI(`Name: ${lead.name}\nCompany: ${lead.company}\nMessage: ${lead.message}`);
  const [r] = runCode('lead_parse', [aiResp], { refs: { 'Validate lead': [v] } }).map((x) => x.json);
  steps.push(`✔ Check AI result → ${r.category}`);
  leadsDb.push({ id: leadsDb.length + 1, ...r });
  steps.push(`✔ Log lead to database (row #${leadsDb.length})`, '✔ Reply 200');
  $id('leadTable').querySelector('tbody').innerHTML = leadsDb.slice().reverse().map((l) =>
    `<tr><td>${l.id}</td><td>${esc(l.name)}</td><td><span class="badge b-${l.category}">${l.category}</span></td><td>${esc(l.reason)}</td></tr>`).join('');
  let html = `<b>HTTP 200</b>: <span class="badge b-${r.category}">${r.category}</span> ${esc(r.reason)}`;
  if (r.category === 'hot') {
    steps.push('✔ Is hot? → yes', '✔ Alert sales: email sent to sales@…');
    $id('leadSubj').textContent = 'Alert email · Subject: ' + r.alert_subject;
    showMail('leadMail', r.alert_html);
    html += '<br>Sales got an instant alert with a suggested reply (below).';
  } else {
    steps.push('✔ Is hot? → no (logged only, no alert)');
    if (r.draft_reply) html += `<br><br><b>Drafted reply</b> (saved with the lead):<br><i>${esc(r.draft_reply)}</i>`;
  }
  $id('leadResult').innerHTML = html;
  log('leadLog', steps);
}

// ==================== DEMO 3: Invoice reminders ====================
const INV_SEED = [ // offsets relative to today, same as db/init.sql
  ['INV-1001', 'Northwind Studio', 'ap@northwind.example.com', 1200.00, 3, false],
  ['INV-1002', 'Blue Harbor Cafe', 'owner@blueharbor.example.com', 340.00, 0, false],
  ['INV-1003', 'Lakeside Dental', 'billing@lakeside.example.org', 890.50, -7, false],
  ['INV-1004', 'Granite Logistics', 'finance@granite.example.com', 2100.00, -2, false],
  ['INV-1005', 'Maple & Co', 'hello@maple.example.com', 450.00, -7, true],
  ['INV-1006', 'Orbit Fitness', 'accounts@orbit.example.com', 99.00, 10, false],
];
let invToday; let invoices;
const STAGE_LABEL = { pre_due: 'Friendly reminder (before due)', due: 'Due reminder', overdue_7: 'Overdue (7+ days)' };
function invReset() {
  invToday = todayUTC();
  invoices = INV_SEED.map(([no, name, email, amount, off, paid]) => ({ invoice_no: no, client_name: name, client_email: email, amount, currency: 'USD', due_date: iso(addDays(invToday, off)), paid, last_reminder: null }));
  renderInv(); log('invLog', ['Press Run.']); $id('invMails').textContent = 'None yet.';
}
function renderInv() {
  $id('invToday').textContent = iso(invToday);
  $id('invTable').querySelector('tbody').innerHTML = invoices.map((v, i) => `<tr>
    <td>${esc(v.invoice_no)}</td><td>${esc(v.client_name)}</td><td class="num">$${v.amount.toFixed(2)}</td>
    <td><input type="date" data-i="${i}" data-f="due_date" value="${v.due_date}"></td>
    <td><input type="checkbox" data-i="${i}" data-f="paid" ${v.paid ? 'checked' : ''}></td>
    <td>${v.last_reminder ? STAGE_LABEL[v.last_reminder] : '—'}</td></tr>`).join('');
}
$id('invTable').addEventListener('change', (e) => {
  const i = e.target.dataset.i; const f = e.target.dataset.f;
  if (i === undefined) return;
  if (f === 'paid') invoices[i].paid = e.target.checked;
  if (f === 'due_date' && e.target.value) { invoices[i].due_date = e.target.value; invoices[i].last_reminder = null; }
  renderInv();
});
// Same rules as the workflow's SQL query ("Find invoices needing a reminder").
const RANK = { pre_due: 1, due: 2, overdue_7: 3 };
function findDue() {
  return invoices.filter((v) => !v.paid).map((v) => {
    const due = new Date(v.due_date + 'T00:00:00Z');
    const daysOver = Math.round((invToday - due) / 86400000);
    const rnk = daysOver >= 7 ? 3 : daysOver >= 0 ? 2 : daysOver >= -3 ? 1 : 0;
    const stage = Object.keys(RANK).find((k) => RANK[k] === rnk);
    return { v, rnk, stage, daysOver };
  }).filter((x) => x.rnk > (RANK[x.v.last_reminder] || 0))
    .sort((a, b) => a.v.due_date.localeCompare(b.v.due_date));
}
function invRun() {
  const steps = [`✔ Trigger: daily 9:00 check for ${iso(invToday)}`];
  const due = findDue();
  steps.push(`✔ Find invoices needing a reminder: ${due.length} found` +
    (invoices.some((v) => v.paid) ? ' (paid invoices are skipped)' : ''));
  if (!due.length) {
    steps.push('Nothing to send. Every unpaid invoice already got the reminder for its current stage.');
    log('invLog', steps); $id('invMails').textContent = 'No emails sent this run.'; return;
  }
  const items = due.map(({ v, stage, daysOver }) => ({ ...v, amount: String(v.amount), stage, days_overdue: daysOver }));
  const mails = runCode('invoice_email', items).map((x) => x.json);
  steps.push(`✔ Write reminder ×${mails.length}`, `✔ Send reminder ×${mails.length}`);
  for (const m of mails) invoices.find((v) => v.invoice_no === m.invoice_no).last_reminder = m.stage;
  steps.push(`✔ Record reminder sent ×${mails.length} (prevents duplicates)`);
  renderInv(); log('invLog', steps);
  $id('invMails').innerHTML = mails.map((m, i) => `<div class="mailhead"><b>To:</b> ${esc(m.to)} · <b>Subject:</b> ${esc(m.subject)}</div><iframe class="mail" id="im${i}" sandbox style="height:190px" title="Reminder preview"></iframe>`).join('');
  mails.forEach((m, i) => showMail('im' + i, m.html));
}

// ---- Init ----
(async function init() {
  try {
    await loadScripts();
  } catch (e) {
    document.querySelector('main').insertAdjacentHTML('afterbegin', `<p class="note">Could not load the workflow code (${esc(e.message)}). Please reload.</p>`);
    return;
  }
  $id('crmCsv').value = sampleCsv();
  $id('crmRun').onclick = crmRun;
  $id('crmReset').onclick = () => { $id('crmCsv').value = sampleCsv(); crmRun(); };
  document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => setPreset(b.dataset.p)));
  setPreset('hot');
  $id('leadRun').onclick = leadRun;
  $id('invRun').onclick = invRun;
  $id('invNext').onclick = () => { invToday = addDays(invToday, 1); renderInv(); log('invLog', [`Moved to ${iso(invToday)}. Press Run.`]); };
  $id('invReset').onclick = invReset;
  invReset();
  crmRun();
}());
