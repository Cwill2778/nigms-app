import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@14";

const PLAN_LABELS: Record<string, { label: string; amountCents: number; eventType: string }> = {
  core: { label: "Core Tier ($49/mo)", amountCents: 4900, eventType: "subscription_paid" },
  advanced: { label: "Advanced Tier ($129/mo)", amountCents: 12900, eventType: "subscription_paid" },
  premier: { label: "Premier Tier ($199/mo)", amountCents: 19900, eventType: "subscription_paid" },
  labor_5: { label: "5-Hour Labor Block ($350)", amountCents: 35000, eventType: "labor_pack_purchased" },
  labor_10: { label: "10-Hour Labor Block ($700)", amountCents: 70000, eventType: "labor_pack_purchased" },
  labor_20: { label: "20-Hour Labor Block ($1,400)", amountCents: 140000, eventType: "labor_pack_purchased" },
  diagnostic: { label: "$100 Onsite Diagnostic Evaluation", amountCents: 10000, eventType: "diagnostic_paid" },
};

function normalizeSubscriptionStatus(status: string | null | undefined): string {
  const s = (status || "active").toLowerCase();
  if (s === "canceled") return "cancelled";
  return s;
}

async function resolvePortalPropertyId(
  supabaseAdmin: ReturnType<typeof createClient>,
  rawPropertyId: string | null,
  portalCustomerId: string | null
): Promise<string | null> {
  if (!rawPropertyId) return null;
  const { data: directPortal } = await supabaseAdmin
    .from("customer_properties")
    .select("id")
    .eq("id", rawPropertyId)
    .maybeSingle();
  if (directPortal?.id) return directPortal.id;

  if (!portalCustomerId) return null;
  const { data: crmProp } = await supabaseAdmin
    .from("properties")
    .select("*")
    .eq("id", rawPropertyId)
    .maybeSingle();
  if (!crmProp) return null;

  if (crmProp.property_code) {
    const { data: byCode } = await supabaseAdmin
      .from("customer_properties")
      .select("id")
      .eq("customer_id", portalCustomerId)
      .eq("property_code", crmProp.property_code)
      .maybeSingle();
    if (byCode?.id) return byCode.id;
  }

  if (crmProp.address_line_1) {
    const { data: byAddr } = await supabaseAdmin
      .from("customer_properties")
      .select("*")
      .eq("customer_id", portalCustomerId)
      .ilike("address_line1", crmProp.address_line_1.trim());
    const targetUnit = (crmProp.unit_label || "").trim().toLowerCase();
    const match = (byAddr || []).find(
      (row: { id: string; unit_label?: string | null }) =>
        (row.unit_label || "").trim().toLowerCase() === targetUnit
    );
    if (match?.id) return match.id;
  }

  return null;
}

