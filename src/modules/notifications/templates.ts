import { TimeSlot } from '../../generated/prisma/client.js';

/**
 * Données d'une livraison nécessaires aux e-mails.
 * Le repository de notification est la seule source de ce type.
 */
export interface DeliveryEmailData {
  shopId: string;
  reference: string;
  status: string;
  mode: string;
  price: number;
  scheduledDate: Date | null;
  slot: TimeSlot | null;
  pickupAddress: string;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
  dropoffAddress: string;
  recipientName: string;
  recipientPhone: string;
  courierEarning: number | null;
  deliveredAt: Date | null;
  createdAt: Date;
  shop: { name: string };
  courier: { id: string; companyId: string | null } | null;
  fromZone: { name: string };
  toZone: { name: string };
  history: { note: string | null; status: string }[];
}

export interface EmailTemplate {
  subject: string;
  text: string;
  html: string;
}

/** Données d'une tournée nécessaires aux e-mails (phase 2). */
export interface TourEmailData {
  reference: string;
  scheduledDate: Date;
  slot: TimeSlot;
  pickupAddress: string;
  shopName: string;
  distanceMeters: number | null;
  durationMinutes: number | null;
  stops: {
    reference: string;
    recipientName: string;
    dropoffAddress: string;
    price: number;
  }[];
}

/* ------------------------------------------------------------------ */
/* Petits helpers                                                      */
/* ------------------------------------------------------------------ */

const esc = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatPrice = (price: number) => `${price} FCFA`;

const formatDateTime = (date: Date | null | undefined) =>
  date
    ? new Intl.DateTimeFormat('fr-FR', {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: 'Africa/Dakar',
      }).format(date)
    : '—';

const formatSlot = (date: Date | null, slot: TimeSlot | null) => {
  if (!date || !slot) return 'Dès que possible';
  const day = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'Africa/Dakar',
  }).format(date);
  const label: Record<TimeSlot, string> = {
    MORNING: 'matin (avant 12h)',
    AFTERNOON: 'après-midi (avant 16h)',
    EVENING: 'soir (avant 20h)',
  };
  return `${day}, ${label[slot]}`;
};

const infoTable = (rows: [string, string][]) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 24px;">
    ${rows
      .map(
        ([label, value]) => `
    <tr>
      <td style="padding:9px 0;font-size:13px;color:#868e96;width:180px;border-bottom:1px solid #f1f3f5;">${esc(label)}</td>
      <td style="padding:9px 0;font-size:13px;color:#212529;font-weight:bold;border-bottom:1px solid #f1f3f5;">${esc(value)}</td>
    </tr>`,
      )
      .join('')}
  </table>`;

const layout = (title: string, intro: string, body: string) => `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
          <tr>
            <td style="padding:0 4px 16px;">
              <span style="font-size:22px;font-weight:bold;color:#E8590C;">LAFF</span>
              <span style="font-size:12px;color:#868e96;"> &mdash; livraison collaborative &middot; Dakar</span>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border-radius:8px;padding:28px 32px;">
              <h1 style="margin:0 0 8px;font-size:18px;color:#212529;">${esc(title)}</h1>
              <p style="margin:0 0 20px;font-size:14px;color:#495057;line-height:1.5;">${esc(intro)}</p>
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 4px;font-size:11px;color:#adb5bd;line-height:1.6;">
              LAFF &mdash; plateforme de livraison collaborative &middot; Dakar, S&eacute;n&eacute;gal<br>
              Cet e-mail est automatique, inutile d'y r&eacute;pondre.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

const lines = (intro: string, rows: [string, string][], outro = '') => {
  const details = rows
    .map(([label, value]) => `- ${label} : ${value}`)
    .join('\n');
  return [intro, '', details, outro].filter(Boolean).join('\n');
};

const deliveryRows = (d: DeliveryEmailData): [string, string][] => [
  ['Référence', d.reference],
  ['Boutique', d.shop.name],
  ['Trajet', `${d.fromZone.name} → ${d.toZone.name}`],
  ['Collecte', d.pickupAddress],
  ['Dépôt', `${d.dropoffAddress} (${d.recipientName})`],
  [
    'Mode',
    d.mode === 'ECONOMY'
      ? `Économique — ${formatSlot(d.scheduledDate, d.slot)}`
      : 'Classique (dès que possible)',
  ],
  ['Prix', formatPrice(d.price)],
];

/** Lignes d'en-tête communes aux e-mails de tournée. */
const tourRows = (t: TourEmailData): [string, string][] => [
  ['Référence', t.reference],
  ['Boutique', t.shopName],
  ['Collecte', t.pickupAddress],
  ['Créneau', formatSlot(t.scheduledDate, t.slot)],
  ['Arrêts', `${t.stops.length} livraisons`],
  [
    'Estimation',
    `${Math.round((t.distanceMeters ?? 0) / 100) / 10} km, ${t.durationMinutes ?? '—'} min`,
  ],
];

