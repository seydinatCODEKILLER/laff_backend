/**
 * E2E — Journal des opérations sensibles (module audit).
 * Parcours complet : une action admin écrit une entrée via l'événement
 * `audit.log`, l'admin consulte et filtre le journal, personne d'autre n'y
 * accède. Aucun service métier ne connaît le module audit.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import {
  bearer,
  createTestApp,
  makeAdmin,
  registerUser,
  resetDatabase,
  waitUntil,
  type TestUser,
} from './e2e-helpers.js';

describe('Audit (e2e)', () => {
  let app: INestApplication<App>;
  let admin: TestUser;
  let client: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    client = await registerUser(app, {
      phone: '+221770000101',
      email: 'client-audit@laff.test',
      role: 'CLIENT',
      firstName: 'Awa',
      lastName: 'Diop',
    });
    admin = await makeAdmin(
      app,
      await registerUser(app, {
        phone: '+221770000102',
        email: 'admin-audit@laff.test',
        role: 'CLIENT',
        firstName: 'Modou',
        lastName: 'Fall',
      }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it("refuse le journal à quiconque n'est pas administrateur", async () => {
    const anonymous = await request(app.getHttpServer()).get(
      '/api/v1/admin/audit-logs',
    );
    expect(anonymous.status).toBe(401);

    const asClient = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set(bearer(client));
    expect(asClient.status).toBe(403);
  });

  it("journalise le blocage d'un compte avec son contexte", async () => {
    const deactivate = await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${client.id}`)
      .set(bearer(admin))
      .send({ isActive: false });
    expect(deactivate.status).toBe(200);

    // L'écriture du journal est asynchrone (événement) : on l'attend.
    const written = await waitUntil(async () => {
      const logs = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs')
        .set(bearer(admin));
      return (
        logs.status === 200 &&
        (logs.body.data as { action: string }[]).some(
          (log) => log.action === 'USER_DEACTIVATED',
        )
      );
    });
    expect(written).toBe(true);

    const logs = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs?action=USER_DEACTIVATED')
      .set(bearer(admin));
    expect(logs.status).toBe(200);
    expect(logs.body.data).toHaveLength(1);

    const entry = logs.body.data[0];
    expect(entry.action).toBe('USER_DEACTIVATED');
    expect(entry.actorId).toBe(admin.id);
    expect(entry.actorRole).toBe('ADMIN');
    expect(entry.actorName).toBe('Modou Fall');
    expect(entry.targetType).toBe('USER');
    expect(entry.targetId).toBe(client.id);
    expect(entry.description).toContain('Awa Diop');
    expect(entry.description).toContain('désactivé');
  });

  it('journalise la tarification avec des libellés lisibles', async () => {
    const zoneA = await request(app.getHttpServer())
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'HLM' });
    expect(zoneA.status).toBe(201);
    const zoneB = await request(app.getHttpServer())
      .post('/api/v1/admin/zones')
      .set(bearer(admin))
      .send({ name: 'Point E' });
    expect(zoneB.status).toBe(201);

    const tariff = await request(app.getHttpServer())
      .put('/api/v1/admin/tariffs')
      .set(bearer(admin))
      .send({
        fromZoneId: zoneA.body.data.id,
        toZoneId: zoneB.body.data.id,
        standardPrice: 1500,
        economyPrice: 1000,
      });
    expect(tariff.status).toBe(200);

    const written = await waitUntil(async () => {
      const logs = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs?action=TARIFF_SAVED')
        .set(bearer(admin));
      return logs.status === 200 && (logs.body.data as unknown[]).length === 1;
    });
    expect(written).toBe(true);

    const logs = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs?action=TARIFF_SAVED')
      .set(bearer(admin));
    const entry = logs.body.data[0];
    expect(entry.description).toContain('HLM');
    expect(entry.description).toContain('Point E');
    expect(entry.description).toContain('1500');
    expect(entry.metadata).toEqual({
      standardPrice: 1500,
      economyPrice: 1000,
    });
  });

  it('filtre par action sans résultats et borne la pagination', async () => {
    const empty = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs?action=DELIVERY_INCIDENT')
      .set(bearer(admin));
    expect(empty.status).toBe(200);
    expect(empty.body.data).toHaveLength(0);
    expect(empty.body.meta.total).toBe(0);

    const search = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ q: 'Point E' })
      .set(bearer(admin));
    expect(search.status).toBe(200);
    expect(search.body.meta.total).toBeGreaterThanOrEqual(1);
  });
});