Deno.serve(async (req) => {
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!stripeKey || !webhookSecret) {
    return new Response("Stripe webhook secrets not configured", { status: 500 });
  }

  const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return new Response("Missing stripe-signature", { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const body = await req.text();
    event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret);
  } catch (err) {
    return new Response(`Webhook signature verification failed: ${err.message}`, { status: 400 });
  }

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const customerId = session.metadata?.customer_id || null;
        const crmCustomerId = session.metadata?.crm_customer_id || null;
        const crmInvoiceId = session.metadata?.crm_invoice_id || null;
        const planId = session.metadata?.plan_id || (crmInvoiceId ? "invoice_payment" : "");
        const propertyId = session.metadata?.property_id || null;

        if (!planId) break;

        const paidAt = new Date().toISOString();

        // Reconcile admin-created / CRM public.invoices row if linked
        if (crmInvoiceId) {
          await supabaseAdmin
            .from("invoices")
            .update({
              status: "paid",
              payment_method: "stripe_checkout",
              stripe_checkout_session_id: session.id,
              paid_at: paidAt,
              updated_at: paidAt,
            })
            .eq("id", crmInvoiceId);
        } else {
          await supabaseAdmin
            .from("invoices")
            .update({
              status: "paid",
              payment_method: "stripe_checkout",
              paid_at: paidAt,
              updated_at: paidAt,
            })
            .eq("stripe_checkout_session_id", session.id);
        }

        // Persist stripe_customer_id onto CRM customer if available
        if (session.customer && (crmCustomerId || session.customer_details?.email || session.customer_email)) {
          const custEmail = session.customer_details?.email || session.customer_email;
          if (crmCustomerId) {
            await supabaseAdmin
              .from("customers")
              .update({ stripe_customer_id: String(session.customer) })
              .eq("id", crmCustomerId)
              .is("stripe_customer_id", null);
          } else if (custEmail) {
            await supabaseAdmin
              .from("customers")
              .update({ stripe_customer_id: String(session.customer) })
              .ilike("email", custEmail)
              .is("stripe_customer_id", null);
          }
        }

        if (session.mode === "subscription" && session.subscription) {
          const subscription = await stripe.subscriptions.retrieve(String(session.subscription));
          if (customerId) {
            const resolvedPropertyId = await resolvePortalPropertyId(supabaseAdmin, propertyId, customerId);
            const { error: subUpsertErr } = await supabaseAdmin.from("customer_subscriptions").upsert(
              {
                customer_id: customerId,
                property_id: resolvedPropertyId,
                tier_id: planId,
                status: normalizeSubscriptionStatus(subscription.status),
                stripe_customer_id: String(session.customer),
                stripe_subscription_id: subscription.id,
                current_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
                current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
                cancel_at_period_end: subscription.cancel_at_period_end,
                updated_at: paidAt,
              },
              { onConflict: "stripe_subscription_id" }
            );
            if (subUpsertErr) {
              console.error("stripe-webhook customer_subscriptions upsert error:", subUpsertErr);
            }
          }

          const custEmail = session.customer_details?.email || session.customer_email;
          if (crmCustomerId) {
            await supabaseAdmin
              .from("customers")
              .update({ subscription_tier: planId, status: "active" })
              .eq("id", crmCustomerId);
          } else if (custEmail) {
            await supabaseAdmin
              .from("customers")
              .update({ subscription_tier: planId, status: "active" })
              .ilike("email", custEmail);
          }
        } else if (session.mode === "payment" && session.metadata?.block_hours) {
          const purchasedHrs = Number(session.metadata.block_hours);
          if (customerId) {
            await supabaseAdmin.from("labor_block_purchases").upsert(
              {
                customer_id: customerId,
                block_name: session.metadata.block_name || `${session.metadata.block_hours}-Hour Labor Block`,
                total_hours: purchasedHrs,
                used_hours: 0,
                amount_cents: session.amount_total || 0,
                stripe_session_id: session.id,
                status: "active",
              },
              { onConflict: "stripe_session_id" }
            );
          }

          // Credit immutable labor_hour_transactions ledger if customer exists in CRM customers table
          const custEmail = session.customer_details?.email || session.customer_email;
          if (purchasedHrs > 0 && (crmCustomerId || custEmail)) {
            const { data: crmCust } = crmCustomerId
              ? await supabaseAdmin.from("customers").select("id, account_number").eq("id", crmCustomerId).maybeSingle()
              : await supabaseAdmin.from("customers").select("id, account_number").ilike("email", custEmail!).maybeSingle();
            if (crmCust?.id) {
              const { data: lastTx } = await supabaseAdmin
                .from("labor_hour_transactions")
                .select("running_balance")
                .eq("customer_id", crmCust.id)
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              const prevBal = Number(lastTx?.running_balance || 0);
              const { error: ledgerErr } = await supabaseAdmin.from("labor_hour_transactions").insert({
                customer_id: crmCust.id,
                account_number: crmCust.account_number,
                transaction_type: "pack_purchase",
                hours_delta: purchasedHrs,
                cost_amount: (session.amount_total || 0) / 100,
                running_balance: prevBal + purchasedHrs,
                stripe_event_id: event.id,
                description: `Stripe Purchase: ${session.metadata.block_name || `${purchasedHrs}-Hour Labor Block`}`,
              });
              if (ledgerErr?.code === "23505") {
                return new Response(JSON.stringify({ received: true, duplicate: true }), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                });
              }
            }
          }
        }

        const planInfo = PLAN_LABELS[planId];
        const amountCents = session.amount_total ?? planInfo?.amountCents ?? 0;
        const label = session.metadata?.block_name || planInfo?.label || planId;
        const eventType =
          planInfo?.eventType ||
          (session.mode === "subscription"
            ? "subscription_paid"
            : session.metadata?.block_hours
              ? "labor_pack_purchased"
              : "diagnostic_paid");

        const { error: feedErr } = await supabaseAdmin.from("admin_activity_feed").insert({
          event_type: eventType,
          title: `Payment Received: ${label}`,
          subtitle: session.customer_details?.email || session.customer_email || "Stripe Checkout",
          amount_cents: amountCents,
          customer_id: customerId || null,
          stripe_event_id: event.id,
          metadata: {
            plan_id: planId,
            stripe_session_id: session.id,
            block_hours: session.metadata?.block_hours ? Number(session.metadata.block_hours) : null,
          },
        });
        if (feedErr?.code === "23505") {
          return new Response(JSON.stringify({ received: true, duplicate: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const { error: subUpdateErr } = await supabaseAdmin
          .from("customer_subscriptions")
          .update({
            status: event.type === "customer.subscription.deleted"
              ? "cancelled"
              : normalizeSubscriptionStatus(subscription.status),
            current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
            cancel_at_period_end: subscription.cancel_at_period_end,
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_subscription_id", subscription.id);
        if (subUpdateErr) {
          console.error("stripe-webhook customer_subscriptions update error:", subUpdateErr);
        }
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;

        if (event.type === "invoice.paid") {
          const paidAt = new Date().toISOString();
          await supabaseAdmin
            .from("invoices")
            .update({
              status: "paid",
              payment_method: "stripe_card",
              paid_at: paidAt,
              updated_at: paidAt,
            })
            .eq("stripe_invoice_id", invoice.id);
        }

        const { data: sub } = await supabaseAdmin
          .from("customer_subscriptions")
          .select("customer_id")
          .eq("stripe_customer_id", String(invoice.customer))
          .limit(1)
          .maybeSingle();

        if (sub?.customer_id) {
          await supabaseAdmin.from("billing_invoices").upsert(
            {
              customer_id: sub.customer_id,
              stripe_invoice_id: invoice.id,
              invoice_number: invoice.number || invoice.id,
              description: invoice.lines.data[0]?.description || "Nailed It Property Solutions Billing",
              amount_cents: invoice.amount_paid || invoice.amount_due || 0,
              status: event.type === "invoice.payment_failed" ? "past_due" : "paid",
              invoice_pdf_url: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
              billed_at: new Date((invoice.created || Date.now() / 1000) * 1000).toISOString(),
            },
            { onConflict: "stripe_invoice_id" }
          );

          if (event.type === "invoice.paid") {
            const lineDesc = invoice.lines.data[0]?.description || "Maintenance Subscription Renewal";
            const { error: invFeedErr } = await supabaseAdmin.from("admin_activity_feed").insert({
              event_type: "subscription_paid",
              title: `Subscription Invoice Paid: ${lineDesc}`,
              subtitle: invoice.customer_email || invoice.number || invoice.id,
              amount_cents: invoice.amount_paid || 0,
              customer_id: sub.customer_id,
              stripe_event_id: event.id,
              metadata: {
                stripe_invoice_id: invoice.id,
                invoice_number: invoice.number || invoice.id,
              },
            });
            if (invFeedErr?.code === "23505") {
              return new Response(JSON.stringify({ received: true, duplicate: true }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }
          }

          if (event.type === "invoice.payment_failed" && invoice.subscription) {
            await supabaseAdmin
              .from("customer_subscriptions")
              .update({ status: "past_due", updated_at: new Date().toISOString() })
              .eq("stripe_subscription_id", String(invoice.subscription));
          }
        }
        break;
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
