// Configuration
const BOOKING_HOLD_SECONDS = Number(process.env.BOOKING_HOLD_SECONDS ?? 600); // ten minutes

// Simple in-memory hold store
const holds = new Map();
let nextHoldId = 1;

// -----------------------------------------------------------------------------
// SeatLedger: tracks free seats per departure
// -----------------------------------------------------------------------------
class SeatLedger {
  constructor(initialSeats = {}) {
    // initialSeats: { departureId: freeSeatCount }
    this.seats = new Map(Object.entries(initialSeats));
  }

  getFreeSeats(departureId) {
    return this.seats.get(departureId) ?? 0;
  }

  reserveSeats(departureId, count) {
    const free = this.getFreeSeats(departureId);
    if (free < count) throw new Error('Not enough seats');
    this.seats.set(departureId, free - count);
  }

  releaseSeats(departureId, count) {
    const free = this.getFreeSeats(departureId);
    this.seats.set(departureId, free + count);
  }
}

// -----------------------------------------------------------------------------
// calculatePrice: adds 15% weekend surcharge
// -----------------------------------------------------------------------------
export function calculatePrice(tour, passengerCount, date) {
  const base = tour.basePrice * passengerCount;
  const day = date.getDay(); // 0 = Sunday, 6 = Saturday
  const isWeekend = day === 0 || day === 6;
  const surcharge = isWeekend ? 0.15 * base : 0;
  return base + surcharge;
}

// -----------------------------------------------------------------------------
// applyGroupDiscount: 10% off for 8+ passengers
// -----------------------------------------------------------------------------
export function applyGroupDiscount(total, passengerCount) {
  return passengerCount >= 8 ? total * 0.9 : total;
}

// -----------------------------------------------------------------------------
// holdSeats: reserves seats for a limited time
// -----------------------------------------------------------------------------
export function holdSeats(departureId, count, ledger) {
  ledger.reserveSeats(departureId, count);
  const expiresAt = Date.now() + BOOKING_HOLD_SECONDS * 1000;
  const holdId = nextHoldId++;
  const hold = { holdId, departureId, count, expiresAt };
  holds.set(holdId, hold);
  return hold;
}

// -----------------------------------------------------------------------------
// releaseExpiredHolds: frees holds whose time is over
// -----------------------------------------------------------------------------
export function releaseExpiredHolds(ledger) {
  const now = Date.now();
  for (const [holdId, hold] of holds.entries()) {
    if (hold.expiresAt <= now) {
      ledger.releaseSeats(hold.departureId, hold.count);
      holds.delete(holdId);
    }
  }
}

// -----------------------------------------------------------------------------
// cancelBooking: calculates refund based on time to departure
// -----------------------------------------------------------------------------
export function cancelBooking(booking, currentTime) {
  const departure = booking.departureDate;
  const diffMs = departure - currentTime;
  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours > 48) return booking.totalPrice;          // full refund
  if (diffHours > 6) return booking.totalPrice / 2;       // half refund
  return 0;                                               // no refund
}

// -----------------------------------------------------------------------------
// formatReceipt: returns a printable multi-line receipt
// -----------------------------------------------------------------------------
export function formatReceipt(booking) {
  const lines = [];
  lines.push('--- Harborlight Tours Receipt ---');
  lines.push(`Booking ID: ${booking.id}`);
  lines.push(`Customer: ${booking.customerName}`);
  lines.push(`Departure: ${booking.departureDate.toISOString()}`);
  lines.push(`Seats: ${booking.seats}`);
  lines.push(`Total Paid: $${booking.totalPrice.toFixed(2)}`);
  lines.push('Thank you for choosing Harborlight Tours!');
  return lines.join('\n');
}

// -----------------------------------------------------------------------------
// retryWithBackoff: retries async task with exponential backoff
// -----------------------------------------------------------------------------
export async function retryWithBackoff(task, attempts) {
  let delay = 200; // milliseconds
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await task();
    } catch (e) {
      lastError = e;
      if (i < attempts - 1) await new Promise(r => setTimeout(r, delay));
      delay *= 2;
    }
  }
  throw lastError;
}
