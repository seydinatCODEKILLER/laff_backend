import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecipientTrackingService } from './recipient-tracking.service.js';

const deliveries = {
  findByTrackingToken: vi.fn(),
  updateSlotByToken: vi.fn(),
};

const service = new RecipientTrackingService(deliveries as never);

const tomorrow = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const economyDelivery = {
  id: 'd1',
  reference: 'LAF-TEST1234',
  status: 'CONFIRMED',
  mode: 'ECONOMY',
  scheduledDate: new Date('2026-12-17T00:00:00Z'),
  slot: 'MORNING',
};

describe('RecipientTrackingService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renvoie 404 pour un jeton inconnu', async () => {
    deliveries.findByTrackingToken.mockResolvedValue(null);
    await expect(service.findByToken('inconnu')).rejects.toThrow('introuvable');
  });

  it('refuse le changement de créneau sur une livraison classique', async () => {
    deliveries.findByTrackingToken.mockResolvedValue({
      ...economyDelivery,
      mode: 'STANDARD',
    });
    await expect(
      service.changeSlot('tok', { scheduledDate: tomorrow(), slot: 'MORNING' }),
    ).rejects.toThrow('planifiée');
    expect(deliveries.updateSlotByToken).not.toHaveBeenCalled();
  });

  it('refuse le changement après attribution du livreur', async () => {
    deliveries.findByTrackingToken.mockResolvedValue({
      ...economyDelivery,
      status: 'ASSIGNED',
    });
    await expect(
      service.changeSlot('tok', { scheduledDate: tomorrow(), slot: 'MORNING' }),
    ).rejects.toThrow('attribution');
    expect(deliveries.updateSlotByToken).not.toHaveBeenCalled();
  });

  it('refuse un créneau déjà passé', async () => {
    deliveries.findByTrackingToken.mockResolvedValue(economyDelivery);
    const hier = new Date();
    hier.setUTCDate(hier.getUTCDate() - 1);
    await expect(
      service.changeSlot('tok', {
        scheduledDate: hier.toISOString().slice(0, 10),
        slot: 'MORNING',
      }),
    ).rejects.toThrow('passé');
    expect(deliveries.updateSlotByToken).not.toHaveBeenCalled();
  });

  it('accepte un nouveau créneau futur avant attribution', async () => {
    deliveries.findByTrackingToken.mockResolvedValue(economyDelivery);
    deliveries.updateSlotByToken.mockResolvedValue({
      reference: 'LAF-TEST1234',
      slot: 'EVENING',
    });

    const result = await service.changeSlot('tok', {
      scheduledDate: tomorrow(),
      slot: 'EVENING',
    });

    expect(result.slot).toBe('EVENING');
    expect(deliveries.updateSlotByToken).toHaveBeenCalledWith(
      'tok',
      expect.any(Date),
      'EVENING',
    );
  });
});
