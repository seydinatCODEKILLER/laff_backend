import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service.js';
import type { DeliveryEmailData } from './templates.js';

const delivery: DeliveryEmailData = {
  shopId: 'shop-1',
  reference: 'LAF-TEST1234',
  status: 'CONFIRMED',
  mode: 'STANDARD',
  price: 2000,
  scheduledDate: null,
  slot: null,
  pickupAddress: 'Rue 12, Marché HLM',
  pickupLatitude: 14.72,
  pickupLongitude: -17.46,
  dropoffAddress: 'Point E, Dakar',
  recipientName: 'Fatou Ndiaye',
  recipientPhone: '+221771112233',
  courierEarning: null,
  deliveredAt: null,
  createdAt: new Date('2026-12-16T10:00:00Z'),
  shop: { name: 'Boutique Awa' },
  courier: { id: 'courier-1', companyId: null },
  fromZone: { name: 'HLM' },
  toZone: { name: 'Point E' },
  history: [{ note: 'Client absent', status: 'INCIDENT' }],
};

const mail = { send: vi.fn() };
const repo = {
  findDelivery: vi.fn(),
  shopEmails: vi.fn(),
  adminEmails: vi.fn(),
  courierEmail: vi.fn(),
  companyManagerEmail: vi.fn(),
  findProposal: vi.fn(),
};

const service = new NotificationsService(mail as never, repo as never);

describe('NotificationsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('alerte les admins quand une livraison confirmée est à attribuer', async () => {
    repo.findDelivery.mockResolvedValue(delivery);
    repo.adminEmails.mockResolvedValue([{ email: 'admin@laff.sn' }]);

    await service.onDeliveryConfirmed({ deliveryId: 'd1' });

    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0][0]).toBe('admin@laff.sn');
    expect(mail.send.mock.calls[0][1]).toContain('LAF-TEST1234');
  });

  it('informe le livreur ciblé par une proposition', async () => {
    repo.findProposal.mockResolvedValue({
      id: 'p1',
      status: 'PENDING',
      expiresAt: new Date('2026-12-16T11:30:00Z'),
      courierId: 'courier-1',
      companyId: null,
      deliveryId: 'd1',
    });
    repo.findDelivery.mockResolvedValue(delivery);
    repo.courierEmail.mockResolvedValue({
      user: { email: 'livreur@laff.sn' },
    });

    await service.onProposalCreated({ proposalId: 'p1' });

    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0][0]).toBe('livreur@laff.sn');
    expect(mail.send.mock.calls[0][1]).toContain('réponse avant');
  });

  it("n'envoie rien pour une proposition déjà traitée", async () => {
    repo.findProposal.mockResolvedValue({
      id: 'p1',
      status: 'ACCEPTED',
      courierId: 'courier-1',
      companyId: null,
      deliveryId: 'd1',
    });

    await service.onProposalCreated({ proposalId: 'p1' });

    expect(mail.send).not.toHaveBeenCalled();
  });

  it('avertit livreur et entreprise quand une mission assignée est annulée', async () => {
    repo.findDelivery.mockResolvedValue({
      ...delivery,
      courier: { id: 'courier-1', companyId: 'company-1' },
    });
    repo.courierEmail.mockResolvedValue({
      user: { email: 'livreur@laff.sn' },
    });
    repo.companyManagerEmail.mockResolvedValue({
      manager: { email: 'gerant@laff.sn' },
    });

    await service.onDeliveryCancelled({ deliveryId: 'd1' });

    expect(mail.send).toHaveBeenCalledTimes(2);
  });

  it("n'envoie rien si aucun livreur n'était mobilisé", async () => {
    repo.findDelivery.mockResolvedValue({ ...delivery, courier: null });

    await service.onDeliveryCancelled({ deliveryId: 'd1' });

    expect(mail.send).not.toHaveBeenCalled();
  });

  it('prévient la boutique et les admins lors d’un incident', async () => {
    repo.findDelivery.mockResolvedValue(delivery);
    repo.adminEmails.mockResolvedValue([{ email: 'admin@laff.sn' }]);
    repo.shopEmails.mockResolvedValue([{ email: 'awa@laff.sn' }]);

    await service.onDeliveryIncident({ deliveryId: 'd1' });

    expect(mail.send).toHaveBeenCalledTimes(2);
  });

  it("n'échoue jamais le flux : une erreur d’e-mail est avalée", async () => {
    repo.findDelivery.mockRejectedValue(new Error('base injoignable'));
    await expect(
      service.onDeliveryConfirmed({ deliveryId: 'd1' }),
    ).resolves.toBeUndefined();
    expect(mail.send).not.toHaveBeenCalled();
  });
});
