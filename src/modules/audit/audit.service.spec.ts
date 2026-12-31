import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import { AuditService } from './audit.service.js';

const repo = {
  create: vi.fn(),
  findActorRole: vi.fn(),
  findActorNames: vi.fn(),
  findMany: vi.fn(),
};

const service = new AuditService(repo as never);

describe('AuditService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repo.create.mockResolvedValue({});
  });

  it("persiste un événement avec le rôle de l'auteur figé", async () => {
    repo.findActorRole.mockResolvedValue('ADMIN');

    await service.onAuditEvent({
      action: 'TARIFF_SAVED',
      actorId: 'user-1',
      targetType: 'TARIFF',
      targetId: 'tariff-1',
      description: 'Tarif HLM ↔ Point E enregistré : 1500 / 1000 FCFA',
      metadata: { standardPrice: 1500, economyPrice: 1000 },
    });

    expect(repo.findActorRole).toHaveBeenCalledWith('user-1');
    expect(repo.create).toHaveBeenCalledWith({
      action: 'TARIFF_SAVED',
      actorId: 'user-1',
      actorRole: 'ADMIN',
      targetType: 'TARIFF',
      targetId: 'tariff-1',
      description: 'Tarif HLM ↔ Point E enregistré : 1500 / 1000 FCFA',
      metadata: { standardPrice: 1500, economyPrice: 1000 },
    });
  });

  it('conserve un acteur système (actorId null) sans le chercher', async () => {
    await service.onAuditEvent({
      action: 'ZONE_CREATED',
      actorId: null,
      targetType: 'ZONE',
      targetId: 'zone-1',
      description: 'Zone « Keur Massar » créée',
    });

    expect(repo.findActorRole).not.toHaveBeenCalled();
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: null, actorRole: null }),
    );
  });

  it("n'échoue jamais le flux : une erreur d'écriture est avalée", async () => {
    repo.findActorRole.mockResolvedValue('ADMIN');
    repo.create.mockRejectedValue(new Error('base injoignable'));

    await expect(
      service.onAuditEvent({
        action: 'PASSWORD_RESET',
        actorId: 'user-1',
        description: 'Mot de passe réinitialisé par code e-mail',
      }),
    ).resolves.toBeUndefined();
  });

  it('enrichit la page du journal avec les noms des auteurs', async () => {
    const log = {
      id: 'log-1',
      action: 'USER_DEACTIVATED',
      actorId: 'user-1',
      actorRole: 'ADMIN',
      targetType: 'USER',
      targetId: 'user-2',
      description: 'Compte « Awa Diop » désactivé',
      metadata: null,
      createdAt: new Date('2026-12-31T09:00:00Z'),
    };
    repo.findMany.mockResolvedValueOnce([
      [log, { ...log, id: 'log-2', actorId: null }],
      2,
    ]);
    repo.findActorNames.mockResolvedValue([
      { id: 'user-1', firstName: 'Modou', lastName: 'Fall' },
    ]);

    const page = await service.findLogs({
      page: 1,
      limit: 20,
    });

    expect(page.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(page.items[0].actorName).toBe('Modou Fall');
    expect(page.items[1].actorName).toBeNull();
    // Un seul utilisateur inconnu : une seule requête de noms.
    expect(repo.findActorNames).toHaveBeenCalledWith(['user-1']);
  });
});

describe("contrat d'événement", () => {
  it('utilise le nom de contrat partagé avec les services métier', () => {
    expect(AUDIT_EVENT).toBe('audit.log');
  });
});
