/**
 * E2E — Sécurité et cloisonnement des accès.
 * Isolation inter-boutiques, secret du code de réception, limitations par
 * rôle, jetons de suivi et verrouillage après trop d'essais de code.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import {
  approvePartner,
  bearer,
  createTestApp,
  makeAdmin,
  registerUser,
  resetDatabase,
  type TestUser,
} from './e2e-helpers.js';

const utcDate = (offsetDays: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

describe('Sécurité et isolation (e2e)', () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchantA: TestUser;
  let merchantB: TestUser;
  let client: TestUser;
  let courier: TestUser;
  let courierId: string;
  let shopAId: string;
  let shopBId: string;
  let zoneA: string;
  let zoneB: string;
  let pointAId: string;

  let deliveryAId: string; // livraison de la boutique A
  let deliveryBId: string; // livraison de la boutique B (code verrouillé)

  const api = () => request(app.getHttpServer());

  const deliveryPayload = () => ({
    pickupPointId: pointAId,
    destinationZoneId: zoneB,
    recipientName: 'Aminata Sow',
    recipientPhone: '+221772223344',
    dropoffAddress: 'Ouakam, Cité Avion',
    parcelDescription: 'Cartable scolaire',
    parcelSize: 'SMALL',
    mode: 'STANDARD',
  });

  /** Pousse une livraison jusqu'à IN_TRANSIT et renvoie son id. */
  const driveToTransit = async (shopId: string) => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchantA))
      .send(deliveryPayload());
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${id}/confirm`)
      .set(bearer(merchantA));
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
    await api()
      .post(`/api/v1/couriers/me/missions/${id}/status`)
      .set(bearer(courier))
      .send({ status: 'IN_TRANSIT' });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);

    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000201',
        email: 'admin-sec@laff.test',
      }),
    );
    merchantA = await registerUser(app, {
      phone: '+221770000202',
      email: 'boutique-a-sec@laff.test',
      role: 'MERCHANT',
    });
    merchantB = await registerUser(app, {
      phone: '+221770000203',
      email: 'boutique-b-sec@laff.test',
      role: 'MERCHANT',
    });
    client = await registerUser(app, {
      phone: '+221770000204',
      email: 'client-sec@laff.test',
      role: 'CLIENT',
    });
    courier = await registerUser(app, {
      phone: '+221770000205',
      email: 'livreur-sec@laff.test',
      role: 'COURIER',
    });

    // Zones + tarif.
    zoneA = (
      await api()
        .post('/api/v1/admin/zones')
        .set(bearer(admin))
        .send({ name: 'Sec Zone A' })
    ).body.data.id;
    zoneB = (
      await api()
        .post('/api/v1/admin/zones')
        .set(bearer(admin))
        .send({ name: 'Sec Zone B' })
    ).body.data.id;
    await api()
      .put('/api/v1/admin/tariffs')
      .set(bearer(admin))
      .send({
        fromZoneId: zoneA,
        toZoneId: zoneB,
        standardPrice: 1500,
        economyPrice: 1100,
      });

    // Boutique A avec point de collecte, boutique B.
    shopAId = (
      await api()
        .post('/api/v1/shops')
        .set(bearer(merchantA))
        .send({ name: 'Boutique A', phone: '+221778000002' })
    ).body.data.id;
    await approvePartner(app, 'shop', shopAId);

    shopBId = (
      await api()
        .post('/api/v1/shops')
        .set(bearer(merchantB))
        .send({ name: 'Boutique B', phone: '+221778000003' })
    ).body.data.id;
    await approvePartner(app, 'shop', shopBId);

    pointAId = (
      await api()
        .post(`/api/v1/shops/${shopAId}/pickup-points`)
        .set(bearer(merchantA))
        .send({
          label: 'Comptoir A',
          address: 'Grand Yoff, rue 10',
          latitude: 14.72,
          longitude: -17.46,
          zoneId: zoneA,
        })
    ).body.data.id;

    // Livreur opérationnel.
    courierId = (
      await api()
        .post('/api/v1/couriers/me')
        .set(bearer(courier))
        .send({ vehicleType: 'MOTORBIKE' })
    ).body.data.id;
    await approvePartner(app, 'courier', courierId);
    await api().patch('/api/v1/couriers/me').set(bearer(courier)).send({ isAvailable: true });
    await api().put('/api/v1/couriers/me/zones').set(bearer(courier)).send({ zoneIds: [zoneA] });

    // Deux livraisons poussées jusqu'à IN_TRANSIT.
    deliveryAId = await driveToTransit(shopAId);
    deliveryBId = await driveToTransit(shopAId);
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------------------------------------------------- */

  it('la boutique B ne voit ni la boutique A ni ses livraisons', async () => {
    const direct = await api()
      .get(`/api/v1/shops/${shopAId}/deliveries/${deliveryAId}`)
      .set(bearer(merchantB));
    expect(direct.status).toBe(404);
    expect(direct.body.error.message).toBe('Boutique introuvable');

    const listed = await api()
      .get(`/api/v1/shops/${shopAId}/deliveries`)
      .set(bearer(merchantB));
    expect(listed.status).toBe(404);

    const created = await api()
      .post(`/api/v1/shops/${shopAId}/deliveries`)
      .set(bearer(merchantB))
      .send(deliveryPayload());
    expect(created.status).toBe(404);
  });

  it('la boutique B ne peut pas lire le point de collecte de A', async () => {
    const res = await api()
      .get(`/api/v1/shops/${shopAId}/pickup-points`)
      .set(bearer(merchantB));
    expect(res.status).toBe(404);
  });

  it('un client n\'accède pas aux routes marchandes ni admin (403)', async () => {
    const shops = await api().get('/api/v1/shops').set(bearer(client));
    expect(shops.status).toBe(403);

    const deliveries = await api()
      .get('/api/v1/admin/deliveries')
      .set(bearer(client));
    expect(deliveries.status).toBe(403);

    const stats = await api().get('/api/v1/admin/stats').set(bearer(client));
    expect(stats.status).toBe(403);
  });

  it('un marchand n\'accède pas aux routes admin ni livreur (403)', async () => {
    const stats = await api().get('/api/v1/admin/stats').set(bearer(merchantA));
    expect(stats.status).toBe(403);

    const missions = await api()
      .get('/api/v1/couriers/me/missions')
      .set(bearer(merchantA));
    expect(missions.status).toBe(403);
  });

  it('le livreur ne voit jamais le code de réception, même imbriqué', async () => {
    const missions = await api()
      .get('/api/v1/couriers/me/missions')
      .set(bearer(courier));
    expect(missions.status).toBe(200);
    expect(JSON.stringify(missions.body)).not.toContain('deliveryCode');

    const history = await api()
      .get('/api/v1/couriers/me/history')
      .set(bearer(courier));
    // L'historique est public pour tout livreur authentifié ; s'il répond,
    // il ne doit pas fuir le code non plus.
    if (history.status === 200) {
      expect(JSON.stringify(history.body)).not.toContain('deliveryCode');
    }
  });

  it('rejette les champs inconnus du suivi destinataire (400)', async () => {
    const token = (
      await api()
        .get(`/api/v1/shops/${shopAId}/deliveries/${deliveryAId}`)
        .set(bearer(merchantA))
    ).body.data.trackingToken as string;

    const res = await api()
      .patch(`/api/v1/tracking/${token}`)
      .send({ scheduledDate: utcDate(1), slot: 'MORNING', admin: true });
    expect(res.status).toBe(400);
  });

  it('verrouille la remise après cinq codes erronés (403)', async () => {
    const token = (
      await api()
        .get(`/api/v1/shops/${shopAId}/deliveries/${deliveryBId}`)
        .set(bearer(merchantA))
    ).body.data.trackingToken as string;
    const goodCode = (await api().get(`/api/v1/tracking/${token}`)).body.data
      .deliveryCode as string;

    // Cinq essais erronés consommés un par un.
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await api()
        .post(`/api/v1/couriers/me/missions/${deliveryBId}/status`)
        .set(bearer(courier))
        .send({ status: 'DELIVERED', code: '9999', cashCollected: true });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('Code incorrect');
    }

    // Même le bon code est désormais refusé : signalement d'incident requis.
    const blocked = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryBId}/status`)
      .set(bearer(courier))
      .send({ status: 'DELIVERED', code: goodCode, cashCollected: true });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.message).toBe("Trop d'essais : signalez un incident");
  });
});