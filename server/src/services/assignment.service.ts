import mongoose from 'mongoose';
import Booking from '../models/Booking.model.js';
import User, { IUser } from '../models/User.model.js';
import Reservation from '../models/Reservation.model.js';
import logger from '../utils/logger.js';

interface AppointmentSlot {
  startTime: Date;
  endTime: Date;
  region: string;
}

export function getZonedInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timezone: string
): Date {
  const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second, 0));
  
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  });
  
  const getOffsetMs = (date: Date) => {
    const parts = formatter.formatToParts(date);
    const getVal = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const localTime = Date.UTC(getVal('year'), getVal('month') - 1, getVal('day'), getVal('hour'), getVal('minute'), getVal('second'));
    return localTime - date.getTime();
  };

  const offset = getOffsetMs(utcDate);
  return new Date(utcDate.getTime() - offset + ms);
}

export function getDayBoundsInTimezone(date: Date, timezone: string): { start: Date; end: Date } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const parts = formatter.formatToParts(date);
  const getVal = (type: string) => Number(parts.find((p) => p.type === type)?.value);

  const year = getVal('year');
  const month = getVal('month');
  const day = getVal('day');

  return {
    start: getZonedInstant(year, month, day, 0, 0, 0, 0, timezone),
    end: getZonedInstant(year, month, day, 23, 59, 59, 999, timezone),
  };
}

export function getRegionTravelBuffer(
  regionA: string | mongoose.Types.ObjectId | undefined | null,
  regionB: string | mongoose.Types.ObjectId | undefined | null
): number {
  const rA = regionA ? regionA.toString().trim() : '';
  const rB = regionB ? regionB.toString().trim() : '';
  if (rA === rB) {
    return 20 * 60 * 1000; // 20 minutes in ms
  }
  return 45 * 60 * 1000; // 45 minutes in ms
}

export function checkShiftAvailability(staff: IUser, scheduledAt: Date): boolean {
  if (!staff.shifts || staff.shifts.length === 0) {
    return false;
  }

  const timezone = staff.shifts[0]?.timezone || 'Asia/Karachi';

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(scheduledAt);
  const getVal = (type: string) => Number(parts.find((p) => p.type === type)?.value);

  const year = getVal('year');
  const month = getVal('month');
  const day = getVal('day');
  const hour = getVal('hour');
  const minute = getVal('minute');
  const second = getVal('second');

  const wallClockDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const dayOfWeek = wallClockDate.getUTCDay();

  const shift = staff.shifts.find((s) => s.dayOfWeek === dayOfWeek);
  if (!shift) {
    return false;
  }

  const parseTimeToMinutes = (timeStr: string): number => {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
  };

  const shiftStartMinutes = parseTimeToMinutes(shift.startTime);
  const shiftEndMinutes = parseTimeToMinutes(shift.endTime);

  const bookingStartMinutes = wallClockDate.getUTCHours() * 60 + wallClockDate.getUTCMinutes();
  const bookingEndMinutes = bookingStartMinutes + 30; // 30 mins collection duration

  return bookingStartMinutes >= shiftStartMinutes && bookingEndMinutes <= shiftEndMinutes;
}

