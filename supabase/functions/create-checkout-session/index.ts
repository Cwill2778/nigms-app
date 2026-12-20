import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@14";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PLAN_CONFIG: Record<
  string,
  { envKey: string; defaultProductId: string; mode: "subscription" | "payment"; label: string; hours?: number }
> = {
  core: { envKey: "STRIPE_PRICE_CORE", defaultProductId: "prod_ViJgOtUiXwOJgb", mode: "subscription", label: "Core Tier ($49/mo)" },
  advanced: { envKey: "STRIPE_PRICE_ADVANCED", defaultProductId: "prod_ViJpmO4kYHJiAE", mode: "subscription", label: "Advanced Tier ($129/mo)" },
  premier: { envKey: "STRIPE_PRICE_PREMIER", defaultProductId: "prod_ViKP1ENap0qxls", mode: "subscription", label: "Premier Tier ($199/mo)" },
  labor_5: { envKey: "STRIPE_PRICE_LABOR_5", defaultProductId: "prod_ViKWACAgYIEGXU", mode: "payment", label: "5-Hour Labor Block ($350)", hours: 5 },
  labor_10: { envKey: "STRIPE_PRICE_LABOR_10", defaultProductId: "prod_ViKqzG19EkuSGA", mode: "payment", label: "10-Hour Labor Block ($700)", hours: 10 },
  labor_20: { envKey: "STRIPE_PRICE_LABOR_20", defaultProductId: "prod_ViKwotoOj4YEsS", mode: "payment", label: "20-Hour Labor Block ($1,400)", hours: 20 },
  diagnostic: { envKey: "STRIPE_PRICE_DIAGNOSTIC", defaultProductId: "prod_ViOCAUnnnchvhP", mode: "payment", label: "$100 Onsite Diagnostic Evaluation" },
};

async function resolveStripePriceId(stripe: Stripe, idOrProduct: string): Promise<string> {
  if (idOrProduct.startsWith("price_")) {
    return idOrProduct;
  }

  // If a Stripe Product ID (prod_...) is provided, resolve its default_price or first active price
  const product = await stripe.products.retrieve(idOrProduct, { expand: ["default_price"] });
  if (product.default_price && typeof product.default_price !== "string") {
    return product.default_price.id;
  }
  if (typeof product.default_price === "string") {
    return product.default_price;
  }

  const prices = await stripe.prices.list({ product: idOrProduct, active: true, limit: 1 });
  if (prices.data.length > 0) {
    return prices.data[0].id;
  }

  throw new Error(`No active Stripe Price found for product ${idOrProduct}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      return new Response(
        JSON.stringify({ error: "Stripe is not configured yet (missing STRIPE_SECRET_KEY)." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { planId, propertyId, invoiceId, successUrl, cancelUrl } = await req.json();
    const isInvoicePayment = Boolean(invoiceId);
    const config = !isInvoicePayment ? PLAN_CONFIG[planId] : null;
    if (!isInvoicePayment && !config) {
      return new Response(JSON.stringify({ error: `Invalid plan or block ID: ${planId}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isGuestAllowed = planId === "diagnostic" && !isInvoicePayment;
    const authHeader = req.headers.get("Authorization");
    let user = null;

    if (authHeader) {
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
      const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user: authUser } } = await supabaseUser.auth.getUser();
      user = authUser ?? null;
    }

    if (!user && !isGuestAllowed) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });
    const origin = req.headers.get("origin") || "https://www.naileditpropertysolutions.com";
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    let crmCustomer: { id: string; stripe_customer_id?: string | null } | null = null;
    if (user) {
      const userEmail = (user.email || "").trim();
      const custQuery = supabaseAdmin
        .from("customers")
        .select("id, stripe_customer_id");
      const { data: cRow } = await (userEmail
        ? custQuery.or(`auth_user_id.eq.${user.id},email.ilike.${userEmail}`)
        : custQuery.eq("auth_user_id", user.id))
        .limit(1)
        .maybeSingle();
      crmCustomer = cRow;
    }

    if (isInvoicePayment) {
      const { data: invRow, error: invErr } = await supabaseAdmin
        .from("invoices")
        .select("*")
        .eq("id", invoiceId)
        .maybeSingle();

      if (invErr || !invRow || !crmCustomer || invRow.customer_id !== crmCustomer.id) {
        return new Response(JSON.stringify({ error: "Invoice not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (invRow.status === "paid") {
        return new Response(JSON.stringify({ error: "Invoice is already paid" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const amountCents = Math.round(Number(invRow.total_due || 0) * 100);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        ...(crmCustomer.stripe_customer_id
          ? { customer: crmCustomer.stripe_customer_id }
          : user?.email
            ? { customer_email: user.email }
            : {}),
        line_items: [{
          price_data: {
            currency: "usd",
            unit_amount: amountCents,
            product_data: { name: `Invoice ${invRow.invoice_number}` },
          },
          quantity: 1,
        }],
        allow_promotion_codes: true,
        success_url: successUrl || `${origin}/dashboard?tab=billing&checkout=success`,
        cancel_url: cancelUrl || `${origin}/dashboard?tab=billing&checkout=cancelled`,
        metadata: {
          customer_id: user?.id || "",
          crm_customer_id: crmCustomer.id,
          crm_invoice_id: invRow.id,
          plan_id: invRow.plan_id || "invoice_payment",
          block_hours: invRow.block_hours ? String(invRow.block_hours) : "",
          block_name: `Invoice ${invRow.invoice_number}`,
        },
      });

      await supabaseAdmin
        .from("invoices")
        .update({
          stripe_checkout_session_id: session.id,
          payment_url: session.url,
          payment_method: "stripe_checkout",
          updated_at: new Date().toISOString(),
        })
        .eq("id", invRow.id);

      return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const configuredId = Deno.env.get(config!.envKey) || config!.defaultProductId;
    const priceId = await resolveStripePriceId(stripe, configuredId);

    const session = await stripe.checkout.sessions.create({
      mode: config!.mode,
      ...(crmCustomer?.stripe_customer_id
        ? { customer: crmCustomer.stripe_customer_id }
        : user?.email
          ? { customer_email: user.email }
          : {}),
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: successUrl || `${origin}/dashboard?tab=subscription&checkout=success`,
      cancel_url: cancelUrl || `${origin}/dashboard?tab=subscription&checkout=cancelled`,
      metadata: {
        customer_id: user?.id || "",
        crm_customer_id: crmCustomer?.id || "",
        plan_id: planId,
        property_id: propertyId || "",
        block_hours: config!.hours ? String(config!.hours) : "",
        block_name: config!.label,
      },
    });

    return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Checkout session error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
