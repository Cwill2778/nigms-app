export const SERVICE_ZONES = [
  { id: '1010', name: 'Downtown Rome' },
  { id: '1020', name: 'West Rome' },
  { id: '1030', name: 'North Rome' },
  { id: '1040', name: 'East Rome' },
  { id: '1050', name: 'South Rome' },
  { id: '2010', name: 'Armuchee' },
  { id: '2020', name: 'Lindale' },
  { id: '2030', name: 'Coosa' },
  { id: '2040', name: 'Cave Spring' },
  { id: '2050', name: 'Shannon' },
  { id: '1000', name: 'Unassigned / Other' },
];

export function getZoneId(zoneName) {
  if (!zoneName) return '1000';
  const normalized = String(zoneName).trim().toLowerCase();
  const match = SERVICE_ZONES.find((z) => z.name.toLowerCase() === normalized);
  return match ? match.id : '1000';
}
