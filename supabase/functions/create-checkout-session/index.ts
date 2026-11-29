import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import Stripe from "https://esm.sh/stripe@14.25.0?target=deno";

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
  labor_5: { envKey: "STRIPE_PRICE_LABOR_5", defaultProductId: "prod_ViKWACAgYIEGXU", mode: "payment", label: "5-Hour Labor Block ($425)", hours: 5 },
  labor_10: { envKey: "STRIPE_PRICE_LABOR_10", defaultProductId: "prod_ViKqzG19EkuSGA", mode: "payment", label: "10-Hour Labor Block ($800)", hours: 10 },
  labor_20: { envKey: "STRIPE_PRICE_LABOR_20", defaultProductId: "prod_ViKwotoOj4YEsS", mode: "payment", label: "20-Hour Labor Block ($1,500)", hours: 20 },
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

serve(async (req) => {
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

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { planId, propertyId, successUrl, cancelUrl } = await req.json();
    const config = PLAN_CONFIG[planId];
    if (!config) {
      return new Response(JSON.stringify({ error: `Invalid plan or block ID: ${planId}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });
    const configuredId = Deno.env.get(config.envKey) || config.defaultProductId;
    const priceId = await resolveStripePriceId(stripe, configuredId);

    const origin = req.headers.get("origin") || "https://www.naileditpropertysolutions.com";

    const session = await stripe.checkout.sessions.create({
      mode: config.mode,
      customer_email: user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl || `${origin}/dashboard?tab=subscription&checkout=success`,
      cancel_url: cancelUrl || `${origin}/dashboard?tab=subscription&checkout=cancelled`,
      metadata: {
        customer_id: user.id,
        plan_id: planId,
        property_id: propertyId || "",
        block_hours: config.hours ? String(config.hours) : "",
        block_name: config.label,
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
