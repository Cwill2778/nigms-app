import { forwardRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { SITE_CONFIG } from '../../config/site';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { CHARLES_SIGNATURE_SRC } from '../dashboard/CharlesSignature';

function formatMoney(cents) {
  if (cents === null || cents === undefined || cents === 0) return 'Included';
  const val = cents / 100;
  return val.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export const OfficialCertifiedRecordSheet = forwardRef(function OfficialCertifiedRecordSheet(
  {
    showGuides = false,
    businessAddress: propBusinessAddress,
    recordId,
    issueDate,
    recipientName,
    mailingStreet,
    mailingCityStateZip,
    propertyDisplayAddress,
    planLabel,
    entriesLabel,
    gateCode,
    serviceRows = [],
    assets = [],
    equipment = [],
    photos = [],
    totalPaidCents = 0,
    activeSubStatus = 'N/A',
    privateAdminNotes = '',
    inspectorSummary = '',
    sections = {
      accountSummary: true,
      serviceHistory: true,
      assetsRegistry: true,
      billingSummary: false,
      servicePhotos: true,
      privateAccessNotes: false,
    },
  },
  ref
) {
  const hookBusinessAddress = useBusinessAddress();
  const businessAddress = propBusinessAddress || hookBusinessAddress;

  return (
    <div
      ref={ref}
      className="trifold-mailer-sheet"
      style={{
        position: 'relative',
        width: '8.5in',
        minHeight: '11in',
        margin: '0 auto',
        background: '#FFFFFF',
        color: '#111827',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        boxSizing: 'border-box',
      }}
    >
      {/* Subtle 0.2in Print-Friendly Fold Tick Marks on Left & Right Edges */}
      <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
      <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
      <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
      <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />

      {/* On-Screen Only #10 Envelope Window & Fold Guides */}
      {showGuides && (
        <div className="envelope-guide-overlay" style={{ pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', top: '3.67in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }}>
            <span style={{ position: 'absolute', right: '0.25in', top: '-16px', fontSize: '9px', color: '#2563EB', fontWeight: 700, background: '#EFF6FF', padding: '1px 5px' }}>
              FOLD LINE 1 (3.67in)
            </span>
          </div>
          <div style={{ position: 'absolute', top: '7.33in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }}>
            <span style={{ position: 'absolute', right: '0.25in', top: '-16px', fontSize: '9px', color: '#2563EB', fontWeight: 700, background: '#EFF6FF', padding: '1px 5px' }}>
              FOLD LINE 2 (7.33in)
            </span>
          </div>
          <div
            style={{
              position: 'absolute',
              top: '2.0in',
              left: '0.875in',
              width: '4.5in',
              height: '1.125in',
              border: '1.5px dashed rgba(220, 38, 38, 0.65)',
              borderRadius: '4px',
            }}
          >
            <span style={{ position: 'absolute', right: '6px', top: '3px', fontSize: '9px', color: '#DC2626', fontWeight: 700 }}>
              #10 WINDOW (2.0in x 0.875in)
            </span>
          </div>
        </div>
      )}

      {/* TOP PANEL (0in - 3.67in): Envelope Window Zone */}
      <div style={{ position: 'relative', height: '3.67in', width: '100%', boxSizing: 'border-box' }}>
        {/* Return Address Block */}
        <div style={{ position: 'absolute', top: '0.5in', left: '0.6in', width: '3.5in', fontSize: '10.5px', lineHeight: 1.4, color: '#111827' }}>
          <div style={{ fontWeight: 800, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            Nailed It Property Solutions
          </div>
          <div>{businessAddress}</div>
          <div>{SITE_CONFIG.phoneDisplay} &middot; {SITE_CONFIG.email}</div>
          <div>naileditpropertysolutions.com</div>
        </div>

        {/* Document Header Badge */}
        <div style={{ position: 'absolute', top: '0.5in', right: '0.6in', textAlign: 'right', fontSize: '10.5px', lineHeight: 1.45, color: '#111827' }}>
          <div style={{ display: 'inline-block', background: '#111827', color: '#FFFFFF', padding: '3px 9px', fontSize: '9.5px', fontWeight: 700, letterSpacing: '0.9px', textTransform: 'uppercase', marginBottom: '4px' }}>
            Official Certified Property Record
          </div>
          <div><strong>Record ID:</strong> <code>{recordId}</code></div>
          <div><strong>Issue Date:</strong> {issueDate || new Date().toLocaleDateString()}</div>
        </div>

        {/* Recipient Mailing Address Block (Strict #10 Window Zone) */}
        <div
          style={{
            position: 'absolute',
            top: '2.05in',
            left: '0.95in',
            width: '3.85in',
            height: '1.05in',
            overflow: 'hidden',
            fontSize: '12px',
            lineHeight: 1.45,
            color: '#111827',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '13px' }}>{recipientName || 'Valued Client'}</div>
          <div>{mailingStreet || 'Address on file'}</div>
          <div>{mailingCityStateZip || 'Rome, GA'}</div>
        </div>
      </div>

      {/* MIDDLE & BOTTOM PANELS (3.67in -> end) */}
      <div style={{ padding: '0.25in 0.6in 0.5in 0.6in' }}>
        {/* Property & Certification Summary */}
        {sections.accountSummary && (
          <div className="record-section" style={{ marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #D1D5DB' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
              <h2 style={{ margin: 0, fontSize: '13.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                Property &amp; Certification Summary
              </h2>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>{entriesLabel}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 18px', fontSize: '11.5px', marginBottom: '8px' }}>
              <div><strong>Property Address:</strong> {propertyDisplayAddress}</div>
              <div><strong>Property Owner:</strong> {recipientName}</div>
              <div><strong>Active Plan / Tier:</strong> {planLabel}</div>
              <div><strong>Verified Records:</strong> {entriesLabel}</div>
              {sections.privateAccessNotes && gateCode && (
                <div><strong>Gate / Access Code:</strong> {gateCode}</div>
              )}
            </div>
            <p style={{ margin: 0, fontSize: '11px', color: '#374151', lineHeight: 1.45 }}>
              This Certified Property Record confirms that the maintenance, diagnostics, and repair work documented below was completed and verified by <strong>Nailed It Property Solutions</strong>.
            </p>
          </div>
        )}

        {/* Verified Service History */}
        {sections.serviceHistory && (
          <div className="record-section" style={{ marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
              Verified Service History
            </h2>
            {serviceRows.length === 0 ? (
              <p style={{ fontSize: '11.5px', color: '#6B7280', margin: 0 }}>No verified service entries recorded in this date range.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                <thead>
                  <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                    <th style={{ padding: '5px 8px 5px 0', width: '78px' }}>Date</th>
                    <th style={{ padding: '5px 8px 5px 0', width: '120px' }}>Category</th>
                    <th style={{ padding: '5px 8px 5px 0' }}>Description of Work</th>
                    <th style={{ padding: '5px 8px 5px 0', width: '125px' }}>Technician</th>
                    <th style={{ padding: '5px 0', textAlign: 'right', width: '70px' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {serviceRows.map((row) => (
                    <tr key={row.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                      <td style={{ padding: '6px 8px 6px 0', whiteSpace: 'nowrap', verticalAlign: 'top' }}>{new Date(row.date).toLocaleDateString()}</td>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: 600, verticalAlign: 'top' }}>{row.category}</td>
                      <td style={{ padding: '6px 8px 6px 0', verticalAlign: 'top' }}>{row.description}</td>
                      <td style={{ padding: '6px 8px 6px 0', verticalAlign: 'top' }}>{row.tech}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'top' }}>{formatMoney(row.amountCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Registered Assets & Warranties */}
        {sections.assetsRegistry && (assets.length > 0 || equipment.length > 0) && (
          <div className="record-section" style={{ marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
              Registered Equipment &amp; Warranties
            </h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                  <th style={{ padding: '5px 8px 5px 0' }}>System / Asset</th>
                  <th style={{ padding: '5px 8px 5px 0' }}>Model / Serial</th>
                  <th style={{ padding: '5px 8px 5px 0' }}>Installed</th>
                  <th style={{ padding: '5px 0' }}>Warranty Exp.</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                    <td style={{ padding: '5px 8px 5px 0', fontWeight: 600 }}>{a.name} ({a.category})</td>
                    <td style={{ padding: '5px 8px 5px 0' }}>{[a.model, a.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                    <td style={{ padding: '5px 8px 5px 0' }}>{a.install_date ? new Date(a.install_date).toLocaleDateString() : '—'}</td>
                    <td style={{ padding: '5px 0' }}>{a.warranty_expiry ? new Date(a.warranty_expiry).toLocaleDateString() : '—'}</td>
                  </tr>
                ))}
                {equipment.map((eq) => (
                  <tr key={eq.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                    <td style={{ padding: '5px 8px 5px 0', fontWeight: 600 }}>{eq.equipment_type}{eq.brand ? ` (${eq.brand})` : ''}</td>
                    <td style={{ padding: '5px 8px 5px 0' }}>{[eq.model_number, eq.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                    <td style={{ padding: '5px 8px 5px 0' }}>{eq.install_date ? new Date(eq.install_date).toLocaleDateString() : '—'}</td>
                    <td style={{ padding: '5px 0' }}>{eq.warranty_expiration ? new Date(eq.warranty_expiration).toLocaleDateString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Billing Summary (Optional) */}
        {sections.billingSummary && (
          <div className="record-section" style={{ marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 6px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
              Account Billing Summary
            </h2>
            <div style={{ fontSize: '11.5px' }}>
              <strong>Total Paid to Date:</strong> {formatMoney(totalPaidCents)} &middot; <strong>Subscription Status:</strong> {activeSubStatus || 'N/A'}
            </div>
          </div>
        )}

        {/* Private Admin Notes (Default Unchecked) */}
        {sections.privateAccessNotes && privateAdminNotes && (
          <div className="record-section" style={{ marginBottom: '16px', padding: '8px 10px', background: '#FEF3C7', border: '1px solid #F59E0B', fontSize: '11px' }}>
            <strong>Internal Admin Notes (Private):</strong> {privateAdminNotes}
          </div>
        )}

        {/* Service Photos */}
        {sections.servicePhotos && photos.length > 0 && (
          <div className="record-section" style={{ marginBottom: '16px' }}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
              Service Documentation Photos
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px' }}>
              {photos.map((p) => (
                <img
                  key={p.path || p.url}
                  src={p.url}
                  alt="Service documentation"
                  style={{ width: '100%', height: '95px', objectFit: 'cover', borderRadius: '3px', border: '1px solid #D1D5DB' }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Custom Inspector Summary */}
        {inspectorSummary.trim() && (
          <div className="record-section" style={{ marginBottom: '16px', padding: '10px', background: '#F9FAFB', borderLeft: '3px solid #111827', fontSize: '11.5px' }}>
            <strong>Official Certification / Inspector Summary:</strong>
            <div style={{ marginTop: '3px', whiteSpace: 'pre-wrap' }}>{inspectorSummary}</div>
          </div>
        )}

        {/* Bottom Official Seal & Verification Footer */}
        <div className="record-section signature-block" style={{ borderTop: '2px solid #111827', paddingTop: '10px', marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: '10.5px', color: '#374151', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700, color: '#111827', marginBottom: '2px' }}>
              <CheckCircle2 size={13} color="#059669" />
              <span>{SITE_CONFIG.workmanshipGuarantee}</span>
            </div>
            <div>Record ID: <code>{recordId}</code> &middot; Verify at naileditpropertysolutions.com</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <img
              src={CHARLES_SIGNATURE_SRC}
              alt="Charles Willis Signature"
              style={{ height: '28px', objectFit: 'contain', display: 'block', marginLeft: 'auto', marginBottom: '2px' }}
            />
            <div style={{ borderTop: '1px solid #111827', paddingTop: '3px', minWidth: '210px', fontWeight: 700, color: '#111827' }}>
              Charles Willis — Nailed It Property Solutions
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
