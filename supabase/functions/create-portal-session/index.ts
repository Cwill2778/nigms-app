import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@14";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const userEmail = (user.email || "").trim();
    const crmCustQuery = supabaseAdmin
      .from("customers")
      .select("id, first_name, last_name, phone, stripe_customer_id");
    const [{ data: sub }, { data: crmCust }] = await Promise.all([
      supabaseAdmin
        .from("customer_subscriptions")
        .select("stripe_customer_id")
        .eq("customer_id", user.id)
        .not("stripe_customer_id", "is", null)
        .limit(1)
        .maybeSingle(),
      (userEmail
        ? crmCustQuery.or(`auth_user_id.eq.${user.id},email.ilike.${userEmail}`)
        : crmCustQuery.eq("auth_user_id", user.id))
        .limit(1)
        .maybeSingle(),
    ]);

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });

    let stripeCustomerId = sub?.stripe_customer_id || crmCust?.stripe_customer_id;
    if (!stripeCustomerId && user.email) {
      const customers = await stripe.customers.list({ email: user.email.toLowerCase(), limit: 1 });
      stripeCustomerId = customers.data[0]?.id;
    }

    if (!stripeCustomerId) {
      const created = await stripe.customers.create({
        email: user.email || undefined,
        name: crmCust ? `${crmCust.first_name || ""} ${crmCust.last_name || ""}`.trim() || undefined : undefined,
        phone: crmCust?.phone || undefined,
        metadata: {
          auth_user_id: user.id,
          crm_customer_id: crmCust?.id || "",
        },
      });
      stripeCustomerId = created.id;
    }

    if (crmCust?.id && !crmCust.stripe_customer_id) {
      await supabaseAdmin
        .from("customers")
        .update({ stripe_customer_id: stripeCustomerId })
        .eq("id", crmCust.id);
    }

    const origin = req.headers.get("origin") || "https://www.naileditpropertysolutions.com";
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${origin}/dashboard?tab=billing`,
    });

    return new Response(JSON.stringify({ url: portalSession.url }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Portal session error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
