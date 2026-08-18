import { AssignmentService, getZonedInstant } from './assignment.service.js';
import User from '../models/User.model.js';
import redisClient from '../config/redis.js';
import logger from '../utils/logger.js';

/** Cache TTL for available slot results — 5 minutes */
const SLOTS_TTL_SECONDS = 300;

/**
 * Surgically invalidates the slot availability cache for a specific region + date.
 * Fires-and-forgets safe: all errors are caught and logged, never thrown.
 * @param regionId - MongoDB ObjectId string of the region
 * @param date     - The Date representing the appointment day (only the date portion is used)
 */
export async function invalidateSlotCache(regionId: string, date: Date): Promise<void> {
  const dateStr = date.toISOString().slice(0, 10); // YYYY-MM-DD
  const key = `slots:available:${regionId}:${dateStr}`;
  try {
    await redisClient.del(key);
    logger.debug(`[SlotCache] Invalidated key: ${key}`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(`[SlotCache] Failed to invalidate key ${key} (non-fatal):`, message);
  }
}

export const AvailabilityService = {
  /**
   * Computes available 30-minute slots for a given region and date.
   * A slot is available if there is at least one eligible phlebotomist.
   * Results are cached in Redis for SLOTS_TTL_SECONDS to reduce DB load.
   * @param regionId - The ID of the home sampling region
   * @param dateStr - The date in YYYY-MM-DD format
   */
  async computeAvailableSlots(regionId: string, dateStr: string): Promise<string[]> {
    const cacheKey = `slots:available:${regionId}:${dateStr}`;

    // 1. Try cache first (cache-aside / lazy-load pattern)
    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        logger.debug(`[AvailabilityService] Cache HIT for ${cacheKey}`);
        return JSON.parse(cached) as string[];
      }
      logger.debug(`[AvailabilityService] Cache MISS for ${cacheKey}`);
    } catch (err: unknown) {
      // Fail-open: Redis error must never block the availability response
      const message = err instanceof Error ? err.message : String(err);
      logger.warn('[AvailabilityService] Redis read failed, falling through to DB:', message);
    }

    // 2. DB computation (original logic — unchanged)
    const timeSlots = [
      '08:00', '08:30', '09:00', '09:30',
      '10:00', '10:30', '11:00', '11:30',
      '12:00', '12:30', '13:00', '13:30',
      '14:00', '14:30', '15:00', '15:30',
      '16:00', '16:30',
    ];

    const [year, month, day] = dateStr.split('-').map(Number);
    const availableSlots: string[] = [];

    // Resolve timezone from region's assigned phlebotomist
    const staff = await User.findOne({ role: 'staff', isActive: true, assignedRegions: regionId });
    const timezone = staff?.shifts?.[0]?.timezone || 'Asia/Karachi';

    // Evaluate phlebotomist availability for each potential slot
    for (const slot of timeSlots) {
      const [hour, minute] = slot.split(':').map(Number);
      const scheduledAt = getZonedInstant(year, month, day, hour, minute, 0, 0, timezone);

      // Skip past slots (plus a 60 minutes lead time buffer for preparation)
      const now = new Date();
      if (scheduledAt.getTime() <= now.getTime() + 60 * 60 * 1000) {
        continue;
      }

      const assignedStaff = await AssignmentService.findBestTechnician(regionId, scheduledAt);
      if (assignedStaff) {
        availableSlots.push(slot);
      }
    }

    // 3. Write result to cache (non-blocking on error)
    try {
      await redisClient.setex(cacheKey, SLOTS_TTL_SECONDS, JSON.stringify(availableSlots));
      logger.debug(`[AvailabilityService] Cached ${availableSlots.length} slots for ${cacheKey} (TTL: ${SLOTS_TTL_SECONDS}s)`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn('[AvailabilityService] Redis write failed (non-fatal):', message);
    }

    return availableSlots;
  },
};
