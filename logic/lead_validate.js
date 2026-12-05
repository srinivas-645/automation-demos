// n8n Code node ("Run once for all items"), directly after the Webhook.
// Validates and normalises a website lead-form submission before any AI call.
// "website" is a hidden honeypot field: humans leave it empty, bots fill it.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => String(v ?? '').trim().slice(0, max);

return $input.all().map(({ json }) => {
  const b = (json && json.body) || {};
  const lead = {
    name: clean(b.name, 100),
    email: clean(b.email, 200).toLowerCase(),
    company: clean(b.company, 150),
    message: clean(b.message, 4000),
  };
  const errors = [];
  if (!lead.name) errors.push('name is required');
  if (!EMAIL.test(lead.email)) errors.push('a valid email is required');
  if (lead.message.length < 10) errors.push('message must be at least 10 characters');
  return { json: { valid: errors.length === 0, errors, honeypot: clean(b.website, 200) !== '', lead } };
});
