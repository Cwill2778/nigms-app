-- Align subscription_tiers annual labor hour allotments with policy (5 hrs Advanced, 8 hrs Premier)
UPDATE public.subscription_tiers
SET
  included_hours_per_month = 5,
  description = 'Quarterly seasonal turnover care (4 visits/year) with 5 included annual labor hours and priority dispatch.'
WHERE id = 'advanced';

UPDATE public.subscription_tiers
SET
  included_hours_per_month = 8,
  description = 'Monthly white-glove preventative care (12 visits/year), 8 included annual labor hours, priority emergency dispatch, and 25% off extra repairs.'
WHERE id = 'premier';
