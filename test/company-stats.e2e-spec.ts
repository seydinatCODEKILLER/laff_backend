/**
 * E2E — Statistiques d'équipe et disponibilités d'entreprise.
 *
 * Parcours : une société valide recrute un livreur, reçoit une mission,
 * l'affecte, la mène à bien ; un incident est signalé sur une seconde
 * mission. Le tableau de bord de la société doit refléter tout cela, et
 * le gestionnaire pilote la disponibilité de son équipe.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  approvePartner,
  bearer,
  createTestApp,
  makeAdmin,
  registerUser,
  resetDatabase,
  type TestUser,
} from './e2e-helpers.js';

describe("Statistiques et disponibilités d'entreprise (e2e)", () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchant: TestUser;
  let manager: TestUser;
  let managerB: TestUser;
  let courier: TestUser;
  let courierB: TestUser;
  let outsider: TestUser;

  let companyId: string;
  let companyBId: string;
  let courierId: string;
  let courierBId: string;
  let shopId: string;
  let pickupPointId: string;
  let zoneA: string;
  let zoneB: string;

  const api = () => request(app.getHttpServer());
  const deliveryPayload = () => ({
    pickupPointId,
    destinationZoneId: zoneB,
    recipientName: 'Fatou Diop',
    recipientPhone: '+221771112233',
    dropoffAddress: 'Sacré-Cœur 3, villa 45, Dakar',
    parcelDescription: 'Colis de vêtements',
    parcelSize: 'SMALL',
    mode: 'STANDARD',
  });

  /** Boutique valide la livraison, l'admin la propose à la société. */
  async function proposeToCompany(deliveryId: string) {
    const confirmed = await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${deliveryId}/confirm`)
      .set(bearer(merchant));
    expect(confirmed.status).toBe(200);

    const proposal = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId, companyId });
    expect(proposal.status).toBe(201);
    return proposal.body.data.id as string;
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    const prisma = app.get(PrismaService);

    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000301',
        email: 'admin-cie@laff.test',
        role: 'CLIENT',
      }),
    );
    merchant = await registerUser(app, {
      phone: '+221770000302',
      email: 'boutique-cie@laff.test',
      role: 'MERCHANT',
    });

    // Zones et tarif
    zoneA = (
      await api()
        .post('/api/v1/admin/zones')
        .set(bearer(admin))
        .send({ name: 'Cie Zone A' })
    ).body.data.id;
    zoneB = (
      await api()
        .post('/api/v1/admin/zones')
        .set(bearer(admin))
        .send({ name: 'Cie Zone B' })
    ).body.data.id;
    await api().put('/api/v1/admin/tariffs').set(bearer(admin)).send({
      fromZoneId: zoneA,
      toZoneId: zoneB,
      standardPrice: 1500,
      economyPrice: 1100,
    });

    // Boutique + point de collecte
    shopId = (
      await api()
        .post('/api/v1/shops')
        .set(bearer(merchant))
        .send({ name: 'Boutique Cie', phone: '+221778000010' })
    ).body.data.id;
    await approvePartner(app, 'shop', shopId);
    pickupPointId = (
      await api()
        .post(`/api/v1/shops/${shopId}/pickup-points`)
        .set(bearer(merchant))
        .send({
          label: 'Comptoir',
          address: 'Marché HLM, allée 4',
          latitude: 14.72,
          longitude: -17.46,
          zoneId: zoneA,
        })
    ).body.data.id;

    // Société A (validée) et son gestionnaire
    manager = await registerUser(app, {
      phone: '+221770000303',
      email: 'cie-a@laff.test',
      role: 'DELIVERY_COMPANY',
    });
    companyId = (
      await api()
        .post('/api/v1/companies')
        .set(bearer(manager))
        .send({ name: 'RapidExpress', phone: '+221778000011' })
    ).body.data.id;
    await prisma.deliveryCompany.update({
      where: { id: companyId },
      data: { status: 'APPROVED' },
    });
    await api()
      .put(`/api/v1/companies/${companyId}/zones`)
      .set(bearer(manager))
      .send({ zoneIds: [zoneA] });

    // Société B (autre gestionnaire)
    managerB = await registerUser(app, {
      phone: '+221770000304',
      email: 'cie-b@laff.test',
      role: 'DELIVERY_COMPANY',
    });
    companyBId = (
      await api()
        .post('/api/v1/companies')
        .set(bearer(managerB))
        .send({ name: 'AutreSociété', phone: '+221778000012' })
    ).body.data.id;

    // Livreur principal : profil, validation, zones, recrutement
    courier = await registerUser(app, {
      phone: '+221770000305',
      email: 'livreur-cie@laff.test',
      role: 'COURIER',
      firstName: 'Modou',
      lastName: 'Fall',
    });
    courierId = (
      await api()
        .post('/api/v1/couriers/me')
        .set(bearer(courier))
        .send({ vehicleType: 'MOTORBIKE' })
    ).body.data.id;
    await approvePartner(app, 'courier', courierId);
    await api()
      .put('/api/v1/couriers/me/zones')
      .set(bearer(courier))
      .send({ zoneIds: [zoneA] });
    await api()
      .post(`/api/v1/companies/${companyId}/invitations`)
      .set(bearer(manager))
      .send({ phone: courier.phone });
    const joined = await api()
      .post(`/api/v1/couriers/me/invitations/${companyId}/accept`)
      .set(bearer(courier));
    expect(joined.status).toBe(204);

    // Second livreur : dans l'équipe mais non validé
    courierB = await registerUser(app, {
      phone: '+221770000306',
      email: 'livreur-cie-b@laff.test',
      role: 'COURIER',
      firstName: 'Awa',
      lastName: 'Diop',
    });
    courierBId = (
      await api()
        .post('/api/v1/couriers/me')
        .set(bearer(courierB))
        .send({ vehicleType: 'BICYCLE' })
    ).body.data.id;
    await api()
      .post(`/api/v1/companies/${companyId}/invitations`)
      .set(bearer(manager))
      .send({ phone: courierB.phone });
    await api()
      .post(`/api/v1/couriers/me/invitations/${companyId}/accept`)
      .set(bearer(courierB));

    // Livreur indépendant, hors de toute société
    outsider = await registerUser(app, {
      phone: '+221770000307',
      email: 'independant@laff.test',
      role: 'COURIER',
    });
    await api()
      .post('/api/v1/couriers/me')
      .set(bearer(outsider))
      .send({ vehicleType: 'CAR' });
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------- Accès au tableau de bord ---------------------- */

  it('réserve les statistiques au gestionnaire de la société', async () => {
    const anonymous = await api().get(`/api/v1/companies/${companyId}/stats`);
    expect(anonymous.status).toBe(401);

    const asMerchant = await api()
      .get(`/api/v1/companies/${companyId}/stats`)
      .set(bearer(merchant));
    expect(asMerchant.status).toBe(403);

    // Un autre gestionnaire ne voit pas les chiffres d'une société étrangère.
    const asManagerB = await api()
      .get(`/api/v1/companies/${companyId}/stats`)
      .set(bearer(managerB));
    expect(asManagerB.status).toBe(404);
  });

  it("dresse l'état de l'équipe avant toute livraison", async () => {
    const res = await api()
      .get(`/api/v1/companies/${companyId}/stats`)
      .set(bearer(manager));
    expect(res.status).toBe(200);

    const data = res.body.data;
    expect(data.team).toEqual({ size: 2, approved: 1, available: 0 });
    expect(data.deliveries.total).toBe(0);
    expect(data.deliveries.active).toBe(0);
    expect(data.deliveries.successRate).toBeNull();
    expect(data.earnings.total).toBe(0);
    expect(data.couriers).toHaveLength(2);
    expect(
      data.couriers.find((c: { id: string }) => c.id === courierId),
    ).toMatchObject({
      name: 'Modou Fall',
      delivered: 0,
      incidents: 0,
      activeMissions: 0,
    });
  });

  /* ------------------------- Disponibilités ------------------------------ */

  it('le gestionnaire met son livreur validé en ligne', async () => {
    const res = await api()
      .patch(
        `/api/v1/companies/${companyId}/couriers/${courierId}/availability`,
      )
      .set(bearer(manager))
      .send({ isAvailable: true });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: courierId, isAvailable: true });

    const team = await api()
      .get(`/api/v1/companies/${companyId}/couriers`)
      .set(bearer(manager));
    const main = team.body.data.find((c: { id: string }) => c.id === courierId);
    expect(main.isAvailable).toBe(true);
  });

  it('refuse de mettre en ligne un livreur non validé (403)', async () => {
    const res = await api()
      .patch(
        `/api/v1/companies/${companyId}/couriers/${courierBId}/availability`,
      )
      .set(bearer(manager))
      .send({ isAvailable: true });
    expect(res.status).toBe(403);

    // Mais le laisser hors ligne reste possible.
    const offline = await api()
      .patch(
        `/api/v1/companies/${companyId}/couriers/${courierBId}/availability`,
      )
      .set(bearer(manager))
      .send({ isAvailable: false });
    expect(offline.status).toBe(200);
  });

  it("ignore un livreur hors de l'équipe (404)", async () => {
    const prisma = app.get(PrismaService);
    const outsiderRow = await prisma.courier.findFirstOrThrow({
      where: { user: { phone: outsider.phone } },
    });

    const res = await api()
      .patch(
        `/api/v1/companies/${companyId}/couriers/${outsiderRow.id}/availability`,
      )
      .set(bearer(manager))
      .send({ isAvailable: true });
    expect(res.status).toBe(404);
  });

  it('la société B ne pilote pas les livreurs de la société A (404)', async () => {
    const res = await api()
      .patch(
        `/api/v1/companies/${companyBId}/couriers/${courierId}/availability`,
      )
      .set(bearer(managerB))
      .send({ isAvailable: true });
    expect(res.status).toBe(404);
  });

  /* --------------------- Mission menée à bien ---------------------------- */

  it('compte une livraison réussie et les gains du livreur', async () => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload());
    expect(created.status).toBe(201);
    const deliveryId = created.body.data.id as string;
    const trackingToken = created.body.data.trackingToken as string;

    const proposalId = await proposeToCompany(deliveryId);
    const accepted = await api()
      .post(`/api/v1/companies/${companyId}/proposals/${proposalId}/accept`)
      .set(bearer(manager))
      .send({ courierId });
    expect(accepted.status).toBe(204);

    // Collecte, transport, puis remise avec le code du destinataire.
    const pickup = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'PICKED_UP' });
    expect(pickup.status).toBe(200);
    const transit = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'IN_TRANSIT' });
    expect(transit.status).toBe(200);

    const code = (await api().get(`/api/v1/tracking/${trackingToken}`)).body
      .data.deliveryCode as string;
    const delivered = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/status`)
      .set(bearer(courier))
      .send({ status: 'DELIVERED', code, cashCollected: true });
    expect(delivered.status).toBe(200);

    const res = await api()
      .get(`/api/v1/companies/${companyId}/stats`)
      .set(bearer(manager));
    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.deliveries.total).toBe(1);
    expect(data.deliveries.byStatus.DELIVERED).toBe(1);
    expect(data.deliveries.active).toBe(0);
    expect(data.deliveries.successRate).toBe(1);
    // Commission 20 % : 1500 × 80 % = 1200 FCFA pour le livreur.
    expect(data.earnings.total).toBe(1200);
    expect(data.deliveries.averageDeliveryMinutes).not.toBeNull();

    const main = data.couriers.find((c: { id: string }) => c.id === courierId);
    expect(main).toMatchObject({
      delivered: 1,
      incidents: 0,
      activeMissions: 0,
      earnings: 1200,
    });
  });

  /* --------------------------- Incident ---------------------------------- */

  it('compte un incident et la mission mobilisée', async () => {
    const created = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload());
    const deliveryId = created.body.data.id as string;

    const proposalId = await proposeToCompany(deliveryId);
    const accepted = await api()
      .post(`/api/v1/companies/${companyId}/proposals/${proposalId}/accept`)
      .set(bearer(manager))
      .send({ courierId });
    expect(accepted.status).toBe(204);

    const incident = await api()
      .post(`/api/v1/couriers/me/missions/${deliveryId}/incident`)
      .set(bearer(courier))
      .send({ note: 'Adresse introuvable, client injoignable' });
    expect(incident.status).toBe(200);

    const res = await api()
      .get(`/api/v1/companies/${companyId}/stats`)
      .set(bearer(manager));
    const data = res.body.data;

    expect(data.deliveries.total).toBe(2);
    expect(data.deliveries.byStatus.INCIDENT).toBe(1);
    expect(data.deliveries.active).toBe(1);
    // Une incidente sur deux livraisons terminées.
    expect(data.deliveries.successRate).toBe(1);

    const main = data.couriers.find((c: { id: string }) => c.id === courierId);
    expect(main).toMatchObject({
      delivered: 1,
      incidents: 1,
      activeMissions: 1,
    });
  });
});
