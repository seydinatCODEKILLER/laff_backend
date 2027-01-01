import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { JwtAuthGuard, RolesGuard } from './modules/auth/guards/auth.guards.js';
import { UsersModule } from './modules/users/users.module.js';
import { ShopsModule } from './modules/shops/shops.module.js';
import { CouriersModule } from './modules/couriers/couriers.module.js';
import { CompaniesModule } from './modules/companies/companies.module.js';
import { VerificationModule } from './modules/verification/verification.module.js';
import { PricingModule } from './modules/pricing/pricing.module.js';
import { DeliveriesModule } from './modules/deliveries/deliveries.module.js';
import { AssignmentsModule } from './modules/assignments/assignments.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { StatsModule } from './modules/stats/stats.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { ClientsModule } from './modules/clients/clients.module.js';
import { ToursModule } from './modules/tours/tours.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Événements du domaine (notifications e-mail découplées)
    EventEmitterModule.forRoot(),
    // Tâches planifiées (expiration des propositions, créneaux dépassés)
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 100 }] }),
    PrismaModule,
    UsersModule,
    AuthModule,
    ShopsModule,
    CouriersModule,
    CompaniesModule,
    VerificationModule,
    PricingModule,
    DeliveriesModule,
    ClientsModule, 
    ToursModule,
    AssignmentsModule,
    NotificationsModule,
    AuditModule,
    StatsModule,
  ],
  controllers: [],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
