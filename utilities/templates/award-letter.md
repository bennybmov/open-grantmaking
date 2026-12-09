{{funder.name}}
{{funder.place}}

{{today}}

{{signatory.name}}
{{#if signatory.title}}{{signatory.title}}{{/if}}
{{recipient.name}}
{{recipient.place}}

Dear {{signatory.first_name}},

I'm glad to tell you that {{funder.name}} has approved a {{grant.word}} of **{{grant.amount}}** to {{recipient.name}} for {{grant.title}}.

{{#if grant.purpose}}This {{grant.word}} supports the work you described: {{grant.purpose}}{{/if}}

## What happens next

{{#if grant.start_date}}The {{grant.word}} runs from {{grant.start_date}} to {{grant.end_date}}.{{/if}} You'll receive the {{grant.word}} agreement to sign shortly. Once it's signed, payments follow this schedule:

{{#each payments}}- {{amount}} on {{date}}
{{/each}}
{{#if reports}}We'll ask for a short update along the way:

{{#each reports}}- {{type}} covering the period to {{period_end}}, due {{due}}
{{/each}}{{/if}}
{{#if conditions}}One condition comes with this {{grant.word}}: {{conditions}}{{/if}}

{{#if owner.name}}Your contact at {{funder.name}} is {{owner.name}}. Reach out any time with questions or news.{{/if}}

Thank you for the work you do. We're glad to be part of it.

{{prepared_by}}
{{funder.name}}
