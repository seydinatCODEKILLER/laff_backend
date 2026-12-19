import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { DeliveriesService } from './deliveries.service.js';

const deliveries = { findByKey: vi.fn(), create: vi.fn() };
const shops = { findAccessible: vi.fn() };
const points = { findOne: vi.fn() };
const pricing = { quote: vi.fn() };
const events = { emit: vi.fn() };

const service = new DeliveriesService(
  deliveries as never,
  shops as never,
  points as never,
  pricing as never,
  events as never,
);

describe('DeliveriesService (idempotence)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shops.findAccessible.mockResolvedValue({ status: 'APPROVED' });
  });

  it('renvoie la livraison déjà créée lors d’un retry', async () => {
    const existing = { id: 'd1', reference: 'LAF-ABC123' };
    deliveries.findByKey.mockResolvedValue(existing);

    const result = await service.create(
      'shop-1',
      'user-1',
      { pickupPointId: 'p1' } as never,
      'key-1',
    );

    expect(result).toBe(existing);
    expect(deliveries.create).not.toHaveBeenCalled();
  });

  it('refuse une boutique non validée avant tout contrôle de clé', async () => {
    shops.findAccessible.mockResolvedValue({ status: 'PENDING' });

    await expect(
      service.create('shop-1', 'user-1', {} as never, 'key-1'),
    ).rejects.toThrow(ForbiddenException);
    expect(deliveries.findByKey).not.toHaveBeenCalled();
  });
});
