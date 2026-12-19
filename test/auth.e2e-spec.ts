/**
 * E2E — Authentification et comptes.
 * Parcours public : inscription, connexion, rafraîchissement, déconnexion,
 * profil, vérification e-mail, réinitialisation de mot de passe.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  bearer,
  createTestApp,
  mailsTo,
  registerUser,
  resetDatabase,
  waitUntil,
  type TestUser,
} from './e2e-helpers.js';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let client: TestUser;
  const PHONE = '+221770000001';

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    client = await registerUser(app, {
      phone: PHONE,
      email: 'client-e2e@laff.test',
      role: 'CLIENT',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse les requêtes non authentifiées (401)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/zones');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('valide le format des données (400 + détails)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bad',
        lastName: 'Phone',
        phone: '0612345678', // format sénégalais invalide
        password: 'Passw0rd!',
      });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Données invalides');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('connecte un utilisateur et expose son profil', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: PHONE, password: 'Passw0rd!' });
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTruthy();
    expect(login.body.data.refreshToken).toBeTruthy();

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(login.body.data));
    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(client.id);
    expect(me.body.data.phone).toBe(PHONE);
    expect(me.body.data.role).toBe('CLIENT');
    // Le hash du mot de passe ne doit jamais fuiter.
    expect(me.body.data.passwordHash).toBeUndefined();
  });

  it('refuse un mauvais mot de passe (401)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: PHONE, password: 'MauvaisPass1!' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Identifiants invalides');
  });

  it("renouvelle la session et révoque l'ancien refresh token", async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: PHONE, password: 'Passw0rd!' });
    const first = login.body.data;

    const renewed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(renewed.status).toBe(200);
    expect(renewed.body.data.accessToken).toBeTruthy();

    // Le premier refresh token a été consommé : réutilisation impossible.
    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(replay.status).toBe(401);
  });

  it('déconnecte : le refresh token est révoqué', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ phone: PHONE, password: 'Passw0rd!' });
    const { refreshToken } = login.body.data;

    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken });
    expect(logout.status).toBe(204);

    const after = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(after.status).toBe(401);
  });

  it('interdit les routes réservées aux autres rôles (403)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/shops')
      .set(bearer(client));
    expect(res.status).toBe(403);
  });

  it('envoie un code de vérification e-mail puis refuse un mauvais code', async () => {
    const sent = await request(app.getHttpServer())
      .post('/api/v1/auth/email/send-code')
      .set(bearer(client));
    expect(sent.status).toBe(204);

    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .set(bearer(client))
      .send({ code: '000000' });
    expect(verified.status).toBe(400);
    expect(verified.body.error.message).toBe('Code invalide ou expiré');
  });

  it('envoie un code de réinitialisation au compte à e-mail vérifié', async () => {
    // Arrangement : la réinitialisation n'agit que sur une adresse vérifiée
    // (et ne révèle jamais si le compte existe).
    const prisma = app.get(PrismaService);
    await prisma.user.update({
      where: { id: client.id },
      data: { emailVerifiedAt: new Date() },
    });

    const forgot = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: client.email });
    expect(forgot.status).toBe(200);
    expect(forgot.body.data.message).toContain('code a été envoyé');

    expect(
      await waitUntil(() =>
        mailsTo(client.email).some((mail) => mail.subject === 'Votre code LAFF'),
      ),
    ).toBe(true);

    // Un compte d'e-mail inconnu reçoit la même réponse : pas de fuite.
    const unknown = await request(app.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'personne@nulle.part' });
    expect(unknown.status).toBe(200);
    expect(unknown.body.data.message).toContain('code a été envoyé');
  });
});