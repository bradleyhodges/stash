# Writing style

Write with the precision of Stripe, the approachability of Tracearr and the technical depth of Profilarr. Apply the editorial patterns in those projects to behaviour you verify in Stash.

- Stripe gives the reader a concrete task, a usable example and an outcome they can check. Start with a working path and introduce options when the reader needs them. [Stripe checkout guide](https://docs.stripe.com/payments/quickstart)
- Tracearr starts with a practical deployment path and puts platform differences alongside the commands they affect. Explain prerequisites in terms of what the reader needs to have or do. [Tracearr Docker Compose guide](https://docs.tracearr.com/getting-started/installation)
- Profilarr explains how settings combine and why a result occurs. For a Stash calculation, show which inputs count, when they count and how they produce the displayed result. [Dictionarry profile explanation](https://v1.dictionarry.dev/wiki/anatomy-of-a-profile/)

## Write the way an informed person would explain it

- Use Australian English in prose, including *behaviour*, *organise* and *licence* as a noun. Preserve exact product names, UI labels, error messages, code and identifiers.
- Use sentence case for titles and headings. Use verbs for tasks and noun phrases for concepts and reference topics.
- Address the reader as “you”. Use present tense for behaviour and imperative verbs for steps. Name Stash or the relevant service when it performs an action.
- Put the outcome or answer in the opening. Define unfamiliar financial and technical terms where they first matter. Match the depth to what the reader needs to decide or do.
- Write one main idea per paragraph. State a condition before the action it controls. Put prerequisites and material consequences before the step they affect.
- Use concrete examples with synthetic amounts, dates and account names. State the currency when a dollar sign is ambiguous. Spell out months in prose, such as 8 January 2027, and use the required date format in input examples.
- Use a short explanation of the inputs, order of operations and edge cases for surprising results. Show the arithmetic when it helps the reader reconcile the numbers they see.

## Edit for substance

- Replace claims such as “seamless”, “powerful” and “manage your finances with confidence” with a specific action or result. Cut stock openings, generic reassurance, repeated conclusions and adjectives the facts already imply.
- Remove “simply”, “just” and “easily” from instructions. If a step has a prerequisite, name it. If the reader must wait, say what status or output signals completion.
- Keep explanations that change the reader's decision. Cut any sentence that merely repeats the heading, retells the preceding step or advertises the feature.
- Use descriptive links for concepts, prerequisites or the next task. Include follow-up material only when it helps the reader continue.

## Example 1

**Draft**

> Stash makes it easy to stay on top of recurring expenses with an intuitive bills calendar.

**Revision**

> If you pay $600 in rent every fortnight, enter $600 as the amount for each payment. Set the frequency to **Fortnightly** and enter the next due date. Stash uses that date to schedule payments every 14 days.

## Example 2

**Draft**

> Add your expenses as budget items.

**Revision**

> Next, we'll go through adding your regular expenses to your Budget. 
> 
> While still in [Edit mode](/features/budget/editor#edit-mode), click the ![Add new item](/images/ui-elements/budget/add-new-item.png) button in the top right to open the **Add budget item** dialog:
>
> ![Screenshot of the 'Add budget item' dialog](/images/screenshots/budget/add-new-item/dialog-details-page.png)
> 
> Here, enter the name of the expense, the budgeted amount, and other information information about the expense.
> 
> For example, if you pay $600 in rent every fortnight, you'll set `Budgeted amount` to $600, and `Cadence` to **Fortnightly**. 
> 
> For `Next due date`, make sure to provide the date that you next expect the payment to come out of your account - even if a payment came out today (the same day you're entering your rent budget item into Stash). Stash uses that date to track payments every 14 days.
>
> If you're not sure what any of the other fields are for, a full breakdown of each option, what it means, and what it does is available below. Anything marked ![Optional](/images/ui-elements/shared/input-label-optional.png) can safely be left out if you don't know, or don't want to use the connected feature(s).