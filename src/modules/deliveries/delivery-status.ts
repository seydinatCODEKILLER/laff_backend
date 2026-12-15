import { DeliveryStatus } from '../../generated/prisma/client.js';

const TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  NEW: ['PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED'],
  PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['PICKED_UP', 'CONFIRMED', 'CANCELLED', 'INCIDENT'],
  PICKED_UP: ['IN_TRANSIT', 'INCIDENT'],
  IN_TRANSIT: ['DELIVERED', 'INCIDENT'],
  INCIDENT: ['IN_TRANSIT', 'ASSIGNED', 'CONFIRMED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const canTransition = (from: DeliveryStatus, to: DeliveryStatus) =>
  TRANSITIONS[from].includes(to);