export async function checkDynamicTravelConflict(
  staffId: string | mongoose.Types.ObjectId,
  scheduledAt: Date,
  bookingRegion: string,
  excludeReservationId?: string | mongoose.Types.ObjectId,
  excludeBookingId?: string | mongoose.Types.ObjectId,
  session?: mongoose.ClientSession
): Promise<boolean> {
  const staff = await User.findById(staffId).session(session || null);
  if (!staff) return true;
  const timezone = staff.shifts[0]?.timezone || 'Asia/Karachi';
  
  const { start: startOfDay, end: endOfDay } = getDayBoundsInTimezone(scheduledAt, timezone);

  // 1. Fetch other active bookings for the day
  const bookingQuery: any = {
    'homeSampling.assignedStaffId': staffId,
    'homeSampling.scheduledAt': { $gte: startOfDay, $lte: endOfDay },
    status: { $in: ['scheduled', 'sample_collected', 'in_lab', 'report_ready'] },
  };
  if (excludeBookingId) {
    bookingQuery._id = { $ne: excludeBookingId };
  }
  const bookings = session
    ? await Booking.find(bookingQuery).session(session)
    : await Booking.find(bookingQuery);

  // 2. Fetch other active/non-expired reservations for the day
  const reservationQuery: any = {
    staffId,
    status: 'ACTIVE',
    expiresAt: { $gt: new Date() },
    startTime: { $gte: startOfDay, $lte: endOfDay },
  };
  if (excludeReservationId) {
    reservationQuery._id = { $ne: excludeReservationId };
  }
  const reservations = session
    ? await Reservation.find(reservationQuery).session(session)
    : await Reservation.find(reservationQuery);

  // 3. Map both to a unified slot structure
  const slots: AppointmentSlot[] = [
    ...bookings.map((b) => ({
      startTime: b.homeSampling.scheduledAt!,
      endTime: new Date(b.homeSampling.scheduledAt!.getTime() + 30 * 60 * 1000),
      region: b.homeSampling.region!,
    })),
    ...reservations.map((r) => ({
      startTime: r.startTime,
      endTime: r.endTime,
      region: r.regionId,
    })),
  ];

  // Sort unified slots by start time
  slots.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

  const bookingStart = scheduledAt.getTime();
  const bookingEnd = bookingStart + 30 * 60 * 1000; // 30 minutes duration

  for (const slot of slots) {
    const slotStart = slot.startTime.getTime();
    const slotEnd = slot.endTime.getTime();

    // Check if slot is before the proposed one
    if (slotStart <= bookingStart) {
      const travelBuffer = getRegionTravelBuffer(slot.region, bookingRegion);
      const earliestStart = slotEnd + travelBuffer;
      if (bookingStart < earliestStart) {
        return true; // Conflict!
      }
    }

    // Check if slot is after the proposed one
    if (slotStart >= bookingStart) {
      const travelBuffer = getRegionTravelBuffer(bookingRegion, slot.region);
      const earliestStartAfter = bookingEnd + travelBuffer;
      if (slotStart < earliestStartAfter) {
        return true; // Conflict!
      }
    }
  }

  return false;
}

export const AssignmentService = {
  /**
   * Evaluates all technicians for a slot and returns a ranked list.
   * Ranking is primarily based on lowest workload (bookings count).
   */
  async findEligibleTechnicians(
    regionId: string,
    scheduledAt: Date,
    excludeReservationId?: string,
    excludeBookingId?: string,
    session?: mongoose.ClientSession
  ): Promise<Array<{ staff: IUser; workload: number }>> {
    const staffMembers = await User.find({
      role: 'staff',
      isActive: true,
      assignedRegions: regionId,
    }).session(session || null);

    logger.debug(`[AssignmentService] Found ${staffMembers.length} active staff for region ${regionId}`);

    const candidates: Array<{ staff: IUser; workload: number }> = [];

    for (const staff of staffMembers) {
      const timezone = staff.shifts[0]?.timezone || 'Asia/Karachi';

      // 1. Shift check
      const shiftOk = checkShiftAvailability(staff, scheduledAt);
      if (!shiftOk) {
        logger.debug(`[AssignmentService] Staff ${staff.name} failed shift check.`);
        continue;
      }

      // 2. Dynamic Travel Buffer check (fully covers precise travel buffers and time overlap for bookings/reservations)
      const travelConflict = await checkDynamicTravelConflict(
        staff._id,
        scheduledAt,
        regionId,
        excludeReservationId,
        excludeBookingId,
        session
      );
      if (travelConflict) {
        logger.debug(`[AssignmentService] Staff ${staff.name} has travel conflict.`);
        continue;
      }

      // 4. Workload calculation (bookings count for the day)
      const { start: startOfDay, end: endOfDay } = getDayBoundsInTimezone(scheduledAt, timezone);
      const workloadQuery: any = {
        'homeSampling.assignedStaffId': staff._id,
        'homeSampling.scheduledAt': { $gte: startOfDay, $lte: endOfDay },
        status: { $in: ['scheduled', 'sample_collected', 'in_lab', 'report_ready'] },
      };
      if (excludeBookingId) {
        workloadQuery._id = { $ne: excludeBookingId };
      }
      const workload = session
        ? await Booking.countDocuments(workloadQuery).session(session)
        : await Booking.countDocuments(workloadQuery);

      candidates.push({ staff, workload });
    }

    // Sort by workload (fairness: lowest workload first)
    candidates.sort((a, b) => a.workload - b.workload);
    return candidates;
  },

  async findBestTechnician(
    regionId: string,
    scheduledAt: Date,
    excludeReservationId?: string,
    excludeBookingId?: string,
    session?: mongoose.ClientSession
  ): Promise<IUser | null> {
    const candidates = await this.findEligibleTechnicians(
      regionId,
      scheduledAt,
      excludeReservationId,
      excludeBookingId,
      session
    );
    return candidates.length > 0 ? candidates[0].staff : null;
  },
};
