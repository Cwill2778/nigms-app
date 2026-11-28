import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import Stripe from "https://esm.sh/stripe@14.25.0?target=deno";

serve(async (req) => {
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
        const customerId = session.metadata?.customer_id;
        const planId = session.metadata?.plan_id;
        const propertyId = session.metadata?.property_id || null;

        if (!customerId || !planId) break;

        if (session.mode === "subscription" && session.subscription) {
          const subscription = await stripe.subscriptions.retrieve(String(session.subscription));
          await supabaseAdmin.from("customer_subscriptions").upsert(
            {
              customer_id: customerId,
              property_id: propertyId,
              tier_id: planId,
              status: subscription.status,
              stripe_customer_id: String(session.customer),
              stripe_subscription_id: subscription.id,
              current_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
              current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
              cancel_at_period_end: subscription.cancel_at_period_end,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "stripe_subscription_id" }
          );
        } else if (session.mode === "payment" && session.metadata?.block_hours) {
          await supabaseAdmin.from("labor_block_purchases").upsert(
            {
              customer_id: customerId,
              block_name: session.metadata.block_name || `${session.metadata.block_hours}-Hour Labor Block`,
              total_hours: Number(session.metadata.block_hours),
              used_hours: 0,
              amount_cents: session.amount_total || 0,
              stripe_session_id: session.id,
              status: "active",
            },
            { onConflict: "stripe_session_id" }
          );
        }
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        await supabaseAdmin
          .from("customer_subscriptions")
          .update({
            status: event.type === "customer.subscription.deleted" ? "cancelled" : subscription.status,
            current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
            cancel_at_period_end: subscription.cancel_at_period_end,
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_subscription_id", subscription.id);
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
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
