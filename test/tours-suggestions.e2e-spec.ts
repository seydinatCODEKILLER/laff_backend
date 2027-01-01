/**
 * E2E — Suggestions de tournées (phase 2, étape 1).
 *
 * Le moteur de regroupement exposé à l'administrateur : pour un jour, un
 * créneau et un point de collecte, il propose des tournées réalisables à
 * partir des livraisons économiques confirmées et géolocalisées. Les
 * livraisons trop isolées restent dans le flux individuel, avec motif.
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
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Date UTC « AAAA-MM-JJ » à J+offsetDays. */
const utcDate = (offsetDays: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

/** Point de collecte de référence (Marché HLM). */
const PICKUP_LAT = 14.7167;
const PICKUP_LON = -17.4677;

describe('Suggestions de tournées (e2e)', () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchant: TestUser;
  let courier: TestUser;
  let shopId: string;
  let pickupPointId: string;
  let zoneA: string;
  let zoneB: string;

  const api = () => request(app.getHttpServer());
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

  /** Crée puis confirme une livraison économique ; renvoie son id. */
  const createEconomy = async (extra: Record<string, unknown> = {}) => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(economyPayload(extra));
    expect(created.status).toBe(201);
    const confirmed = await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${created.body.data.id}/confirm`)
      .set(bearer(merchant));
    expect(confirmed.status).toBe(200);
    return created.body.data.id as string;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);

    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000301',
        email: 'admin-tours-e2e@laff.test',
      }),
    );
    merchant = await registerUser(app, {
      phone: '+221770000302',
      email: 'boutique-tours-e2e@laff.test',
      role: 'MERCHANT',
    });
    courier = await registerUser(app, {
      phone: '+221770000303',
      email: 'livreur-tours-e2e@laff.test',
      role: 'COURIER',
    });

    const zoneRes = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Tours Med' });
    zoneA = zoneRes.body.data.id;
    const zoneRes2 = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Tours Sacré-Cœur' });
    zoneB = zoneRes2.body.data.id;
    await api()
      .put('/api/v1/admin/tariffs')
      .set(bearer(admin))
      .send({
        fromZoneId: zoneA,
        toZoneId: zoneB,
        standardPrice: 1500,
        economyPrice: 1100,
      });

    const shop = await api()
      .post('/api/v1/shops')
      .set(bearer(merchant))
      .send({ name: 'Boutique E2E Tours', phone: '+221778000003' });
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

    // Livreur (pour le contrôle d'accès 403 uniquement).
    await api()
      .post('/api/v1/couriers/me')
      .set(bearer(courier))
      .send({ vehicleType: 'MOTORBIKE' });
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------------------------------------------------- */

  it('regroupe les livraisons proches et isole la livraison trop loin', async () => {
    // Trois dépôts rapprochés (~200-400 m entre eux)…
    await createEconomy({ latitude: PICKUP_LAT + 0.01, longitude: PICKUP_LON });
    await createEconomy({
      latitude: PICKUP_LAT + 0.012,
      longitude: PICKUP_LON + 0.001,
    });
    await createEconomy({ latitude: PICKUP_LAT + 0.014, longitude: PICKUP_LON });
    // …et un dépôt isolé à ~44 km : réalisable seul, impossible à grouper
    // dans les 4 h du créneau matin.
    await createEconomy({ latitude: PICKUP_LAT + 0.4, longitude: PICKUP_LON });

    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(admin));
    expect(res.status).toBe(200);

    const data = res.body.data;
    expect(data.poolSize).toBe(4);
    expect(data.slotWindowMinutes).toBe(240);
    expect(data.vehicle).toBe('MOTORBIKE');
    expect(data.pickupPoint.shop.name).toBe('Boutique E2E Tours');

    // Une seule tournée proposée : les trois dépôts rapprochés.
    expect(data.tours).toHaveLength(1);
    const [tour] = data.tours;
    expect(tour.stops).toHaveLength(3);
    expect(tour.stops.map((s: { position: number }) => s.position)).toEqual([
      1, 2, 3,
    ]);
    expect(tour.volumeUnits).toBe(3);
    expect(tour.durationMinutes).toBeLessThanOrEqual(240);
    expect(tour.distanceMeters).toBeGreaterThan(0);
    expect(tour.minVehicle).toBe('BICYCLE');

    // La livraison isolée reste individuelle, avec son motif.
    expect(data.leftovers).toHaveLength(1);
    expect(data.leftovers[0].reason).toBe('DURATION');
  });

  it('ignore les livraisons classiques et non confirmées', async () => {
    // Classique : hors du périmètre du regroupement.
    const standard = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send({
        ...economyPayload({ mode: 'STANDARD' }),
        destinationZoneId: zoneB,
      });
    expect(standard.status).toBe(201);

    // Économique mais non confirmée par la boutique.
    const unconfirmed = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(
        economyPayload({ latitude: PICKUP_LAT + 0.011, longitude: PICKUP_LON }),
      );
    expect(unconfirmed.status).toBe(201);

    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(admin));
    expect(res.status).toBe(200);

    const ids = [
      ...res.body.data.tours.flatMap(
        (t: { stops: { id: string }[] }) => t.stops.map((s) => s.id),
      ),
      ...res.body.data.leftovers.map((l: { delivery: { id: string } }) => l.delivery.id),
    ];
    expect(ids).not.toContain(standard.body.data.id);
    expect(ids).not.toContain(unconfirmed.body.data.id);
    expect(res.body.data.poolSize).toBe(4);
  });

  it('exclut les livraisons sans coordonnées de dépôt', async () => {
    const created = await createEconomy();
    // Retire le GPS du dépôt, comme une ancienne livraison pourrait l'être.
    await app
      .get(PrismaService)
      .delivery.update({ where: { id: created }, data: { latitude: null, longitude: null } });

    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.body.data.poolSize).toBe(4); // inchangé : la 5e est exclue
  });

  it('refuse une date passée (400)', async () => {
    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(-1), slot: 'MORNING' })
      .set(bearer(admin));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Choisissez une date future');
  });

  it('renvoie 404 pour un point de collecte inconnu', async () => {
    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({
        pickupPointId: 'b6f2c4ae-1234-4c5d-9e8f-a1b2c3d4e5f6',
        date: utcDate(1),
        slot: 'MORNING',
      })
      .set(bearer(admin));
    expect(res.status).toBe(404);
  });

  it("refuse un point de collecte sans coordonnées GPS (404)", async () => {
    const prisma = app.get(PrismaService);
    await prisma.pickupPoint.update({
      where: { id: pickupPointId },
      data: { latitude: null, longitude: null },
    });

    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(admin));
    expect(res.status).toBe(404);

    // Rétablit pour la suite éventuelle.
    await prisma.pickupPoint.update({
      where: { id: pickupPointId },
      data: { latitude: PICKUP_LAT, longitude: PICKUP_LON },
    });
  });

  it('refuse les non-administrateurs (403)', async () => {
    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' })
      .set(bearer(courier));
    expect(res.status).toBe(403);
  });

  it('exige l’authentification (401)', async () => {
    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'MORNING' });
    expect(res.status).toBe(401);
  });

  it('valide les paramètres (400 pour un créneau inconnu)', async () => {
    const res = await api()
      .get('/api/v1/admin/tours/suggestions')
      .query({ pickupPointId, date: utcDate(1), slot: 'NUIT' })
      .set(bearer(admin));
    expect(res.status).toBe(400);
  });
});