/** Liste des arrêts d'une tournée, dans l'ordre du circuit. */
const tourStopsTable = (t: TourEmailData) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 24px;">
    ${t.stops
      .map(
        (stop, index) => `
    <tr>
      <td style="padding:9px 12px 9px 0;font-size:13px;color:#E8590C;width:28px;border-bottom:1px solid #f1f3f5;font-weight:bold;">${index + 1}</td>
      <td style="padding:9px 0;font-size:13px;color:#212529;border-bottom:1px solid #f1f3f5;">
        <strong>${esc(stop.recipientName)}</strong> — ${esc(stop.dropoffAddress)}<br>
        <span style="color:#868e96;">${esc(stop.reference)} · ${formatPrice(stop.price)}</span>
      </td>
    </tr>`,
      )
      .join('')}
  </table>`;

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

/** Admin : une livraison confirmée est à attribuer (attribution manuelle). */
export const adminAssignmentRequired = (
  d: DeliveryEmailData,
): EmailTemplate => ({
  subject: `À attribuer : livraison ${d.reference}`,
  text: lines(
    `La boutique ${d.shop.name} a confirmé la livraison ${d.reference}. Elle attend une proposition de mission.`,
    deliveryRows(d),
    "Connectez-vous à l'interface admin pour choisir un partenaire.",
  ),
  html: layout(
    'Nouvelle livraison à attribuer',
    "Une boutique a confirmé une livraison. Elle attend une proposition de mission — personne n'a encore été sollicité.",
    infoTable(deliveryRows(d)) +
      '<p style="margin:0;font-size:13px;color:#495057;">Connectez-vous à l\'interface admin pour choisir un partenaire.</p>',
  ),
});

/** Livreur ou entreprise : proposition de mission reçue (TTL 30 minutes). */
export const proposalReceived = (
  d: DeliveryEmailData,
  expiresAt: Date,
): EmailTemplate => {
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Dakar',
  }).format(expiresAt);
  return {
    subject: `Proposition de mission ${d.reference} — réponse avant ${time}`,
    text: lines(
      'Une nouvelle mission vous est proposée. Elle expire dans 30 minutes : répondez vite depuis votre application.',
      deliveryRows(d),
    ),
    html: layout(
      'Proposition de mission',
      'Une nouvelle mission vous est proposée. Elle expire dans 30 minutes : répondez vite depuis votre application.',
      infoTable(deliveryRows(d)),
    ),
  };
};

/** Livreur : mission confirmée après acceptation. */
export const missionAssigned = (d: DeliveryEmailData): EmailTemplate => ({
  subject: `Nouvelle mission : ${d.reference}`,
  text: lines(
    'Votre proposition a été acceptée, la mission vous est attribuée. Bonne route !',
    [
      ...deliveryRows(d),
      ['Destinataire', `${d.recipientName} — ${d.recipientPhone}`],
    ],
  ),
  html: layout(
    `Mission ${d.reference} : c'est à vous`,
    'Votre proposition a été acceptée, la mission vous est attribuée. Bonne route !',
    infoTable([
      ...deliveryRows(d),
      ['Destinataire', `${d.recipientName} — ${d.recipientPhone}`],
    ]),
  ),
});

/** Livreur (et entreprise) : mission annulée par la boutique ou l'admin. */
export const missionCancelled = (d: DeliveryEmailData): EmailTemplate => ({
  subject: `Mission annulée : ${d.reference}`,
  text: lines(
    "La mission vous a été retirée : la livraison a été annulée. Aucune action n'est attendue de votre part.",
    deliveryRows(d),
  ),
  html: layout(
    `Mission ${d.reference} annulée`,
    "La mission vous a été retirée : la livraison a été annulée. Aucune action n'est attendue de votre part.",
    infoTable(deliveryRows(d)),
  ),
});

/** Boutique + admin : incident signalé par le livreur. */
export const incidentReported = (
  d: DeliveryEmailData,
  note?: string | null,
): EmailTemplate => ({
  subject: `Incident sur la livraison ${d.reference}`,
  text: lines(
    'Le livreur a signalé un incident sur la livraison. Un administrateur doit reprendre la main.',
    [...deliveryRows(d), ['Signalement', note || 'Sans précision']],
  ),
  html: layout(
    `Incident sur ${d.reference}`,
    'Le livreur a signalé un incident. Un administrateur doit reprendre la main sur cette livraison.',
    infoTable([...deliveryRows(d), ['Signalement', note || 'Sans précision']]),
  ),
});

/** Boutique : livraison terminée. */
export const deliveryCompleted = (d: DeliveryEmailData): EmailTemplate => ({
  subject: `Livrée : ${d.reference}`,
  text: lines(
    `Bonne nouvelle : le colis a été remis à ${d.recipientName} et le code de réception a été vérifié.`,
    [...deliveryRows(d), ['Livrée le', formatDateTime(d.deliveredAt)]],
  ),
  html: layout(
    `Livraison ${d.reference} terminée`,
    `Bonne nouvelle : le colis a été remis à ${d.recipientName} et le code de réception a été vérifié.`,
    infoTable([
      ...deliveryRows(d),
      ['Livrée le', formatDateTime(d.deliveredAt)],
    ]),
  ),
});

