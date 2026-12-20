export const DELIVERY_ZONES = [
  {
    id: 'pickup',
    label: 'In-Store Pickup (Nairobi HQ)',
    fee: 0,
    freeOver: 0,
    eta: 'Ready in 2 hours (Mon–Sat)',
  },
  {
    id: 'nairobi_cbd',
    label: 'Nairobi CBD Rider',
    fee: 200,
    freeOver: 25000,
    eta: 'Same-day delivery (2–4 hrs)',
  },
  {
    id: 'nairobi_metro',
    label: 'Nairobi Metro & Suburbs',
    fee: 350,
    freeOver: 35000,
    eta: 'Same-day / Next business day',
  },
  {
    id: 'upcountry',
    label: 'Upcountry Courier (Nationwide)',
    fee: 600,
    freeOver: 50000,
    eta: '1–3 working days',
  },
];

export const getDeliveryZone = (zoneId) =>
  DELIVERY_ZONES.find((z) => z.id === String(zoneId || '').trim().toLowerCase()) || null;

export const calculateShippingQuote = (zoneId, subtotal = 0) => {
  const zone = getDeliveryZone(zoneId);
  if (!zone) return null;

  const numericSubtotal = Math.max(0, Number(subtotal) || 0);
  const qualifiesFree = zone.fee > 0 && zone.freeOver > 0 && numericSubtotal >= zone.freeOver;
  const shippingFee = qualifiesFree ? 0 : zone.fee;

  return {
    zoneId: zone.id,
    label: zone.label,
    eta: zone.eta,
    shippingFee,
    freeShippingApplied: qualifiesFree,
    freeOver: zone.freeOver,
  };
};
