/**
 * Partage de session E2E : démarrage de l'app fidèle à main.ts,
 * boîte d'envoi e-mail factuelle, et helpers d'arrangement des données.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { MailService } from '../src/integrations/messaging/mail.service.js';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ThrottlerStorage } from '@nestjs/throttler';

/* ------------------------------------------------------------------ */
/* Boîte d'envoi e-mail (MailService remplacé par un enregistreur)      */
/* ------------------------------------------------------------------ */

export interface SentMail {
  to: string;
  subject: string;
  text: string;
}

export const outbox: SentMail[] = [];

/** Les notifications et événements sont émis en tâche de fond :
 *  on attend que la condition devienne vraie (polling court, timeout 2 s).
 */
export async function waitUntil(
  check: () => boolean | Promise<boolean>,
  timeoutMs = 2_000,
): Promise<boolean> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    if (await check()) return true;

    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return false;
}

export const mailsTo = (email: string) =>
  outbox.filter((mail) => mail.to === email);

/* ------------------------------------------------------------------ */
/* Application                                                          */
/* ------------------------------------------------------------------ */

/** Démarre l'app complète avec la même configuration que main.ts
 *  (préfixe global, ValidationPipe, filtre et intercepteur). */
/** Démarre l'app complète avec la même configuration que main.ts
 *  (préfixe global, ValidationPipe, filtre et intercepteur).
 *
 *  Le stockage du limiteur de débit est neutralisé : les suites e2e
 *  inscrivent plus de 5 comptes à la minute, ce qui dépasserait les
 *  limites anti-abus des routes publiques (5 inscriptions/minute).
 *  Le garde lui-même reste actif ; seule la mémoire des compteurs
 *  est remplacée. */
export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(MailService)
    .useValue({
      async send(to: string, subject: string, text: string) {
        outbox.push({ to, subject, text });
      },
    })
    .overrideProvider(ThrottlerStorage)
    .useValue({
      async increment(_key: string, ttl: number) {
        return {
          totalHits: 1,
          timeToExpire: ttl,
          isBlocked: false,
          timeToBlockExpire: 0,
        };
      },
    })
    .compile();

  const app = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  await app.init();
  return app;
}

/* ------------------------------------------------------------------ */
/* Helpers d'arrangement                                               */
/* ------------------------------------------------------------------ */

export interface TestUser {
  id: string;
  phone: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

export const bearer = (user: { accessToken: string }) => ({
  Authorization: `Bearer ${user.accessToken}`,
});

/** Inscrit un utilisateur (rôle CLIENT par défaut) et récupère son id. */
export async function registerUser(
  app: INestApplication<App>,
  {
    phone,
    email,
    password = 'Passw0rd!',
    role,
    firstName = 'Test',
    lastName = 'E2E',
  }: {
    phone: string;
    email: string;
    password?: string;
    role?: 'CLIENT' | 'MERCHANT' | 'COURIER' | 'DELIVERY_COMPANY';
    firstName?: string;
    lastName?: string;
  },
): Promise<TestUser> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ firstName, lastName, phone, password, email, role });
  if (res.status !== 201) {
    throw new Error(
      `Inscription échouée : ${res.status} ${JSON.stringify(res.body)}`,
    );
  }
  const { accessToken, refreshToken } = res.body.data as {
    accessToken: string;
    refreshToken: string;
  };
  const me = await request(app.getHttpServer())
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${accessToken}`);
  if (me.status !== 200) {
    throw new Error(
      `Récupération profil échouée : ${me.status} ${JSON.stringify(me.body)}`,
    );
  }
  const user = me.body.data as { id: string };
  return { id: user.id, phone, email, accessToken, refreshToken };
}

/** Passe un compte en ADMIN directement en base (l'inscription publique
 *  ne permet pas de créer d'administrateur — à juste titre). */
export async function makeAdmin(
  app: INestApplication<App>,
  user: TestUser,
): Promise<TestUser> {
  await app
    .get(PrismaService)
    .user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  return user;
}

/** Valide un partenaire directement en base : le parcours documentaire
 *  (Cloudinary + vérification admin) n'est pas l'objet de ces E2E. */
export async function approvePartner(
  app: INestApplication<App>,
  kind: 'shop' | 'courier',
  id: string,
) {
  const prisma = app.get(PrismaService);
  if (kind === 'shop') {
    await prisma.shop.update({ where: { id }, data: { status: 'APPROVED' } });
  } else {
    await prisma.courier.update({
      where: { id },
      data: { status: 'APPROVED' },
    });
  }
}

/** Vide toutes les tables (ordre des dépendances) et la boîte e-mail. */
export async function resetDatabase(app: INestApplication<App>) {
  const prisma = app.get(PrismaService);
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.otpCode.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.companyInvitation.deleteMany(),
    prisma.verificationReview.deleteMany(),
    prisma.verificationDocument.deleteMany(),
    prisma.deliveryStatusHistory.deleteMany(),
    prisma.missionProposal.deleteMany(),
    prisma.tour.deleteMany(),
    prisma.delivery.deleteMany(),
    prisma.pickupPoint.deleteMany(),
    prisma.shopMember.deleteMany(),
    prisma.courier.deleteMany(),
    prisma.shop.deleteMany(),
    prisma.tariff.deleteMany(),
    prisma.deliveryCompany.deleteMany(),
    prisma.zone.deleteMany(),
    prisma.user.deleteMany(),
  ]);
  outbox.length = 0;
}
