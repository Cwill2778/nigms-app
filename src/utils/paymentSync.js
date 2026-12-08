import { supabase } from '../lib/supabase';

async function emitOfflineActivityFeed({ customer, amountCents, method, referenceLabel, sourceType, sourceId }) {
  try {
    const clientName =
      `${customer?.first_name || ''} ${customer?.last_name || ''}`.trim() ||
      customer?.email ||
      'Client';
    const acct = customer?.account_number ? ` (${customer.account_number})` : '';
    const title = `Offline Payment (${method}): ${clientName}${acct}`;
    const subtitle = referenceLabel || (sourceType === 'timesheet' ? 'Weekly Timesheet' : 'Service Invoice');

    const { data: existingFeed } = await supabase
      .from('admin_activity_feed')
      .select('id')
      .eq('event_type', 'offline_payment')
      .contains('metadata', { source_type: sourceType, source_id: sourceId })
      .limit(1);

    if (existingFeed && existingFeed.length > 0) return;

    await supabase.from('admin_activity_feed').insert({
      event_type: 'offline_payment',
      title,
      subtitle,
      amount_cents: amountCents,
      customer_id: customer?.id || null,
      metadata: {
        source_type: sourceType,
        source_id: sourceId,
        payment_method: method,
        payment_source: 'offline',
        reference_label: referenceLabel || null,
        client_account_number: customer?.account_number || null,
      },
    });
  } catch (err) {
    console.warn('emitOfflineActivityFeed skipped:', err?.message || err);
  }
}

/**
 * Syncs a saved/updated legacy_timesheet to `public.payment_records`.
 * Upserts when `status === 'paid'`, or marks any prior payment record `'void'`
 * if the timesheet is unmarked from paid.
 */
export async function syncTimesheetPayment({ customer, timesheet }) {
  try {
    if (!timesheet?.id || !customer?.id) return { ok: true };

    if (timesheet.status === 'paid') {
      const amountCents = Math.round(Number(timesheet.net_total || 0) * 100);
      const method = (timesheet.payment_method || 'Check').trim();
      const referenceLabel = `Timesheet WE ${timesheet.week_ending}`;
      const description = `Weekly Timesheet (${timesheet.cycle_label || 'Standard'}) — ${Number(timesheet.total_hours || 0).toFixed(2)} hrs`;

      const { error } = await supabase.from('payment_records').upsert(
        {
          customer_id: customer.id,
          client_account_number: customer.account_number || null,
          source_type: 'timesheet',
          source_id: timesheet.id,
          timesheet_id: timesheet.id,
          reference_label: referenceLabel,
          description,
          amount_cents: amountCents,
          payment_method: method,
          payment_source: 'offline',
          status: 'paid',
          paid_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'source_type,source_id' }
      );

      if (error) {
        console.error('syncTimesheetPayment upsert error:', error);
        return { ok: false, error: error.message };
      }

      await emitOfflineActivityFeed({
        customer,
        amountCents,
        method,
        referenceLabel,
        sourceType: 'timesheet',
        sourceId: timesheet.id,
      });

      return { ok: true };
    }

    // Reversal: if unmarked from paid, void any synced payment record
    await supabase
      .from('payment_records')
      .update({ status: 'void', updated_at: new Date().toISOString() })
      .eq('source_type', 'timesheet')
      .eq('source_id', timesheet.id);

    return { ok: true };
  } catch (err) {
    console.error('syncTimesheetPayment exception:', err);
    return { ok: false, error: err?.message || 'Payment sync failed' };
  }
}

/**
 * Syncs a CRM `invoices` row to `public.payment_records`.
 * Upserts when `status === 'paid'`, or voids any prior offline payment record
 * if the invoice is reverted/voided.
 */
export async function syncInvoicePayment({ customer, invoice, paymentMethod = 'Offline' }) {
  try {
    if (!invoice?.id || !customer?.id) return { ok: true };

    if (invoice.status === 'paid') {
      const amountCents = Math.round(Number(invoice.total_due || 0) * 100);
      const method = (invoice.payment_method || paymentMethod || 'Offline').trim();
      const referenceLabel = invoice.invoice_number || `INV-${invoice.id.slice(0, 8).toUpperCase()}`;
      const description = invoice.notes?.trim() || `Service Invoice ${referenceLabel}`;

      const { error } = await supabase.from('payment_records').upsert(
        {
          customer_id: customer.id,
          client_account_number: customer.account_number || invoice.account_number || null,
          source_type: 'invoice',
          source_id: invoice.id,
          invoice_id: invoice.id,
          reference_label: referenceLabel,
          description,
          amount_cents: amountCents,
          payment_method: method,
          payment_source: 'offline',
          status: 'paid',
          paid_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'source_type,source_id' }
      );

      if (error) {
        console.error('syncInvoicePayment upsert error:', error);
        return { ok: false, error: error.message };
      }

      await emitOfflineActivityFeed({
        customer,
        amountCents,
        method,
        referenceLabel,
        sourceType: 'invoice',
        sourceId: invoice.id,
      });

      return { ok: true };
    }

    await supabase
      .from('payment_records')
      .update({ status: 'void', updated_at: new Date().toISOString() })
      .eq('source_type', 'invoice')
      .eq('source_id', invoice.id);

    return { ok: true };
  } catch (err) {
    console.error('syncInvoicePayment exception:', err);
    return { ok: false, error: err?.message || 'Invoice payment sync failed' };
  }
}
