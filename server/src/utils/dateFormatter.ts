import mongoose from 'mongoose';
import User from '../models/User.model.js';

/**
 * Resolves the appropriate timezone for a given staff technician or fallback to the region's assigned phlebotomist.
 */
export const resolveTimezone = async (
  staffId?: string | mongoose.Types.ObjectId | null,
  regionId?: string
): Promise<string> => {
  if (staffId) {
    const staff = await User.findById(staffId);
    if (staff?.shifts?.[0]?.timezone) {
      return staff.shifts[0].timezone;
    }
  }

  if (regionId) {
    const staffForRegion = await User.findOne({
      role: 'staff',
      isActive: true,
      assignedRegions: regionId,
    });
    if (staffForRegion?.shifts?.[0]?.timezone) {
      return staffForRegion.shifts[0].timezone;
    }
  }

  return 'Asia/Karachi'; // default fallback timezone
};

/**
 * Formats a Date object into a premium localized string representation, e.g., "Monday, August 17 at 9:00 AM".
 */
export const formatZonedDate = (date: Date, timezone: string): string => {
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone,
  };

  const formatter = new Intl.DateTimeFormat('en-US', options);
  const parts = formatter.formatToParts(date);

  const weekday = parts.find(p => p.type === 'weekday')?.value || '';
  const month = parts.find(p => p.type === 'month')?.value || '';
  const day = parts.find(p => p.type === 'day')?.value || '';
  const hour = parts.find(p => p.type === 'hour')?.value || '';
  const minute = parts.find(p => p.type === 'minute')?.value || '';
  const dayPeriod = parts.find(p => p.type === 'dayPeriod')?.value || '';

  return `${weekday}, ${month} ${day} at ${hour}:${minute} ${dayPeriod}`;
};
export default {
  resolveTimezone,
  formatZonedDate,
};
