/**
 * E2E — Cycle de vie d'une tournée (phase 2, étapes 2 et 3).
 *
 * Création depuis des livraisons économiques confirmées → réordonnancement
 * → retrait d'arrêt → proposition à un livreur → acceptation (toutes les
 * livraisons deviennent ASSIGNED, la tournée PLANNED) → notifications.
 * Couvre aussi les gardes : livraison déjà groupée, capacité du livreur,
 * annulation d'une tournée brouillon (livraisons libérées).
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
  waitUntil,
  mailsTo,
  type TestUser,
} from './e2e-helpers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Date UTC « AAAA-MM-JJ » à J+offsetDays. */
const utcDate = (offsetDays: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

const PICKUP_LAT = 14.7167;
const PICKUP_LON = -17.4677;

describe("Cycle de vie d'une tournée (e2e)", () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchant: TestUser;
  let courierA: TestUser;
  let courierB: TestUser;
  let shopId: string;
  let pickupPointId: string;
  let zoneA: string;
  let zoneB: string;
  let courierAId: string;
  let courierBId: string;

  // Livraisons économiques proches : d1-d3 (tournée 1), d4-d6 (tournée 2).
  const ids: Record<string, string> = {};
  let tour1Id: string;
  let tour1Reference: string;
  let tour2Id: string;

  const api = () => request(app.getHttpServer());
  const prisma = () => app.get(PrismaService);

  const economyPayload = (extra: Record<string, unknown> = {}) => ({
    pickupPointId,
    destinationZoneId: zoneB,
    recipientName: 'Fatou Diop',
    recipientPhone: '+221771112233',
    dropoffAddress: 'Sacré-Cœur 3, villa 45, Dakar',
    parcelDescription: 'Colis de vêtements',
    parcelSize: 'SMALL',
    mode: 'ECONOMY',
    scheduledDate: utcDate(1),
    slot: 'MORNING',
    ...extra,
  });

  /** Crée puis confirme une livraison économique. */
  const createEconomy = async (extra: Record<string, unknown> = {}) => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(economyPayload(extra));
    expect(created.status).toBe(201);
    await api()
      .post(
        `/api/v1/shops/${shopId}/deliveries/${created.body.data.id}/confirm`,
      )
      .set(bearer(merchant));
    return created.body.data.id as string;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);

    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000401',
        email: 'admin-cycle-tours-e2e@laff.test',
      }),
    );
    merchant = await registerUser(app, {
      phone: '+221770000402',
      email: 'boutique-cycle-tours-e2e@laff.test',
      role: 'MERCHANT',
    });
    courierA = await registerUser(app, {
      phone: '+221770000403',
      email: 'livreura-cycle-tours-e2e@laff.test',
      role: 'COURIER',
    });
    courierB = await registerUser(app, {
      phone: '+221770000404',
      email: 'livreurb-cycle-tours-e2e@laff.test',
      role: 'COURIER',
    });

    const zoneRes = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Cycle Tours Med' });
    zoneA = zoneRes.body.data.id;
    const zoneRes2 = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Cycle Tours Sacré-Cœur' });
    zoneB = zoneRes2.body.data.id;
    await api().put('/api/v1/admin/tariffs').set(bearer(admin)).send({
      fromZoneId: zoneA,
      toZoneId: zoneB,
      standardPrice: 1500,
      economyPrice: 1100,
    });

    const shop = await api()
      .post('/api/v1/shops')
      .set(bearer(merchant))
      .send({ name: 'Boutique E2E Cycle Tours', phone: '+221778000004' });
    shopId = shop.body.data.id;
    await approvePartner(app, 'shop', shopId);

    const point = await api()
      .post(`/api/v1/shops/${shopId}/pickup-points`)
      .set(bearer(merchant))
      .send({
        label: 'Comptoir principal',
        address: 'Marché HLM, allée 12',
        latitude: PICKUP_LAT,
        longitude: PICKUP_LON,
        zoneId: zoneA,
      });
    pickupPointId = point.body.data.id;

    // Deux livreurs à moto, validés, disponibles, sur la zone de collecte.
    for (const courier of [courierA, courierB]) {
      const profile = await api()
        .post('/api/v1/couriers/me')
        .set(bearer(courier))
        .send({ vehicleType: 'MOTORBIKE' });
      await approvePartner(app, 'courier', profile.body.data.id);
      await api()
        .patch('/api/v1/couriers/me')
        .set(bearer(courier))
        .send({ isAvailable: true });
      await api()
        .put('/api/v1/couriers/me/zones')
        .set(bearer(courier))
        .send({ zoneIds: [zoneA] });
    }
    courierAId = (await prisma().courier.findUnique({
      where: { userId: courierA.id },
    }))!.id;
    courierBId = (await prisma().courier.findUnique({
      where: { userId: courierB.id },
    }))!.id;

    // Six livraisons économiques confirmées, proches les unes des autres.
    for (const [name, offset] of Object.entries({
      d1: 0.01,
      d2: 0.012,
      d3: 0.014,
      d4: 0.016,
      d5: 0.018,
      d6: 0.02,
    })) {
      ids[name] = await createEconomy({
        latitude: PICKUP_LAT + offset,
        longitude: PICKUP_LON,
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------------------------------------------------- */
  /* Création et consultation                                          */
  /* ---------------------------------------------------------------- */

  it('crée une tournée brouillon avec les arrêts dans l’ordre choisi', async () => {
    const res = await api()
      .post('/api/v1/admin/tours')
      .set(bearer(admin))
      .send({
        pickupPointId,
        date: utcDate(1),
        slot: 'MORNING',
        deliveryIds: [ids.d1!, ids.d2!, ids.d3!],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.reference).toMatch(/^TOUR-[0-9A-F]{8}$/);
    expect(res.body.data.status).toBe('DRAFT');
    expect(res.body.data.distanceMeters).toBeGreaterThan(0);
    expect(res.body.data.durationMinutes).toBeGreaterThan(0);
    tour1Id = res.body.data.id;
    tour1Reference = res.body.data.reference;

    const detail = await api()
      .get(`/api/v1/admin/tours/${tour1Id}`)
      .set(bearer(admin));
    expect(detail.status).toBe(200);
    expect(
      detail.body.data.deliveries.map((d: { id: string }) => d.id),
    ).toEqual([ids.d1, ids.d2, ids.d3]);
    expect(detail.body.data.pickupPoint.shop.name).toBe(
      'Boutique E2E Cycle Tours',
    );
  });

  it('la tournée apparaît dans la liste administrateur', async () => {
    const res = await api().get('/api/v1/admin/tours').set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0].reference).toBe(tour1Reference);
    expect(res.body.data[0]._count.deliveries).toBe(3);
  });

  it('refuse une création avec livraison en double (400)', async () => {
    const res = await api()
      .post('/api/v1/admin/tours')
      .set(bearer(admin))
      .send({
        pickupPointId,
        date: utcDate(1),
        slot: 'MORNING',
        deliveryIds: [ids.d4!, ids.d4!],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('double');
  });

  it('refuse une livraison d’un autre créneau (400)', async () => {
    const res = await api()
      .post('/api/v1/admin/tours')
      .set(bearer(admin))
      .send({
        pickupPointId,
        date: utcDate(1),
        slot: 'AFTERNOON', // les livraisons sont sur le créneau matin
        deliveryIds: [ids.d4!, ids.d5!],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('créneau');
  });

  it('refuse une livraison déjà groupée (409)', async () => {
    const res = await api()
      .post('/api/v1/admin/tours')
      .set(bearer(admin))
      .send({
        pickupPointId,
        date: utcDate(1),
        slot: 'MORNING',
        deliveryIds: [ids.d1!, ids.d4!],
      });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('fait déjà partie');
  });

  it('une livraison groupée n’est plus proposable individuellement (409)', async () => {
    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId: ids.d1, courierId: courierAId });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('tournée');
  });

  /* ---------------------------------------------------------------- */
  /* Ajustements du brouillon                                          */
  /* ---------------------------------------------------------------- */

  it('réordonne les arrêts et recalcule les estimations', async () => {
    const res = await api()
      .patch(`/api/v1/admin/tours/${tour1Id}/stops`)
      .set(bearer(admin))
      .send({ deliveryIds: [ids.d3!, ids.d1!, ids.d2!] });
    expect(res.status).toBe(200);
    expect(res.body.data.deliveries.map((d: { id: string }) => d.id)).toEqual([
      ids.d3,
      ids.d1,
      ids.d2,
    ]);
    expect(res.body.data.durationMinutes).toBeGreaterThan(0);
  });

  it('retire un arrêt : la livraison retrouve le flux individuel', async () => {
    const res = await api()
      .delete(`/api/v1/admin/tours/${tour1Id}/stops/${ids.d2}`)
      .set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.body.data.deliveries).toHaveLength(2);
    expect(res.body.data.deliveries.map((d: { id: string }) => d.id)).toEqual([
      ids.d3,
      ids.d1,
    ]);

    // d2 est libre : le bassin du moteur la voit de nouveau.
    const suggestions = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(admin));
    const poolIds = suggestions.body.data.leftovers
      .map((l: { delivery: { id: string } }) => l.delivery.id)
      .concat(
        suggestions.body.data.tours.flatMap((t: { stops: { id: string }[] }) =>
          t.stops.map((s) => s.id),
        ),
      );
    expect(poolIds).toContain(ids.d2);
  });

  it('refuse de descendre sous deux arrêts (400)', async () => {
    const res = await api()
      .delete(`/api/v1/admin/tours/${tour1Id}/stops/${ids.d1}`)
      .set(bearer(admin));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('au moins deux arrêts');
  });

  /* ---------------------------------------------------------------- */
  /* Proposition et acceptation                                        */
  /* ---------------------------------------------------------------- */

  it('refuse de proposer une tournée avant son jour J (400)', async () => {
    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour1Id, courierId: courierAId });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('attendez le jour J');
  });

  it('un partenaire hors zone n’est pas candidat', async () => {
    // Jour J : la tournée et ses livraisons passent à aujourd'hui
    // (la garde de date est testée juste avant).
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    await prisma().tour.update({
      where: { id: tour1Id },
      data: { scheduledDate: todayUtc },
    });
    await prisma().delivery.updateMany({
      where: { tourId: tour1Id },
      data: { scheduledDate: todayUtc },
    });

    // Livreur C approuvé mais sans la zone de collecte.
    const outsider = await registerUser(app, {
      phone: '+221770000405',
      email: 'livreurC-cycle-tours-e2e@laff.test',
      role: 'COURIER',
    });
    const profile = await api()
      .post('/api/v1/couriers/me')
      .set(bearer(outsider))
      .send({ vehicleType: 'MOTORBIKE' });
    await approvePartner(app, 'courier', profile.body.data.id);
    await api()
      .patch('/api/v1/couriers/me')
      .set(bearer(outsider))
      .send({ isAvailable: true });
    const zoneRes = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Cycle Tours Rufisque' });
    await api()
      .put('/api/v1/couriers/me/zones')
      .set(bearer(outsider))
      .send({ zoneIds: [zoneRes.body.data.id] });

    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour1Id, courierId: profile.body.data.id });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('zone de collecte');
  });

  it('propose la tournée au livreur, puis la voit dans ses propositions', async () => {
    const candidates = await api()
      .get(`/api/v1/admin/assignments/tour-candidates/${tour1Id}`)
      .set(bearer(admin));
    expect(candidates.status).toBe(200);
    expect(candidates.body.data.tour).toEqual({
      id: tour1Id,
      stops: 2,
      volumeUnits: 2,
    });
    expect(
      candidates.body.data.couriers.some(
        (c: { id: string }) => c.id === courierAId,
      ),
    ).toBe(true);

    const res = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour1Id, courierId: courierAId });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.expiresAt).toBeTruthy();

    expect(
      await waitUntil(() =>
        mailsTo(courierA.email).some((mail) =>
          mail.subject.startsWith(
            `Proposition de tournée ${tour1Reference} (2 arrêts)`,
          ),
        ),
      ),
    ).toBe(true);

    // Une seule proposition en attente à la fois.
    const again = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour1Id, courierId: courierAId });
    expect(again.status).toBe(409);

    // Toute édition est bloquée pendant l'attente.
    const reorder = await api()
      .patch(`/api/v1/admin/tours/${tour1Id}/stops`)
      .set(bearer(admin))
      .send({ deliveryIds: [ids.d1!, ids.d3!] });
    expect(reorder.status).toBe(409);

    const proposals = await api()
      .get('/api/v1/couriers/me/proposals')
      .set(bearer(courierA));
    expect(proposals.status).toBe(200);
    const tourProposal = proposals.body.data.find(
      (p: { tour: { reference: string } | null }) =>
        p.tour?.reference === tour1Reference,
    );
    expect(tourProposal).toBeTruthy();
    expect(tourProposal.tour.deliveries).toHaveLength(2);
    expect(tourProposal.delivery).toBeNull();
  });

  it('le livreur accepte : tournée PLANNED et arrêts ASSIGNED', async () => {
    const proposals = await api()
      .get('/api/v1/couriers/me/proposals')
      .set(bearer(courierA));
    const proposal = proposals.body.data.find(
      (p: { tour: { reference: string } | null }) =>
        p.tour?.reference === tour1Reference,
    );

    const res = await api()
      .post(`/api/v1/couriers/me/proposals/${proposal.id}/accept`)
      .set(bearer(courierA));
    expect(res.status).toBe(204);

    // La tournée est planifiée avec son livreur.
    const detail = await api()
      .get(`/api/v1/admin/tours/${tour1Id}`)
      .set(bearer(admin));
    expect(detail.body.data.status).toBe('PLANNED');
    expect(detail.body.data.courier.user.firstName).toBe('Test');
    expect(
      detail.body.data.deliveries.every(
        (d: { status: string }) => d.status === 'ASSIGNED',
      ),
    ).toBe(true);

    // Les arrêts apparaissent comme missions du livreur, dans l'ordre.
    const missions = await api()
      .get('/api/v1/couriers/me/missions')
      .set(bearer(courierA));
    const missionIds = missions.body.data.map((m: { id: string }) => m.id);
    expect(missionIds).toContain(ids.d3);
    expect(missionIds).toContain(ids.d1);

    expect(
      await waitUntil(() =>
        mailsTo(courierA.email).some(
          (mail) =>
            mail.subject === `Tournée confirmée : ${tour1Reference} (2 arrêts)`,
        ),
      ),
    ).toBe(true);
  });

  it('la tournée planifiée n’est plus modifiable ni proposable', async () => {
    const reorder = await api()
      .patch(`/api/v1/admin/tours/${tour1Id}/stops`)
      .set(bearer(admin))
      .send({ deliveryIds: [ids.d1!, ids.d3!] });
    expect(reorder.status).toBe(409);

    const propose = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour1Id, courierId: courierBId });
    expect(propose.status).toBe(409);

    const cancel = await api()
      .post(`/api/v1/admin/tours/${tour1Id}/cancel`)
      .set(bearer(admin));
    expect(cancel.status).toBe(409);
  });

  /* ---------------------------------------------------------------- */
  /* Capacité et annulation                                            */
  /* ---------------------------------------------------------------- */

  it('refuse l’acceptation quand la tournée dépasserait le plafond de missions (409)', async () => {
    // Tournée 2 avec les trois livraisons restantes.
    const created = await api()
      .post('/api/v1/admin/tours')
      .set(bearer(admin))
      .send({
        pickupPointId,
        date: utcDate(1),
        slot: 'MORNING',
        deliveryIds: [ids.d4!, ids.d5!, ids.d6!],
      });
    expect(created.status).toBe(201);
    tour2Id = created.body.data.id;

    // Le livreur B a déjà trois missions actives : 3 + 3 arrêts > 5.
    const busy = [ids.d2!];
    for (let i = 0; i < 2; i += 1) {
      const standard = await api()
        .post(`/api/v1/shops/${shopId}/deliveries`)
        .set(bearer(merchant))
        .send({
          pickupPointId,
          destinationZoneId: zoneB,
          recipientName: 'Client Occupé',
          recipientPhone: '+221779990001',
          dropoffAddress: 'Sacré-Cœur 3, Dakar',
          parcelDescription: 'Colis',
          parcelSize: 'SMALL',
          mode: 'STANDARD',
        });
      busy.push(standard.body.data.id);
    }
    await prisma().delivery.updateMany({
      where: { id: { in: busy } },
      data: { status: 'ASSIGNED', courierId: courierBId },
    });

    // Jour J pour la tournée 2, puis proposition au livreur B.
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    await prisma().tour.update({
      where: { id: tour2Id },
      data: { scheduledDate: todayUtc },
    });
    await prisma().delivery.updateMany({
      where: { tourId: tour2Id },
      data: { scheduledDate: todayUtc },
    });

    const propose = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ tourId: tour2Id, courierId: courierBId });
    expect(propose.status).toBe(201);

    const proposals = await api()
      .get('/api/v1/couriers/me/proposals')
      .set(bearer(courierB));
    const proposal = proposals.body.data.find(
      (p: { tour: { reference: string } | null }) => p.tour !== null,
    );
    const accept = await api()
      .post(`/api/v1/couriers/me/proposals/${proposal.id}/accept`)
      .set(bearer(courierB));
    expect(accept.status).toBe(409);
    expect(accept.body.error.message).toContain('maximal');

    // Le livreur refuse : la proposition se referme, la tournée redevient
    // libre pour une autre proposition ou une annulation.
    const reject = await api()
      .post(`/api/v1/couriers/me/proposals/${proposal.id}/reject`)
      .set(bearer(courierB));
    expect(reject.status).toBe(204);
  });

  it('annule une tournée brouillon et libère ses livraisons', async () => {
    const res = await api()
      .post(`/api/v1/admin/tours/${tour2Id}/cancel`)
      .set(bearer(admin));
    expect(res.status).toBe(200);

    const detail = await api()
      .get(`/api/v1/admin/tours/${tour2Id}`)
      .set(bearer(admin));
    expect(detail.body.data.status).toBe('CANCELLED');
    expect(detail.body.data.deliveries).toHaveLength(0);

    // Les livraisons sont de nouveau dans le bassin du moteur. Elles ont
    // été repassées à aujourd'hui par le test de capacité : le bassin se
    // consulte au jour J.
    const suggestions = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(0), slot: 'MORNING' })
      .set(bearer(admin));
    const poolIds = suggestions.body.data.leftovers
      .map((l: { delivery: { id: string } }) => l.delivery.id)
      .concat(
        suggestions.body.data.tours.flatMap((t: { stops: { id: string }[] }) =>
          t.stops.map((s) => s.id),
        ),
      );
    expect(poolIds).toContain(ids.d4);
    expect(poolIds).toContain(ids.d5);
    expect(poolIds).toContain(ids.d6);
  });

  it('refuse l’accès aux non-administrateurs (403) et aux inconnus (404)', async () => {
    const forbidden = await api()
      .get('/api/v1/admin/tours')
      .set(bearer(courierA));
    expect(forbidden.status).toBe(403);

    const missing = await api()
      .get('/api/v1/admin/tours/b6f2c4ae-1234-4c5d-9e8f-a1b2c3d4e5f6')
      .set(bearer(admin));
    expect(missing.status).toBe(404);
  });
});
