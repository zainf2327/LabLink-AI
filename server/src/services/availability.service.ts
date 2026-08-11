import { AssignmentService, getZonedInstant } from './assignment.service.js';
import User from '../models/User.model.js';

export const AvailabilityService = {
  /**
   * Computes available 30-minute slots for a given region and date.
   * A slot is available if there is at least one eligible phlebotomist.
   * @param regionId - The ID of the home sampling region
   * @param dateStr - The date in YYYY-MM-DD format
   */
  async computeAvailableSlots(regionId: string, dateStr: string): Promise<string[]> {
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

    return availableSlots;
  },
};
