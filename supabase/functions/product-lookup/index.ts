import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return new Response(JSON.stringify({ error: "Server configuration missing Supabase env vars" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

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
    const { data: adminProfile } = await supabaseAdmin
      .from("admin_profiles")
      .select("id, is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminProfile || adminProfile.is_active === false) {
      return new Response(JSON.stringify({ error: "Forbidden: active staff access required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { query, store = "" } = await req.json();

    if (!query) {
      return new Response(JSON.stringify({ error: "Missing query" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SERPAPI_KEY = Deno.env.get("SERPAPI_KEY");
    if (!SERPAPI_KEY) {
      return new Response(JSON.stringify({ error: "SERPAPI_KEY not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let url: string;

    if (store === "Home Depot") {
      // Use Home Depot engine with Rome GA store ID
      url = `https://serpapi.com/search.json?engine=home_depot&q=${encodeURIComponent(query)}&store_id=0139&api_key=${SERPAPI_KEY}`;
    } else {
      // Use Google Shopping for other stores
      const shopQuery = [query, String(store || "").trim(), "Rome GA"].filter(Boolean).join(" ");
      url = `https://serpapi.com/search.json?engine=google_shopping&q=${encodeURIComponent(shopQuery)}&api_key=${SERPAPI_KEY}`;
    }

    const response = await fetch(url);
    const data = await response.json();

    let results: Array<{ name: string; price: number | null; aisle: string; link: string }> = [];

    if (data.products && data.products.length > 0) {
      // Home Depot results
      results = data.products.slice(0, 8).map((p: any) => ({
        name: p.title || "",
        price: p.price ? parseFloat(p.price.toString().replace(/[^0-9.]/g, "")) : null,
        aisle: p.aisle || "",
        link: p.link || "",
      }));
    } else if (data.shopping_results && data.shopping_results.length > 0) {
      // Google Shopping results
      results = data.shopping_results.slice(0, 8).map((p: any) => ({
        name: p.title || "",
        price: p.extracted_price || null,
        aisle: "",
        link: p.link || "",
      }));
    }

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
