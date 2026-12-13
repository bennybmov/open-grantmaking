# {{grant.word_title}} Agreement {{grant.code}}

This agreement is between **{{funder.name}}** ("we") and **{{recipient.legal_name}}**{{#if recipient.ein}}, EIN {{recipient.ein}}{{/if}} ("you"), and is dated {{today}}.

## 1. Purpose

We are making this {{grant.word}} for {{grant.title}}. {{#if grant.purpose}}{{grant.purpose}}{{/if}} You'll use the funds only for this purpose and for charitable purposes as defined in section 501(c)(3) of the Internal Revenue Code.

## 2. Amount and payments

The {{grant.word}} totals **{{grant.amount}}**, paid as follows:

{{#each payments}}- {{amount}} on {{date}}
{{/each}}
{{#if gated}}A payment tied to a report or milestone below is released when we accept that report or confirm that milestone.{{/if}}

## 3. Term

{{#if grant.start_date}}The {{grant.word}} runs from {{grant.start_date}} to {{grant.end_date}}.{{else}}The start and end dates will be set when the first payment is scheduled.{{/if}} You'll return any funds not spent on the purpose by the end of the term unless we agree otherwise in writing.

## 4. Reports

{{#if reports}}You'll send us:

{{#each reports}}- {{type}} covering the period to {{period_end}}, due {{due}}
{{/each}}{{else}}We'll agree on how you'll update us before the first payment.{{/if}}

{{#if milestones}}## 5. Milestones

{{#each milestones}}- {{name}}{{#if target}}, by {{target}}{{/if}}
{{/each}}{{/if}}

{{#if conditions}}## Conditions

{{conditions}}{{/if}}

{{#if expenditure_responsibility}}## Expenditure responsibility

You'll keep these funds in a separate account, report to us on how they were spent, and give us access to your books for this {{grant.word}}. We follow the expenditure responsibility rules in section 4945(h) of the Internal Revenue Code.{{/if}}

## Use of funds

You won't use any part of this {{grant.word}} to influence legislation, to support or oppose any candidate for public office, or for any purpose that is not charitable. You'll tell us promptly about any material change to your tax status, leadership or plans for this work.

## Signatures

For {{recipient.legal_name}}

Name: {{signatory.name}}
{{#if signatory.title}}Title: {{signatory.title}}{{/if}}

Signature: ______________________   Date: __________

For {{funder.name}}

Name: {{funder_signer.name}}

Signature: ______________________   Date: __________
