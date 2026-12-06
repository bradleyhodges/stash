# Writing style

Write with the precision of Stripe, the approachability of Tracearr and the technical depth of Profilarr. Apply the editorial patterns in those projects to behaviour you verify in Stash.

- Stripe gives the reader a concrete task, a usable example and an outcome they can check. Start with a working path and introduce options when the reader needs them. [Stripe checkout guide](https://docs.stripe.com/payments/quickstart)
- Tracearr starts with a practical deployment path and puts platform differences alongside the commands they affect. Explain prerequisites in terms of what the reader needs to have or do. [Tracearr Docker Compose guide](https://docs.tracearr.com/getting-started/installation)
- Profilarr explains how settings combine and why a result occurs. For a Stash calculation, show which inputs count, when they count and how they produce the displayed result. [Dictionarry profile explanation](https://v1.dictionarry.dev/wiki/anatomy-of-a-profile/)

## Write the way an informed person would explain it

- Use Australian English in prose, including *behaviour*, *organise* and *licence* as a noun. Preserve exact product names, UI labels, error messages, code and identifiers.
- Use sentence case for titles and headings. Use verbs for tasks and noun phrases for concepts and reference topics.
- Address the reader as “you”. Use present tense for behaviour and imperative verbs for steps. Name Stash or the relevant service when it performs an action.
- Use contractions and write as if you were walking someone through the app. A short transition can tell them where they are in a longer task, what happens next or why a choice matters.
- Put the outcome or answer in the opening. Define unfamiliar financial and technical terms where they first matter. Match the depth to what the reader needs to decide or do.
- Write one main idea per paragraph. State a condition before the action it controls. Put prerequisites and material consequences before the step they affect.
- Use concrete examples with synthetic amounts, dates and account names. State the currency when a dollar sign is ambiguous. Spell out months in prose, such as 8 January 2027, and use the required date format in input examples.
- Use a short explanation of the inputs, order of operations and edge cases for surprising results. Show the arithmetic when it helps the reader reconcile the numbers they see.

## Edit for substance

- Replace claims such as “seamless”, “powerful” and “manage your finances with confidence” with a specific action or result. Cut stock openings, generic reassurance, repeated conclusions and adjectives the facts already imply.
- Remove “simply”, “just” and “easily” from instructions. If a step has a prerequisite, name it. If the reader must wait, say what status or output signals completion.
- Keep explanations that change the reader's decision. Cut any sentence that merely repeats the heading, retells the preceding step or advertises the feature.
- Use descriptive links for concepts, prerequisites or the next task. Include follow-up material only when it helps the reader continue.
- Review the steps at the level the reader sees them. Name the tab or mode that reveals a control, explain when a change is still a draft, and say what confirms the change is saved.

## Example 1

**Draft**

> Stash makes it easy to stay on top of recurring expenses with an intuitive bills calendar.

**Revision**

> If you pay $600 in rent every fortnight, enter $600 as the amount for each payment. Set the frequency to **Fortnightly** and enter the next due date. Stash uses that date to schedule payments every 14 days.

## Example 2

**Draft**

> Add your expenses as budget items.

**Revision**

> While you're editing your budget, click **Add new item** ![](../examples/images/ui-elements/budget/add-new-item.png) to open the **Add budget item** dialog.
>
> ![Add budget item dialog with the Details tab open and Apply to budget in the footer](../examples/images/screenshots/budget/add-new-item/dialog-details-page.png)
>
> If you pay $600 in rent every fortnight, enter **Rent** as the **Item name**, set **Budgeted amount** to $600 and choose **Fortnightly** for **Cadence**.
>
> Set **Next due date** to the date you next expect the rent to come out of your account. If you've already paid this morning, use the date of your next payment. Stash will schedule itself to expect the following payments every 14 days from that date.
>
> You can leave fields marked **Optional** ![](../examples/images/ui-elements/shared/input-label-optional.png) blank. Click **Apply to budget** to add the item to your draft, then click **Save** on the budget page.

See the [worked feature guide](../examples/feature-guide.mdx) for the complete procedure and its Mintlify markup.