/** Admin : une proposition a expiré sans réponse, la livraison reste à attribuer. */
export const proposalExpired = (d: DeliveryEmailData): EmailTemplate => ({
  subject: `Proposition expirée : ${d.reference}`,
  text: lines(
    'La proposition de mission a expiré sans réponse. La livraison reste à attribuer.',
    deliveryRows(d),
    "Proposez la mission à un autre partenaire depuis l'interface admin.",
  ),
  html: layout(
    `Proposition expirée pour ${d.reference}`,
    'La proposition de mission a expiré sans réponse du partenaire. La livraison reste à attribuer.',
    infoTable(deliveryRows(d)) +
      '<p style="margin:0;font-size:13px;color:#495057;">Proposez la mission à un autre partenaire depuis l\'interface admin.</p>',
  ),
});

/** Admin : créneau économique dépassé et livraison non terminée. */
export const slotOverdue = (d: DeliveryEmailData): EmailTemplate => ({
  subject: `Créneau dépassé : ${d.reference}`,
  text: lines(
    "Le créneau prévu est dépassé et la livraison n'est toujours pas terminée.",
    deliveryRows(d),
    'Vérifiez la situation et relancez si nécessaire.',
  ),
  html: layout(
    `Créneau dépassé pour ${d.reference}`,
    "Le créneau prévu est dépassé et la livraison n'est toujours pas terminée.",
    infoTable(deliveryRows(d)) +
      '<p style="margin:0;font-size:13px;color:#495057;">Vérifiez la situation et relancez si nécessaire.</p>',
  ),
});

/** Livreur ou entreprise : proposition de tournée reçue (TTL 30 minutes). */
export const tourProposalReceived = (
  t: TourEmailData,
  expiresAt: Date,
): EmailTemplate => {
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Dakar',
  }).format(expiresAt);
  const stopsText = t.stops
    .map(
      (stop, index) => `${index + 1}. ${stop.recipientName} — ${stop.dropoffAddress}`,
    )
    .join('\n');
  return {
    subject: `Proposition de tournée ${t.reference} (${t.stops.length} arrêts) — réponse avant ${time}`,
    text: [
      `Une tournée de ${t.stops.length} livraisons vous est proposée, à collecter chez ${t.shopName}. Elle expire dans 30 minutes : répondez vite depuis votre application.`,
      '',
      `- Créneau : ${formatSlot(t.scheduledDate, t.slot)}`,
      `- Collecte : ${t.pickupAddress}`,
      `- Estimation : ${Math.round((t.distanceMeters ?? 0) / 100) / 10} km, ${t.durationMinutes ?? '—'} min`,
      '',
      'Arrêts dans l\'ordre du circuit :',
      stopsText,
    ].join('\n'),
    html: layout(
      'Proposition de tournée',
      `Une tournée de ${t.stops.length} livraisons vous est proposée. Elle expire dans 30 minutes : répondez vite depuis votre application.`,
      infoTable(tourRows(t)) + tourStopsTable(t),
    ),
  };
};

/** Livreur : tournée confirmée après acceptation, avec le circuit complet. */
export const tourAssigned = (t: TourEmailData): EmailTemplate => ({
  subject: `Tournée confirmée : ${t.reference} (${t.stops.length} arrêts)`,
  text: [
    `Votre proposition a été acceptée : la tournée ${t.reference} vous est attribuée. Bonne route !`,
    '',
    `- Créneau : ${formatSlot(t.scheduledDate, t.slot)}`,
    `- Collecte : ${t.pickupAddress} (${t.shopName})`,
    `- Estimation : ${Math.round((t.distanceMeters ?? 0) / 100) / 10} km, ${t.durationMinutes ?? '—'} min`,
    '',
    "Arrêts dans l'ordre du circuit :",
    t.stops
      .map(
        (stop, index) => `${index + 1}. ${stop.recipientName} — ${stop.dropoffAddress}`,
      )
      .join('\n'),
  ].join('\n'),
  html: layout(
    `Tournée ${t.reference} : c'est à vous`,
    'Votre proposition a été acceptée : la tournée vous est attribuée. Collectez tous les colis, puis suivez le circuit. Bonne route !',
    infoTable(tourRows(t)) + tourStopsTable(t),
  ),
});

/** Admin : une proposition de tournée a expiré sans réponse. */
export const tourProposalExpired = (t: TourEmailData): EmailTemplate => ({
  subject: `Proposition de tournée expirée : ${t.reference}`,
  text: lines(
    'La proposition de tournée a expiré sans réponse. La tournée reste en brouillon.',
    tourRows(t),
    "Proposez-la à un autre partenaire depuis l'interface admin.",
  ),
  html: layout(
    `Proposition expirée pour la tournée ${t.reference}`,
    'La proposition de tournée a expiré sans réponse du partenaire. La tournée reste en brouillon.',
    infoTable(tourRows(t)) +
      '<p style="margin:0;font-size:13px;color:#495057;">Proposez-la à un autre partenaire depuis l\'interface admin.</p>',
  ),
});