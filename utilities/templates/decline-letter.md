{{funder.name}}
{{funder.place}}

{{today}}

{{#if signatory.name}}{{signatory.name}}{{/if}}
{{recipient.name}}
{{recipient.place}}

Dear {{#if signatory.first_name}}{{signatory.first_name}}{{else}}friends at {{recipient.name}}{{/if}},

Thank you for asking {{funder.name}} to support {{grant.title}}. We read your request carefully, and we won't be able to fund it.

{{#if decline_reason}}The main reason: {{decline_reason}}.{{/if}} This is not a judgment of your organization or the people you serve. We receive many more strong requests than we can fund.

{{#if owner.name}}If it would help to talk it through, {{owner.name}} is glad to set up a call.{{/if}}

With thanks and respect for your work,

{{prepared_by}}
{{funder.name}}
