import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@14";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PLAN_CONFIG: Record<
  string,
  { envKey: string; defaultProductId: string; mode: "subscription" | "payment"; label: string; amountCents: number; hours?: number }
> = {
  core: { envKey: "STRIPE_PRICE_CORE", defaultProductId: "prod_ViJgOtUiXwOJgb", mode: "subscription", label: "Core Maintenance Plan ($49/mo)", amountCents: 4900 },
  advanced: { envKey: "STRIPE_PRICE_ADVANCED", defaultProductId: "prod_ViJpmO4kYHJiAE", mode: "subscription", label: "Advanced Maintenance Plan ($129/mo)", amountCents: 12900 },
  premier: { envKey: "STRIPE_PRICE_PREMIER", defaultProductId: "prod_ViKP1ENap0qxls", mode: "subscription", label: "Premier Maintenance Plan ($199/mo)", amountCents: 19900 },
  labor_5: { envKey: "STRIPE_PRICE_LABOR_5", defaultProductId: "prod_ViKWACAgYIEGXU", mode: "payment", label: "5-Hour Labor Pack ($350)", amountCents: 35000, hours: 5 },
  labor_10: { envKey: "STRIPE_PRICE_LABOR_10", defaultProductId: "prod_ViKqzG19EkuSGA", mode: "payment", label: "10-Hour Labor Pack ($700)", amountCents: 70000, hours: 10 },
  labor_20: { envKey: "STRIPE_PRICE_LABOR_20", defaultProductId: "prod_ViKwotoOj4YEsS", mode: "payment", label: "20-Hour Labor Pack ($1,400)", amountCents: 140000, hours: 20 },
  diagnostic: { envKey: "STRIPE_PRICE_DIAGNOSTIC", defaultProductId: "prod_ViOCAUnnnchvhP", mode: "payment", label: "$100 Onsite Diagnostic Evaluation", amountCents: 10000 },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getEasternDateISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isGrandfatheredActive(cust: Record<string, unknown> | null): boolean {
  if (!cust || cust.is_grandfathered !== true) return false;
  if (cust.custom_hourly_rate === null || cust.custom_hourly_rate === undefined) return false;
  const rate = Number(cust.custom_hourly_rate);
  if (!Number.isFinite(rate) || rate < 0) return false;
  if (cust.grandfathered_until) {
    const until = String(cust.grandfathered_until).slice(0, 10);
    if (until < getEasternDateISO()) return false;
  }
  return true;
}

function generateInvoiceNumber(): string {
  const ymd = getEasternDateISO().replace(/-/g, "");
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 4).toUpperCase();
  return `NIPS-INV-${ymd}-${rand}`;
}

function normalizeSubscriptionStatus(status: string | null | undefined): string {
  const s = (status || "active").toLowerCase();
  if (s === "canceled") return "cancelled";
  return s;
}

function formatOfflineMethodLabel(method: string): string {
  const map: Record<string, string> = {
    cash: "Cash",
    check: "Check",
    cashapp: "CashApp",
    zelle: "Zelle",
    venmo: "Venmo",
    other: "Other",
  };
  return map[method.toLowerCase()] || method;
}

