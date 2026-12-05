# n8n automation demos

Interactive demos of three n8n business workflows. They're sample projects with fictional data.

**Live demo:** https://srinivas-645.github.io/automation-demos/

| Workflow | Try it |
|---|---|
| CRM export → weekly sales report email | Edit the messy CSV, run, see the report |
| Website lead form → AI triage → database → hot-lead alert | Submit leads, see hot/warm/cold/spam handling |
| Unpaid invoices → staged payment reminders | Run daily checks, skip ahead in time, mark invoices paid |

The page runs the **exact Code-node scripts** from the workflows (`logic/`) in your browser. Nothing is sent anywhere. In the lead-triage demo the AI step is simulated with fixed rules; the real workflow calls an LLM at that step.

The importable n8n workflow files are in `workflows/`. Each workflow is unit and end-to-end tested on a self-hosted n8n instance.
