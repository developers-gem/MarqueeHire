# Payment provider: information needed from All in One Event Hire

We have built and tested the new online payment system end to end against a test gateway. Before we can connect it to your real merchant account, we need the details below. **We have not assumed or chosen a payment provider on your behalf.**

## What we already know

We know this from inspecting the current website. We did not submit any payment.

- The **"Pay Online"** button goes to `/payment_form/payment-form/`. It is a custom form built by Graphedia (plugin `wp-payments-quickpay-multiform`).
  - It asks for an amount (minimum €10.00), your name and contact details, and a **reference number beginning with "AIO"**.
  - It then sends the customer on to a payment page.
- **Which company processes those payments cannot be seen from the website.** The hand-off happens on Graphedia's server after the form is submitted.
- The online shop (WooCommerce basket and checkout) has **no payment method enabled**, so customers cannot pay there today.
- The currency is euro.

## What we need from you (or Graphedia)

1. **Current provider.** Which company processes "Pay Online" payments? For example Global Payments/Realex, Elavon, Worldpay, Stripe, SumUp, Revolut, Nuvei or your bank's gateway. Who is the acquiring bank, and is there a contract we must keep using?
2. **Account access.** Please share:
   - test (sandbox) account credentials;
   - API keys for the test account;
   - a contact at the provider or Graphedia who can help with setup.
3. **Payment URL / integration.** The exact payment page address the current form sends customers to, and how Graphedia's plugin confirms a payment (a notification from the provider, an email, or nothing automatic).
4. **Full or deposit.** Do customers pay the full amount or a deposit?
   - If a deposit, what percentage or minimum?
   - When is the balance due, and how is it collected?
5. **What payments are linked to.** Are payments made against a quote, an invoice, an order, or all three? Where does the "AIO" reference come from (Xero, Sage, a hire-management system, or a spreadsheet)? What format does it take (for example `AIO12345`)?
6. **Payment confirmation process today.** How does the office find out that a payment arrived (an email from the provider, the provider dashboard, the bank statement)? Who reconciles payments?
7. **Online orders (product hire).** We have built three options. Which do you want?
   - **A. Request to book.** No payment at checkout. The office confirms availability, then emails a secure payment link. This is the current setting and what we recommend until stock is managed in the system.
   - **B. Pay in full at checkout.** Payment is refunded if the items are unavailable.
   - **C. Pay a deposit at checkout.**

   With B and C, orders that contain anything priced by the office (quote-only items, or delivery not yet priced) still fall back to A automatically.
8. **Refunds.** Who may issue refunds, and is there an upper limit? Will refunds be done in the new admin or in the provider's dashboard?
9. **Receipts.** Should payment emails show your VAT number? Do customers need formal VAT receipts or invoices?
10. **Delivery charges.** Should the website calculate delivery by county (please send zones and fees), or should the office price every delivery (the current setting)? Is there a minimum order value, or a damage waiver percentage?

## What happens next

Once we have the provider and test credentials:

1. We add the provider's connector. This is about 1–2 days, because the rest of the system is provider-independent.
2. We test it with your test account.
3. You approve.
4. Only then does "Pay Online" switch from the existing Graphedia page to the new system.

**Until you approve, the website keeps sending customers to your existing payment page, so nothing changes for them.**