async function resolvePortalPropertyId(
  supabaseAdmin: ReturnType<typeof createClient>,
  rawPropertyId: string | null | undefined,
  portalCustomerId: string | null | undefined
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

async function resolveStripePriceId(stripe: Stripe, idOrProduct: string): Promise<string> {
  if (idOrProduct.startsWith("price_")) return idOrProduct;
  const product = await stripe.products.retrieve(idOrProduct, { expand: ["default_price"] });
  if (product.default_price && typeof product.default_price !== "string") {
    return product.default_price.id;
  }
  if (typeof product.default_price === "string") return product.default_price;
  const prices = await stripe.prices.list({ product: idOrProduct, active: true, limit: 1 });
  if (prices.data.length > 0) return prices.data[0].id;
  throw new Error(`No active Stripe Price found for product ${idOrProduct}`);
}

async function ensureStripeCustomer(
  stripe: Stripe,
  supabaseAdmin: ReturnType<typeof createClient>,
  customerRow: Record<string, unknown>
): Promise<{ stripeCustomerId: string; status: "existing" | "matched" | "created" }> {
  const existingId = typeof customerRow.stripe_customer_id === "string" ? customerRow.stripe_customer_id.trim() : "";
  if (existingId) {
    return { stripeCustomerId: existingId, status: "existing" };
  }

  const email = typeof customerRow.email === "string" ? customerRow.email.trim() : "";
  let stripeCustomerId = "";
  let status: "matched" | "created" = "created";

  if (email && !email.endsWith("@no-email.local")) {
    const found = await stripe.customers.list({ email: email.toLowerCase(), limit: 1 });
    if (found.data.length > 0) {
      stripeCustomerId = found.data[0].id;
      status = "matched";
    }
  }

  if (!stripeCustomerId) {
    const fullName = `${customerRow.first_name || ""} ${customerRow.last_name || ""}`.trim() || "Client";
    const created = await stripe.customers.create({
      email: email && !email.endsWith("@no-email.local") ? email : undefined,
      name: fullName,
      phone: typeof customerRow.phone === "string" && customerRow.phone ? customerRow.phone : undefined,
      metadata: {
        crm_customer_id: String(customerRow.id),
        account_number: String(customerRow.account_number || ""),
      },
    });
    stripeCustomerId = created.id;
    status = "created";
  }

  await supabaseAdmin
    .from("customers")
    .update({ stripe_customer_id: stripeCustomerId })
    .eq("id", customerRow.id);

  if (customerRow.auth_user_id) {
    await supabaseAdmin
      .from("customer_profiles")
      .update({ stripe_customer_id: stripeCustomerId })
      .eq("id", customerRow.auth_user_id);
  }

  return { stripeCustomerId, status };
}

async function creditLaborHoursIdempotent(
  supabaseAdmin: ReturnType<typeof createClient>,
  customerRow: Record<string, unknown>,
  hours: number,
  amountCents: number,
  idempotencyKey: string,
  description: string
) {
  if (!hours || hours <= 0) return;

  const { data: lastTx } = await supabaseAdmin
    .from("labor_hour_transactions")
    .select("running_balance")
    .eq("customer_id", customerRow.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const prevBal = Number(lastTx?.running_balance || 0);
  const { error } = await supabaseAdmin.from("labor_hour_transactions").insert({
    customer_id: customerRow.id,
    account_number: customerRow.account_number || "1000-0000",
    transaction_type: "pack_purchase",
    hours_delta: hours,
    cost_amount: Number((amountCents / 100).toFixed(2)),
    running_balance: prevBal + hours,
    stripe_event_id: idempotencyKey,
    description,
  });

  if (error && error.code !== "23505") {
    throw error;
  }

  if (customerRow.auth_user_id) {
    await supabaseAdmin.from("labor_block_purchases").upsert(
      {
        customer_id: customerRow.auth_user_id,
        block_name: description,
        total_hours: hours,
        used_hours: 0,
        amount_cents: amountCents,
        stripe_session_id: idempotencyKey,
        status: "active",
      },
      { onConflict: "stripe_session_id" }
    );
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      return jsonResponse({ error: "Stripe is not configured (missing STRIPE_SECRET_KEY)." }, 503);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const { data: adminProfile } = await supabaseAdmin
      .from("admin_profiles")
      .select("id, role, is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminProfile || adminProfile.is_active === false) {
      return jsonResponse({ error: "Forbidden: active admin_profiles staff access required" }, 403);
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-06-20" });
    const payload = await req.json();
    const action = payload?.action;
    const origin = req.headers.get("origin") || "https://www.naileditpropertysolutions.com";

    if (action === "backfill_stripe_customers") {
      let query = supabaseAdmin.from("customers").select("*").is("stripe_customer_id", null);
      if (payload.customerId) {
        query = supabaseAdmin.from("customers").select("*").eq("id", payload.customerId);
      }
      const { data: rows, error: listErr } = await query;
      if (listErr) throw listErr;

      let matched = 0;
      let created = 0;
      let skipped = 0;
      const errors: string[] = [];

      for (const row of rows || []) {
        try {
          const res = await ensureStripeCustomer(stripe, supabaseAdmin, row);
          if (res.status === "matched") matched += 1;
          else if (res.status === "created") created += 1;
          else skipped += 1;
        } catch (err) {
          errors.push(`${row.email || row.id}: ${err.message}`);
        }
      }

      return jsonResponse({
        ok: true,
        total: (rows || []).length,
        matched,
        created,
        skipped,
        errors,
      });
    }

    if (action === "get_payment_methods") {
      if (!payload.customerId) return jsonResponse({ error: "customerId is required" }, 400);
      const { data: cust, error: custErr } = await supabaseAdmin
        .from("customers")
        .select("*")
        .eq("id", payload.customerId)
        .maybeSingle();
      if (custErr || !cust) return jsonResponse({ error: "Customer not found" }, 404);

      if (!cust.stripe_customer_id) {
        return jsonResponse({ hasSavedCard: false, cards: [], defaultPaymentMethodId: null });
      }

      const [pmList, stripeCust] = await Promise.all([
        stripe.paymentMethods.list({ customer: cust.stripe_customer_id, type: "card", limit: 10 }),
        stripe.customers.retrieve(cust.stripe_customer_id),
      ]);

      const defaultPm = !("deleted" in stripeCust)
        ? (typeof stripeCust.invoice_settings?.default_payment_method === "string"
            ? stripeCust.invoice_settings.default_payment_method
            : stripeCust.invoice_settings?.default_payment_method?.id || null)
        : null;

      const cards = pmList.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand || "card",
        last4: pm.card?.last4 || "****",
        exp_month: pm.card?.exp_month,
        exp_year: pm.card?.exp_year,
        isDefault: pm.id === defaultPm,
      }));

      return jsonResponse({
        hasSavedCard: cards.length > 0,
        defaultPaymentMethodId: defaultPm || cards[0]?.id || null,
        cards,
      });
    }

    if (action === "create_charge") {
      const {
        customerId,
        itemType,
        planId,
        invoiceId: existingInvoiceId,
        customTitle,
        amountCents: rawAmountCents,
        propertyId,
        collectionMode,
        offlineMethod,
        referenceNote,
        useGrandfatheredRate,
        customHours,
        hours: customLaborHours,
      } = payload;

      if (!customerId) return jsonResponse({ error: "customerId is required" }, 400);

      const { data: cust, error: custErr } = await supabaseAdmin
        .from("customers")
        .select("*")
        .eq("id", customerId)
        .maybeSingle();
      if (custErr || !cust) return jsonResponse({ error: "Customer not found" }, 404);

      const planCfg = planId ? PLAN_CONFIG[planId] : null;
      const legacyActive = Boolean(useGrandfatheredRate) && isGrandfatheredActive(cust);
      let chargeCents = 0;
      let description = "";
      let stripeMode: "subscription" | "payment" = "payment";
      let blockHours = 0;
      let lineCategory: "materials" | "labor" | "diagnostic" | "other" = "other";
      let useInlineCustomRate = false;

      if (itemType === "existing_invoice") {
        if (!existingInvoiceId) return jsonResponse({ error: "invoiceId is required" }, 400);
        const { data: invRow, error: invErr } = await supabaseAdmin
          .from("invoices")
          .select("*")
          .eq("id", existingInvoiceId)
          .eq("customer_id", customerId)
          .maybeSingle();
        if (invErr || !invRow) return jsonResponse({ error: "Invoice not found" }, 404);
        if (invRow.status === "paid") return jsonResponse({ error: "Invoice is already paid" }, 400);
        chargeCents = Math.round(Number(invRow.total_due || 0) * 100);
        description = `Invoice ${invRow.invoice_number}`;
      } else if (itemType === "custom") {
        if (legacyActive && Number(customLaborHours) > 0) {
          const hrs = Number(customLaborHours);
          const rateDollars = Number(cust.custom_hourly_rate);
          const rateCents = Math.round(rateDollars * 100);
          chargeCents = Math.round(rateCents * hrs);
          description = (customTitle || "").trim() || `Labor Service (${hrs} hrs @ $${rateDollars.toFixed(2)}/hr)`;
          lineCategory = "labor";
        } else {
          chargeCents = Math.round(Number(rawAmountCents || 0));
          description = (customTitle || "").trim() || "Custom Property Service Charge";
          lineCategory = "other";
        }
      } else if (itemType === "labor_pack" && legacyActive) {
        const hrs = Number(customHours) > 0 ? Number(customHours) : (planCfg?.hours || 0);
        if (hrs <= 0) return jsonResponse({ error: "Invalid labor pack hours" }, 400);
        const rateDollars = Number(cust.custom_hourly_rate);
        const rateCents = Math.round(rateDollars * 100);
        chargeCents = Math.round(rateCents * hrs);
        blockHours = hrs;
        description = `${hrs}-Hour Legacy Labor Pack (@ $${rateDollars.toFixed(2)}/hr)`;
        stripeMode = "payment";
        lineCategory = "labor";
        useInlineCustomRate = true;
      } else if (planCfg) {
        chargeCents = planCfg.amountCents;
        description = planCfg.label;
        stripeMode = planCfg.mode;
        blockHours = planCfg.hours || 0;
        lineCategory = planId === "diagnostic" ? "diagnostic" : blockHours > 0 ? "labor" : "other";
      } else {
        return jsonResponse({ error: "Invalid charge selection" }, 400);
      }

      if (chargeCents <= 0) {
        return jsonResponse({ error: "Charge amount must be greater than $0.00" }, 400);
      }

      // Ensure a public.invoices record exists
      let targetInvoiceId = existingInvoiceId || null;
      let targetInvoiceNumber = "";

      if (targetInvoiceId) {
        const { data: invExisting } = await supabaseAdmin
          .from("invoices")
          .select("invoice_number")
          .eq("id", targetInvoiceId)
          .single();
        targetInvoiceNumber = invExisting?.invoice_number || "";
      } else {
        targetInvoiceNumber = generateInvoiceNumber();
        const dollars = Number((chargeCents / 100).toFixed(2));
        const { data: createdInv, error: createInvErr } = await supabaseAdmin
          .from("invoices")
          .insert({
            invoice_number: targetInvoiceNumber,
            customer_id: cust.id,
            account_number: cust.account_number || "1000-0000",
            property_id: propertyId || null,
            status: collectionMode === "offline" ? "paid" : "sent",
            issue_date: getEasternDateISO(),
            subtotal: dollars,
            tax_amount: 0,
            credit_applied: 0,
            total_due: dollars,
            notes: referenceNote ? String(referenceNote).trim() : description,
            plan_id: planId || null,
            block_hours: blockHours > 0 ? blockHours : null,
          })
          .select("id")
          .single();
        if (createInvErr || !createdInv) throw createInvErr || new Error("Failed to create invoice");
        targetInvoiceId = createdInv.id;

        await supabaseAdmin.from("invoice_line_items").insert({
          invoice_id: targetInvoiceId,
          category: lineCategory,
          description,
          quantity: 1,
          unit_price: dollars,
          line_total: dollars,
        });
      }

      // MODE 3: Offline Payment
      if (collectionMode === "offline") {
        const allowedMethods = ["cash", "check", "zelle", "venmo", "other"];
        const method = allowedMethods.includes(offlineMethod) ? offlineMethod : "other";
        const paidAt = new Date().toISOString();

        await supabaseAdmin
          .from("invoices")
          .update({
            status: "paid",
            payment_method: method,
            paid_at: paidAt,
            notes: referenceNote ? String(referenceNote).trim() : undefined,
            updated_at: paidAt,
          })
          .eq("id", targetInvoiceId);

        if (blockHours > 0) {
          await creditLaborHoursIdempotent(
            supabaseAdmin,
            cust,
            blockHours,
            chargeCents,
            `offline-${targetInvoiceId}`,
            `Offline Payment (${method.toUpperCase()}): ${description}`
          );
        }

        if (itemType === "plan" && planId) {
          await supabaseAdmin
            .from("customers")
            .update({ subscription_tier: planId, status: "active" })
            .eq("id", cust.id);
        }

        // Sync offline invoice payment into canonical payment_records & Live Ops feed
        const methodLabel = formatOfflineMethodLabel(method);
        const { error: payRecErr } = await supabaseAdmin
          .from("payment_records")
          .upsert(
            {
              customer_id: cust.id,
              client_account_number: cust.account_number || null,
              source_type: "invoice",
              source_id: targetInvoiceId,
              invoice_id: targetInvoiceId,
              reference_label: targetInvoiceNumber || `INV-${String(targetInvoiceId).slice(0, 8).toUpperCase()}`,
              description: referenceNote ? String(referenceNote).trim() : description,
              amount_cents: chargeCents,
              payment_method: methodLabel,
              payment_source: "offline",
              status: "paid",
              paid_at: paidAt,
              updated_at: paidAt,
            },
            { onConflict: "source_type,source_id" }
          );
        if (payRecErr) {
          console.error("admin-billing-action payment_records upsert error:", payRecErr);
        }

        try {
          const { data: existingFeed } = await supabaseAdmin
            .from("admin_activity_feed")
            .select("id")
            .eq("event_type", "offline_payment")
            .contains("metadata", { source_type: "invoice", source_id: targetInvoiceId })
            .limit(1);
          if (!existingFeed || existingFeed.length === 0) {
            const clientName = `${cust.first_name || ""} ${cust.last_name || ""}`.trim() || String(cust.email || "Client");
            const acct = cust.account_number ? ` (${cust.account_number})` : "";
            await supabaseAdmin.from("admin_activity_feed").insert({
              event_type: "offline_payment",
              title: `Offline Payment (${methodLabel}): ${clientName}${acct}`,
              subtitle: targetInvoiceNumber || description,
              amount_cents: chargeCents,
              customer_id: cust.id,
              metadata: {
                source_type: "invoice",
                source_id: targetInvoiceId,
                payment_method: methodLabel,
                payment_source: "offline",
                reference_label: targetInvoiceNumber || null,
                client_account_number: cust.account_number || null,
              },
            });
          }
        } catch (feedErr) {
          console.warn("admin-billing-action offline activity feed warning:", feedErr);
        }

        return jsonResponse({
          ok: true,
          mode: "offline",
          invoiceId: targetInvoiceId,
          invoiceNumber: targetInvoiceNumber,
          paymentMethod: method,
        });
      }

      // Ensure Stripe customer exists for Payment Link or Saved Card
      const { stripeCustomerId } = await ensureStripeCustomer(stripe, supabaseAdmin, cust);

      const createHostedCheckout = async () => {
        const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = planCfg && !useInlineCustomRate
          ? [{ price: await resolveStripePriceId(stripe, Deno.env.get(planCfg.envKey) || planCfg.defaultProductId), quantity: 1 }]
          : [{
              price_data: {
                currency: "usd",
                unit_amount: chargeCents,
                product_data: { name: description },
              },
              quantity: 1,
            }];

        const session = await stripe.checkout.sessions.create({
          mode: stripeMode,
          customer: stripeCustomerId,
          line_items: lineItems,
          allow_promotion_codes: true,
          success_url: `${origin}/dashboard?tab=billing&checkout=success`,
          cancel_url: `${origin}/dashboard?tab=billing&checkout=cancelled`,
          metadata: {
            customer_id: cust.auth_user_id ? String(cust.auth_user_id) : "",
            crm_customer_id: String(cust.id),
            crm_invoice_id: String(targetInvoiceId),
            plan_id: planId || (itemType === "existing_invoice" ? "invoice_payment" : "custom_charge"),
            property_id: propertyId || "",
            block_hours: blockHours > 0 ? String(blockHours) : "",
            block_name: description,
          },
        });

        await supabaseAdmin
          .from("invoices")
          .update({
            status: "sent",
            stripe_checkout_session_id: session.id,
            payment_url: session.url,
            payment_method: "stripe_checkout",
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetInvoiceId);

        return session;
      };

      // MODE 1: Send / Generate Payment Link
      if (collectionMode === "payment_link") {
        const session = await createHostedCheckout();
        return jsonResponse({
          ok: true,
          mode: "payment_link",
          invoiceId: targetInvoiceId,
          invoiceNumber: targetInvoiceNumber,
          paymentUrl: session.url,
          sessionId: session.id,
        });
      }

      // MODE 2: Charge Saved Card (off-session)
      if (collectionMode === "saved_card") {
        const pmList = await stripe.paymentMethods.list({ customer: stripeCustomerId, type: "card", limit: 1 });
        const stripeCust = await stripe.customers.retrieve(stripeCustomerId);
        const defaultPm = !("deleted" in stripeCust)
          ? (typeof stripeCust.invoice_settings?.default_payment_method === "string"
              ? stripeCust.invoice_settings.default_payment_method
              : stripeCust.invoice_settings?.default_payment_method?.id || null)
          : null;
        const pmId = defaultPm || pmList.data[0]?.id;

        if (!pmId) {
          return jsonResponse({ error: "No saved card on file for this client. Use Payment Link instead." }, 400);
        }

        if (stripeMode === "subscription" && planCfg) {
          const priceId = await resolveStripePriceId(stripe, Deno.env.get(planCfg.envKey) || planCfg.defaultProductId);
          const sub = await stripe.subscriptions.create({
            customer: stripeCustomerId,
            items: [{ price: priceId }],
            default_payment_method: pmId,
            payment_behavior: "allow_incomplete",
            expand: ["latest_invoice.payment_intent"],
            metadata: {
              customer_id: cust.auth_user_id ? String(cust.auth_user_id) : "",
              crm_customer_id: String(cust.id),
              crm_invoice_id: String(targetInvoiceId),
              plan_id: planId,
              property_id: propertyId || "",
            },
          });

          const latestInv = typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
          const pi = latestInv && typeof latestInv.payment_intent === "object" ? latestInv.payment_intent : null;

          if (pi && (pi.status === "requires_action" || pi.status === "requires_payment_method")) {
            const fallbackUrl = latestInv?.hosted_invoice_url || (await createHostedCheckout()).url;
            await supabaseAdmin
              .from("invoices")
              .update({ payment_url: fallbackUrl, stripe_invoice_id: latestInv?.id || null })
              .eq("id", targetInvoiceId);
            return jsonResponse({
              ok: false,
              requiresAction: true,
              paymentUrl: fallbackUrl,
              invoiceId: targetInvoiceId,
              message: "3D Secure authentication required. Send the generated payment link to the client.",
            });
          }

          const paidAt = new Date().toISOString();
          await supabaseAdmin
            .from("invoices")
            .update({
              status: "paid",
              payment_method: "stripe_card",
              stripe_invoice_id: latestInv?.id || null,
              payment_url: latestInv?.hosted_invoice_url || null,
              paid_at: paidAt,
              updated_at: paidAt,
            })
            .eq("id", targetInvoiceId);

          await supabaseAdmin
            .from("customers")
            .update({ subscription_tier: planId, status: "active" })
            .eq("id", cust.id);

          if (cust.auth_user_id) {
            const resolvedPropertyId = await resolvePortalPropertyId(
              supabaseAdmin,
              propertyId || null,
              String(cust.auth_user_id)
            );
            const { error: subUpsertErr } = await supabaseAdmin.from("customer_subscriptions").upsert(
              {
                customer_id: cust.auth_user_id,
                property_id: resolvedPropertyId,
                tier_id: planId,
                status: normalizeSubscriptionStatus(sub.status),
                stripe_customer_id: stripeCustomerId,
                stripe_subscription_id: sub.id,
                current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
                current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
                cancel_at_period_end: sub.cancel_at_period_end,
                updated_at: paidAt,
              },
              { onConflict: "stripe_subscription_id" }
            );
            if (subUpsertErr) {
              console.error("admin-billing-action customer_subscriptions upsert error:", subUpsertErr);
            }
          }

          return jsonResponse({
            ok: true,
            mode: "saved_card",
            invoiceId: targetInvoiceId,
            invoiceNumber: targetInvoiceNumber,
            subscriptionId: sub.id,
          });
        }

        // One-time off-session PaymentIntent
        try {
          const pi = await stripe.paymentIntents.create({
            amount: chargeCents,
            currency: "usd",
            customer: stripeCustomerId,
            payment_method: pmId,
            off_session: true,
            confirm: true,
            description: `${description} (${targetInvoiceNumber})`,
            metadata: {
              customer_id: cust.auth_user_id ? String(cust.auth_user_id) : "",
              crm_customer_id: String(cust.id),
              crm_invoice_id: String(targetInvoiceId),
              plan_id: planId || (itemType === "existing_invoice" ? "invoice_payment" : "custom_charge"),
              block_hours: blockHours > 0 ? String(blockHours) : "",
              block_name: description,
            },
          });

          const paidAt = new Date().toISOString();
          await supabaseAdmin
            .from("invoices")
            .update({
              status: "paid",
              payment_method: "stripe_card",
              paid_at: paidAt,
              updated_at: paidAt,
            })
            .eq("id", targetInvoiceId);

          if (blockHours > 0) {
            await creditLaborHoursIdempotent(
              supabaseAdmin,
              cust,
              blockHours,
              chargeCents,
              pi.id,
              `Saved Card Charge: ${description}`
            );
          }

          return jsonResponse({
            ok: true,
            mode: "saved_card",
            invoiceId: targetInvoiceId,
            invoiceNumber: targetInvoiceNumber,
            paymentIntentId: pi.id,
          });
        } catch (stripeErr) {
          if (stripeErr.code === "authentication_required" || stripeErr.raw?.code === "authentication_required") {
            const session = await createHostedCheckout();
            return jsonResponse({
              ok: false,
              requiresAction: true,
              paymentUrl: session.url,
              invoiceId: targetInvoiceId,
              message: "Card requires 3D Secure verification. Generated a Payment Link instead.",
            });
          }
          throw stripeErr;
        }
      }

      return jsonResponse({ error: `Unsupported collectionMode: ${collectionMode}` }, 400);
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse({ error: err.message || "Admin billing action failed" }, 500);
  }
});
