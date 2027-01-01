import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackingService } from './tracking.service.js';

const delivery = {
  courierId: 'c1',
  status: 'IN_TRANSIT',
  cashPayer: 'RECIPIENT',
  price: 1500,
};
const deliveries = {
  findDetails: vi.fn(),
  findCode: vi.fn(),
  useCodeAttempt: vi.fn(),
  changeStatus: vi.fn(),
};
const couriers = { findByUserId: vi.fn() };
const config = { getOrThrow: () => 20 };
const events = { emit: vi.fn() };
const toursRepository = {
  findForCourier: vi.fn(),
  pickupAllStops: vi.fn(),
  syncStatus: vi.fn(),
};
const tours = { syncTourProgress: vi.fn() };
const service = new TrackingService(
  deliveries as never,
  couriers as never,
  toursRepository as never,
  tours as never,
  config as never,
  events as never,
);
const deliver = (data: object) =>
  service.courierUpdate('u1', 'd1', 'DELIVERED', data);

describe('TrackingService', () => {
  beforeEach(() => {
    tours.syncTourProgress.mockResolvedValue(null);
    vi.clearAllMocks();
    couriers.findByUserId.mockResolvedValue({ id: 'c1', status: 'APPROVED' });
    deliveries.findDetails.mockResolvedValue(delivery);
    deliveries.findCode.mockResolvedValue({ deliveryCode: '1234' });
    deliveries.useCodeAttempt.mockResolvedValue(true);
  });

  it("refuse le livreur d'une autre mission", async () => {
    couriers.findByUserId.mockResolvedValue({ id: 'c2', status: 'APPROVED' });
    await expect(
      deliver({ code: '1234', cashCollected: true }),
    ).rejects.toThrow('introuvable');
  });

  it("exige l'encaissement", async () => {
    await expect(deliver({ code: '1234' })).rejects.toThrow('encaissement');
  });

  it('refuse un mauvais code', async () => {
    await expect(
      deliver({ code: '0000', cashCollected: true }),
    ).rejects.toThrow('Code incorrect');
    expect(deliveries.changeStatus).not.toHaveBeenCalled();
  });

  it('clôture avec le bon code', async () => {
    await deliver({ code: '1234', cashCollected: true });
    expect(deliveries.changeStatus).toHaveBeenCalled();
  });

  it("refuse une reprise en transit si le colis n'a pas été collecté", async () => {
    deliveries.findDetails.mockResolvedValue({
      ...delivery,
      status: 'INCIDENT',
      pickedUpAt: null,
    });
    await expect(
      service.adminUpdate('a1', 'd1', 'IN_TRANSIT', 'ok'),
    ).rejects.toThrow('collecté');
  });

  it("refuse que l'administrateur attribue hors incident", async () => {
    deliveries.findDetails.mockResolvedValue({
      ...delivery,
      status: 'CONFIRMED',
    });
    await expect(
      service.adminUpdate('a1', 'd1', 'ASSIGNED', 'ok'),
    ).rejects.toThrow('proposition');
  });
});
