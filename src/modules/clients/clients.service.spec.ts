import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientsService } from './clients.service.js';

const clients = {
  findPhone: vi.fn(),
  findDeliveries: vi.fn(),
  findDelivery: vi.fn(),
  updateSlot: vi.fn(),
};

const service = new ClientsService(clients as never);

const MY_PHONE = '+221771234567';

const economyDelivery = {
  id: 'd1',
  reference: 'LAF-TEST1234',
  status: 'CONFIRMED',
  mode: 'ECONOMY',
  scheduledDate: new Date('2026-12-17T00:00:00Z'),
  slot: 'MORNING',
};

const tomorrow = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

describe('ClientsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clients.findPhone.mockResolvedValue({ phone: MY_PHONE });
  });

  describe('findAll', () => {
    it('liste les livraisons adressées au numéro du compte', async () => {
      clients.findDeliveries.mockResolvedValue([[economyDelivery], 1]);

      const result = await service.findAll('u1', { page: 1, limit: 10 });

      expect(clients.findDeliveries).toHaveBeenCalledWith(
        MY_PHONE,
        undefined,
        1,
        10,
      );
      expect(result.items).toEqual([economyDelivery]);
      expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
    });

    it('transmet le filtre de statut', async () => {
      clients.findDeliveries.mockResolvedValue([[], 0]);

      await service.findAll('u1', { page: 1, limit: 10, status: 'DELIVERED' });

      expect(clients.findDeliveries).toHaveBeenCalledWith(
        MY_PHONE,
        'DELIVERED',
        1,
        10,
      );
    });

    it('refuse un compte disparu (404, jamais de fuite)', async () => {
      clients.findPhone.mockResolvedValue(null);

      await expect(
        service.findAll('u1', { page: 1, limit: 10 }),
      ).rejects.toThrow('Compte introuvable');
    });
  });

  describe('findOne', () => {
    it('renvoie le détail quand la livraison est adressée au numéro', async () => {
      clients.findDelivery.mockResolvedValue(economyDelivery);

      const result = await service.findOne('u1', 'd1');

      expect(clients.findDelivery).toHaveBeenCalledWith('d1', MY_PHONE);
      expect(result).toEqual(economyDelivery);
    });

    it('renvoie 404 pour une livraison adressée à un autre numéro', async () => {
      clients.findDelivery.mockResolvedValue(null);

      await expect(service.findOne('u1', 'd1')).rejects.toThrow('introuvable');
    });
  });

  describe('changeSlot', () => {
    it('refuse le changement de créneau sur une livraison classique', async () => {
      clients.findDelivery.mockResolvedValue({
        ...economyDelivery,
        mode: 'STANDARD',
      });
      await expect(
        service.changeSlot('u1', 'd1', {
          scheduledDate: tomorrow(),
          slot: 'MORNING',
        }),
      ).rejects.toThrow('planifiée');
      expect(clients.updateSlot).not.toHaveBeenCalled();
    });

    it('refuse le changement après attribution du livreur', async () => {
      clients.findDelivery.mockResolvedValue({
        ...economyDelivery,
        status: 'ASSIGNED',
      });
      await expect(
        service.changeSlot('u1', 'd1', {
          scheduledDate: tomorrow(),
          slot: 'MORNING',
        }),
      ).rejects.toThrow('attribution');
      expect(clients.updateSlot).not.toHaveBeenCalled();
    });

    it('refuse un créneau déjà passé', async () => {
      clients.findDelivery.mockResolvedValue(economyDelivery);
      const hier = new Date();
      hier.setUTCDate(hier.getUTCDate() - 1);
      await expect(
        service.changeSlot('u1', 'd1', {
          scheduledDate: hier.toISOString().slice(0, 10),
          slot: 'MORNING',
        }),
      ).rejects.toThrow('passé');
      expect(clients.updateSlot).not.toHaveBeenCalled();
    });

    it('accepte un nouveau créneau futur avant attribution', async () => {
      clients.findDelivery.mockResolvedValue(economyDelivery);
      clients.updateSlot.mockResolvedValue({
        reference: 'LAF-TEST1234',
        slot: 'EVENING',
      });

      const result = await service.changeSlot('u1', 'd1', {
        scheduledDate: tomorrow(),
        slot: 'EVENING',
      });

      expect(result.slot).toBe('EVENING');
      expect(clients.updateSlot).toHaveBeenCalledWith(
        'd1',
        expect.any(Date),
        'EVENING',
      );
    });

    it("renvoie 404 pour une livraison qui n'est pas la sienne", async () => {
      clients.findDelivery.mockResolvedValue(null);
      await expect(
        service.changeSlot('u1', 'd1', {
          scheduledDate: tomorrow(),
          slot: 'MORNING',
        }),
      ).rejects.toThrow('introuvable');
      expect(clients.updateSlot).not.toHaveBeenCalled();
    });
  });
});
