/**
 * E2E — Cycle de vie complet d'une livraison (parcours critique).
 *
 * Boutique (validée) crée une livraison → confirmation → proposition de
 * mission par l'admin → acceptation par le livreur → collecte → transport →
 * remise avec code → notification. Couvre aussi l'idempotence, le mode
 * économique, le suivi destinataire et les incidents.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import {
  approvePartner,
  bearer,
  createTestApp,
  mailsTo,
  makeAdmin,
  registerUser,
  resetDatabase,
  waitUntil,
  type TestUser,
} from './e2e-helpers.js';

/** Date UTC « AAAA-MM-JJ » à J+offsetDays. */
const utcDate = (offsetDays: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

describe("Cycle de vie d'une livraison (e2e)", () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchant: TestUser;
  let courier: TestUser;
  let shopId: string;
  let pickupPointId: string;
  let zoneA: string;
  let zoneB: string;
  let courierId: string;

  // État partagé au fil du parcours.
  let deliveryId: string;
  let reference: string;
  let trackingToken: string;
  let deliveryCode: string;
  let economyDeliveryId: string;
  let economyToken: string;

  const api = () => request(app.getHttpServer());
  const deliveryPayload = (extra: Record<string, unknown> = {}) => ({
    pickupPointId,
    destinationZoneId: zoneB,
    recipientName: 'Fatou Diop',
    recipientPhone: '+221771112233',
    dropoffAddress: 'Sacré-Cœur 3, villa 45, Dakar',
    parcelDescription: 'Colis de vêtements',
    parcelSize: 'SMALL',
    mode: 'STANDARD',
    ...extra,
  });

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);

    // --- Acteurs -----------------------------------------------------------
    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000101',
        email: 'admin-e2e@laff.test',
      }),
    );
    merchant = await registerUser(app, {
      phone: '+221770000102',
      email: 'boutique-e2e@laff.test',
      role: 'MERCHANT',
    });
    courier = await registerUser(app, {
      phone: '+221770000103',
      email: 'livreur-e2e@laff.test',
      role: 'COURIER',
    });

    // --- Zones et tarifs ---------------------------------------------------
    const zoneRes = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Quartier Med' });
    expect(zoneRes.status).toBe(201);
    zoneA = zoneRes.body.data.id;

    const zoneRes2 = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Sacré-Cœur' });
    expect(zoneRes2.status).toBe(201);
    zoneB = zoneRes2.body.data.id;

    const tariff = await api()
      .put('/api/v1/admin/tariffs')
      .set(bearer(admin))
      .send({
        fromZoneId: zoneA,
        toZoneId: zoneB,
        standardPrice: 1500,
        economyPrice: 1100,
      });
    expect(tariff.status).toBe(200);

    // --- Boutique et point de collecte --------------------------------------
    const shop = await api()
      .post('/api/v1/shops')
      .set(bearer(merchant))
      .send({ name: 'Boutique E2E', phone: '+221778000001' });
    expect(shop.status).toBe(201);
    shopId = shop.body.data.id;

    const point = await api()
      .post(`/api/v1/shops/${shopId}/pickup-points`)
      .set(bearer(merchant))
      .send({
        label: 'Comptoir principal',
        address: 'Marché HLM, allée 12',
        latitude: 14.7167,
        longitude: -17.4677,
        zoneId: zoneA,
      });
    expect(point.status).toBe(201);
    pickupPointId = point.body.data.id;

    // --- Livreur : profil, validation, disponibilité, zones -----------------
    const profile = await api()
      .post('/api/v1/couriers/me')
      .set(bearer(courier))
      .send({ vehicleType: 'MOTORBIKE' });
    expect(profile.status).toBe(201);
    courierId = profile.body.data.id;
    await approvePartner(app, 'courier', courierId);

    const available = await api()
      .patch('/api/v1/couriers/me')
      .set(bearer(courier))
      .send({ isAvailable: true });
    expect(available.status).toBe(200);
    expect(available.body.data.isAvailable).toBe(true);

    const zones = await api()
      .put('/api/v1/couriers/me/zones')
      .set(bearer(courier))
      .send({ zoneIds: [zoneA] });
    expect(zones.status).toBe(204);
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------------------------------------------------- */

  it('donne le tarif du trajet aux utilisateurs connectés', async () => {
    const res = await api()
      .get(`/api/v1/pricing/quote?fromZoneId=${zoneA}&toZoneId=${zoneB}`)
      .set(bearer(merchant));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      standard: 1500,
      economy: 1100,
      currency: 'XOF',
    });
  });

  it('refuse la création depuis une boutique non validée (403)', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload());
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Boutique non validée');
  });

  it('crée une livraison classique avec tarification serveur', async () => {
    await approvePartner(app, 'shop', shopId);

    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .set('Idempotency-Key', 'e2e-key-cycle-1')
      .send(deliveryPayload());
    expect(res.status).toBe(201);

    const data = res.body.data;
    expect(data.reference).toMatch(/^LAF-[0-9A-F]{8}$/);
    expect(data.status).toBe('NEW');
    expect(data.price).toBe(1500);
    expect(data.trackingToken).toMatch(/^[0-9a-f]{32}$/);
    expect(data.deliveryCode).toBeUndefined(); // jamais dans une réponse générique

    deliveryId = data.id;
    reference = data.reference;
    trackingToken = data.trackingToken;
  });

  it("renvoie la même livraison lors d'un retry idempotent", async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .set('Idempotency-Key', 'e2e-key-cycle-1')
      .send(deliveryPayload());
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(deliveryId);
    expect(res.body.data.reference).toBe(reference);
  });

  it('exige créneau et date pour le mode économique (400)', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload({ mode: 'ECONOMY' }));
    expect(res.status).toBe(400);
  });

  it('refuse un créneau économique déjà passé (400)', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(
        deliveryPayload({
          mode: 'ECONOMY',
          scheduledDate: utcDate(-1),
          slot: 'MORNING',
        }),
      );
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Ce créneau est déjà passé');
  });

  it('crée une livraison économique au tarif réduit', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(
        deliveryPayload({
          mode: 'ECONOMY',
          scheduledDate: utcDate(1),
          slot: 'MORNING',
        }),
      );
    expect(res.status).toBe(201);
    expect(res.body.data.price).toBe(1100);
    expect(res.body.data.status).toBe('NEW');
    economyDeliveryId = res.body.data.id;
    economyToken = res.body.data.trackingToken;
  });

  it('confirme la livraison et alerte les administrateurs par e-mail', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${deliveryId}/confirm`)
      .set(bearer(merchant));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('CONFIRMED');

    expect(
      await waitUntil(() =>
        mailsTo(admin.email).some((mail) =>
          mail.subject.includes(`À attribuer : livraison ${reference}`),
        ),
      ),
    ).toBe(true);
  });

  it('liste le livreur éligible parmi les candidats', async () => {
    const res = await api()
      .get(`/api/v1/admin/assignments/candidates/${deliveryId}`)
      .set(bearer(admin));
    expect(res.status).toBe(200);
    expect(
      (res.body.data.couriers as Array<{ id: string }>).some(
        (c) => c.id === courierId,
      ),
    ).toBe(true);
  });

  it('propose la mission au livreur et le notifie', async () => {
    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId, courierId });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.expiresAt).toBeTruthy();

    expect(
      await waitUntil(() =>
        mailsTo(courier.email).some((mail) =>
          mail.subject.startsWith(`Proposition de mission ${reference}`),
        ),
      ),
    ).toBe(true);
  });

  it('refuse une seconde proposition en attente (409)', async () => {
    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId, courierId });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Une proposition est déjà en attente');
  });

  it("le livreur voit sa proposition puis l'accepte", async () => {
    const list = await api()
      .get('/api/v1/couriers/me/proposals')
      .set(bearer(courier));
    expect(list.status).toBe(200);
    const proposal = (
      list.body.data as Array<{ id: string; delivery: { reference: string } }>
    ).find((p) => p.delivery?.reference === reference);
    expect(proposal).toBeTruthy();

    const accept = await api()
      .post(`/api/v1/couriers/me/proposals/${proposal!.id}/accept`)
      .set(bearer(courier));
    expect(accept.status).toBe(204);

    expect(
      await waitUntil(() =>
        mailsTo(courier.email).some(
          (mail) => mail.subject === `Nouvelle mission : ${reference}`,
        ),
      ),
    ).toBe(true);
  });

  it('la mission du livreur ne contient jamais le code de réception', async () => {
    const res = await api()
      .get('/api/v1/couriers/me/missions')
      .set(bearer(courier));
    expect(res.status).toBe(200);

    const missions = res.body.data as Array<Record<string, unknown>>;
    expect(missions.some((m) => m.id === deliveryId)).toBe(true);
    const mission = missions.find((m) => m.id === deliveryId)!;
    expect(mission.status).toBe('ASSIGNED');
    expect(mission.dropoffAddress).toBe('Sacré-Cœur 3, villa 45, Dakar');
    expect(mission.pickupLatitude).toBe(14.7167); // le GPS du point de collecte suit la mission
    expect(JSON.stringify(missions)).not.toContain('deliveryCode');
  });

  it('le destinataire suit sa livraison par lien public et voit son code', async () => {
    const res = await api().get(`/api/v1/tracking/${trackingToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.reference).toBe(reference);
    expect(res.body.data.status).toBe('ASSIGNED');
    // Le code est destiné au destinataire : il le donne au livreur à la remise.
    expect(res.body.data.deliveryCode).toMatch(/^\d{4}$/);
    deliveryCode = res.body.data.deliveryCode;
  });

  it("le destinataire ne peut pas changer le créneau d'une livraison classique (400)", async () => {
    const res = await api()
      .patch(`/api/v1/tracking/${trackingToken}`)
      .send({ scheduledDate: utcDate(2), slot: 'AFTERNOON' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('économique');
  });

  it('le destinataire peut replanifier son créneau économique avant attribution', async () => {
    const res = await api()
      .patch(`/api/v1/tracking/${economyToken}`)
      .send({ scheduledDate: utcDate(2), slot: 'AFTERNOON' });
    expect(res.status).toBe(200);
    expect(res.body.data.slot).toBe('AFTERNOON');
    expect(res.body.data.scheduledDate).toContain(utcDate(2));
  });

  it('refuse un jeton de suivi inconnu (404)', async () => {
    const res = await api().get('/api/v1/tracking/jeton-inconnu-xyz');
    expect(res.status).toBe(404);
  });

  it("reporte l'attribution d'une livraison économique au jour J (400)", async () => {
    // Confirmer d'abord la livraison économique (demain).
    const confirm = await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${economyDeliveryId}/confirm`)
      .set(bearer(merchant));
    expect(confirm.status).toBe(200);

    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId: economyDeliveryId, courierId });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('attendez le jour J');
  });

  it('suit la progression : collecte puis transport', async () => {
    const pickup = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'PICKED_UP' });
    expect(pickup.status).toBe(200);
    expect(pickup.body.data.status).toBe('PICKED_UP');

    const transit = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'IN_TRANSIT' });
    expect(transit.status).toBe(200);
    expect(transit.body.data.status).toBe('IN_TRANSIT');
  });

  it('refuse la remise avec un code erroné (400)', async () => {
    const res = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'DELIVERED', code: '0000', cashCollected: true });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Code incorrect');
  });

  it('termine la livraison avec le bon code, encaisse et rémunère le livreur', async () => {
    const res = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'DELIVERED', code: deliveryCode, cashCollected: true });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('DELIVERED');
    // Commission 20 % : 1500 × 80 % = 1200 FCFA pour le livreur.
    expect(res.body.data.courierEarning).toBe(1200);
    expect(res.body.data.deliveredAt).toBeTruthy();

    expect(
      await waitUntil(() =>
        mailsTo(merchant.email).some(
          (mail) => mail.subject === `Livrée : ${reference}`,
        ),
      ),
    ).toBe(true);
  });

  it('refuse toute transition après remise (409)', async () => {
    const res = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'IN_TRANSIT' });
    expect(res.status).toBe(409);
  });

  it('un livreur ne manipule que ses propres missions (404, pas 403)', async () => {
    const other = await registerUser(app, {
      phone: '+221770000104',
      email: 'livreur2-e2e@laff.test',
      role: 'COURIER',
    });
    await api()
      .post('/api/v1/couriers/me')
      .set(bearer(other))
      .send({ vehicleType: 'BICYCLE' });

    const res = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(other))
      .send({ status: 'PICKED_UP' });
    expect(res.status).toBe(404); // invisible, pas de fuite d'existence
  });

  it("conserve l'historique complet des statuts", async () => {
    const res = await api()
      .get(`/api/v1/admin/deliveries/${deliveryId}`)
      .set(bearer(admin));
    expect(res.status).toBe(200);
    const statuses = (res.body.data.history as Array<{ status: string }>).map(
      (h) => h.status,
    );
    expect(statuses).toEqual([
      'NEW',
      'CONFIRMED',
      'ASSIGNED',
      'PICKED_UP',
      'IN_TRANSIT',
      'DELIVERED',
    ]);
  });

  it('annule une livraison avec motif', async () => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload({ recipientName: 'Annulation Test' }));
    expect(created.status).toBe(201);

    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${created.body.data.id}/cancel`)
      .set(bearer(merchant))
      .send({ reason: 'Client injoignable' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('CANCELLED');
  });

  it("gère un incident : signalement livreur puis reprise par l'admin", async () => {
    // Nouvelle livraison jusqu'à l'attribution.
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload({ recipientName: 'Incident Test' }));
    const id = created.body.data.id;
    const ref = created.body.data.reference;

    await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${id}/confirm`)
      .set(bearer(merchant));
    const proposal = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId: id, courierId });
    expect(proposal.status).toBe(201);
    await api()
      .post(`/api/v1/couriers/me/proposals/${proposal.body.data.id}/accept`)
      .set(bearer(courier));
    await api()
      .post(`/api/v1/couriers/me/missions/${id}/status`)
      .set(bearer(courier))
      .send({ status: 'PICKED_UP' });

    // Incident signalé par le livreur.
    const incident = await api()
      .post(`/api/v1/couriers/me/missions/${id}/incident`)
      .set(bearer(courier))
      .send({ note: 'Pneu crevé à Keur Massar' });
    expect(incident.status).toBe(200);
    expect(incident.body.data.status).toBe('INCIDENT');

    // Boutique et administrateurs sont prévenus.
    expect(
      await waitUntil(() =>
        mailsTo(merchant.email).some(
          (m) => m.subject === `Incident sur la livraison ${ref}`,
        ),
      ),
    ).toBe(true);
    expect(
      await waitUntil(() =>
        mailsTo(admin.email).some(
          (m) => m.subject === `Incident sur la livraison ${ref}`,
        ),
      ),
    ).toBe(true);

    // Reprise du transport par l'administrateur.
    const resume = await api()
      .patch(`/api/v1/admin/deliveries/${id}/status`)
      .set(bearer(admin))
      .send({
        status: 'IN_TRANSIT',
        note: 'Colis transféré sur un autre deux-roues',
      });
    expect(resume.status).toBe(200);
    expect(resume.body.data.status).toBe('IN_TRANSIT');
  });
});
