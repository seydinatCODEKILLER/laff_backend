/**
 * E2E — Espace client (livraisons adressées au numéro du compte).
 *
 * Un client connecté retrouve toutes les livraisons dont il est le
 * destinataire (rattachement par numéro de téléphone), les suit en
 * détail avec son code de réception, et replanifie son créneau
 * économique avant attribution. Les autres comptes n'y voient rien.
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

describe('Espace client (e2e)', () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let merchant: TestUser;
  let courier: TestUser;
  let client: TestUser;
  let otherClient: TestUser;
  let shopId: string;
  let pickupPointId: string;
  let zoneA: string;
  let zoneB: string;
  let courierId: string;

  // État partagé au fil du parcours.
  let standardId: string;
  let standardReference: string;
  let economyId: string;
  let economyToken: string;

  const api = () => request(app.getHttpServer());
  const deliveryPayload = (extra: Record<string, unknown> = {}) => ({
    pickupPointId,
    destinationZoneId: zoneB,
    recipientName: 'Fatou Diop',
    recipientPhone: client.phone,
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
        phone: '+221770000201',
        email: 'admin-client-e2e@laff.test',
      }),
    );
    merchant = await registerUser(app, {
      phone: '+221770000202',
      email: 'boutique-client-e2e@laff.test',
      role: 'MERCHANT',
    });
    courier = await registerUser(app, {
      phone: '+221770000203',
      email: 'livreur-client-e2e@laff.test',
      role: 'COURIER',
    });
    client = await registerUser(app, {
      phone: '+221771112233',
      email: 'client-e2e@laff.test',
    });
    otherClient = await registerUser(app, {
      phone: '+221774445555',
      email: 'client2-e2e@laff.test',
    });

    // --- Zones et tarifs ---------------------------------------------------
    const zoneRes = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Client Med' });
    expect(zoneRes.status).toBe(201);
    zoneA = zoneRes.body.data.id;

    const zoneRes2 = await api()
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'E2E Client Sacré-Cœur' });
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

    // --- Boutique, point de collecte, livreur ------------------------------
    const shop = await api()
      .post('/api/v1/shops')
      .set(bearer(merchant))
      .send({ name: 'Boutique E2E Client', phone: '+221778000002' });
    expect(shop.status).toBe(201);
    shopId = shop.body.data.id;
    await approvePartner(app, 'shop', shopId);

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

    const profile = await api()
      .post('/api/v1/couriers/me')
      .set(bearer(courier))
      .send({ vehicleType: 'MOTORBIKE' });
    expect(profile.status).toBe(201);
    courierId = profile.body.data.id;
    await approvePartner(app, 'courier', courierId);
    await api()
      .patch('/api/v1/couriers/me')
      .set(bearer(courier))
      .send({ isAvailable: true });
    await api()
      .put('/api/v1/couriers/me/zones')
      .set(bearer(courier))
      .send({ zoneIds: [zoneA] });
  });

  afterAll(async () => {
    await app.close();
  });

  /* ---------------------------------------------------------------- */

  it('crée une livraison classique adressée au numéro du client', async () => {
    const res = await api()
      .post(`/api/v1/shops/${shopId}/deliveries`)
      .set(bearer(merchant))
      .send(deliveryPayload());
    expect(res.status).toBe(201);
    standardId = res.body.data.id;
    standardReference = res.body.data.reference;
  });

  it('le client retrouve cette livraison dans « mes livraisons »', async () => {
    const res = await api()
      .get('/api/v1/clients/me/deliveries')
      .set(bearer(client));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);

    const item = res.body.data[0];
    expect(item.id).toBe(standardId);
    expect(item.reference).toBe(standardReference);
    expect(item.shop.name).toBe('Boutique E2E Client');
    expect(item.toZone.name).toBe('E2E Client Sacré-Cœur');
    // La liste reste légère : ni code de réception ni jeton de suivi.
    expect(JSON.stringify(res.body.data)).not.toContain('deliveryCode');
    expect(JSON.stringify(res.body.data)).not.toContain('trackingToken');
  });

  it('un autre client ne voit aucune livraison', async () => {
    const res = await api()
      .get('/api/v1/clients/me/deliveries')
      .set(bearer(otherClient));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('le client accède au détail avec son code de réception', async () => {
    const res = await api()
      .get(`/api/v1/clients/me/deliveries/${standardId}`)
      .set(bearer(client));
    expect(res.status).toBe(200);
    expect(res.body.data.reference).toBe(standardReference);
    expect(res.body.data.deliveryCode).toMatch(/^\d{4}$/);
    expect(res.body.data.parcelDescription).toBe('Colis de vêtements');
    expect(res.body.data.cashPayer).toBe('RECIPIENT');
    expect(res.body.data.history[0].status).toBe('NEW');
    // La boutique reste joignable : le client peut l'appeler si besoin.
    expect(res.body.data.shop.phone).toBe('+221778000002');
  });

  it("un autre client n'accède pas au détail (404, pas de fuite)", async () => {
    const res = await api()
      .get(`/api/v1/clients/me/deliveries/${standardId}`)
      .set(bearer(otherClient));
    expect(res.status).toBe(404);
  });

  it('filtre la liste par statut', async () => {
    const res = await api()
      .get('/api/v1/clients/me/deliveries?status=DELIVERED')
      .set(bearer(client));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('crée une livraison économique adressée au même client', async () => {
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
    economyId = res.body.data.id;
    economyToken = res.body.data.trackingToken;

    const list = await api()
      .get('/api/v1/clients/me/deliveries')
      .set(bearer(client));
    expect(list.body.meta.total).toBe(2);
  });

  it('le client replanifie son créneau économique avant attribution', async () => {
    const res = await api()
      .patch(`/api/v1/clients/me/deliveries/${economyId}/slot`)
      .set(bearer(client))
      .send({ scheduledDate: utcDate(2), slot: 'EVENING' });
    expect(res.status).toBe(200);
    expect(res.body.data.slot).toBe('EVENING');
    expect(res.body.data.scheduledDate).toContain(utcDate(2));

    // Le lien de suivi public reflète le même créneau : une seule vérité.
    const tracking = await api().get(`/api/v1/tracking/${economyToken}`);
    expect(tracking.status).toBe(200);
    expect(tracking.body.data.slot).toBe('EVENING');
  });

  it('le client ne peut pas replanifier une livraison classique (400)', async () => {
    const res = await api()
      .patch(`/api/v1/clients/me/deliveries/${standardId}/slot`)
      .set(bearer(client))
      .send({ scheduledDate: utcDate(2), slot: 'MORNING' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('économique');
  });

  it('le client ne peut pas choisir un créneau déjà passé (400)', async () => {
    const res = await api()
      .patch(`/api/v1/clients/me/deliveries/${economyId}/slot`)
      .set(bearer(client))
      .send({ scheduledDate: utcDate(-1), slot: 'MORNING' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Ce créneau est déjà passé');
  });

  it("un autre client ne peut pas replanifier la livraison d'autrui (404)", async () => {
    const res = await api()
      .patch(`/api/v1/clients/me/deliveries/${economyId}/slot`)
      .set(bearer(otherClient))
      .send({ scheduledDate: utcDate(2), slot: 'MORNING' });
    expect(res.status).toBe(404);
  });

  it('verrouille le créneau après attribution du livreur (409)', async () => {
    // Confirmer puis attribuer la livraison classique au livreur.
    await api()
      .post(`/api/v1/shops/${shopId}/deliveries/${standardId}/confirm`)
      .set(bearer(merchant));
    const proposal = await api()
      .post('/api/v1/admin/assignments')
      .set(bearer(admin))
      .send({ deliveryId: standardId, courierId });
    expect(proposal.status).toBe(201);
    const accept = await api()
      .post(`/api/v1/couriers/me/proposals/${proposal.body.data.id}/accept`)
      .set(bearer(courier));
    expect(accept.status).toBe(204);

    // Le client suit l'attribution depuis son espace.
    const detail = await api()
      .get(`/api/v1/clients/me/deliveries/${standardId}`)
      .set(bearer(client));
    expect(detail.body.data.status).toBe('ASSIGNED');

    // Attribution de la livraison économique : le flux réel ne la propose
    // que le jour J (module assignments) ; l'objet de ce test est le garde
    // de créneau côté client, on amène donc la livraison à l'état
    // « attribuée » directement en base.
    await app.get(PrismaService).delivery.update({
      where: { id: economyId },
      data: { status: 'ASSIGNED', courierId },
    });

    const res = await api()
      .patch(`/api/v1/clients/me/deliveries/${economyId}/slot`)
      .set(bearer(client))
      .send({ scheduledDate: utcDate(3), slot: 'AFTERNOON' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('attribution');
  });

  it('exige un UUID valide dans les chemins (400)', async () => {
    const res = await api()
      .get('/api/v1/clients/me/deliveries/pas-un-uuid')
      .set(bearer(client));
    expect(res.status).toBe(400);
  });

  it('un utilisateur sans abonnement (autre rôle) obtient une liste vide, pas une erreur', async () => {
    // Contrat assumé : tout utilisateur authentifié peut être destinataire.
    const res = await api()
      .get('/api/v1/clients/me/deliveries')
      .set(bearer(merchant));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it("refuse l'accès sans jeton (401)", async () => {
    const res = await api().get('/api/v1/clients/me/deliveries');
    expect(res.status).toBe(401);
  });
});
