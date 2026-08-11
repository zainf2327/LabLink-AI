import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from '../app.js';
import User from '../models/User.model.js';
import Region from '../models/Region.model.js';
import Test from '../models/Test.model.js';
import Reservation from '../models/Reservation.model.js';
import Booking from '../models/Booking.model.js';

describe('Reservation and JIT Booking Integration Tests', () => {
  let patientToken: string;
  let patientUser: any;
  let staffUser: any;
  let regionDoc: any;
  let testDoc: any;

  beforeAll(async () => {
    // 1. Create a patient
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash('password123', salt);
    patientUser = await User.create({
      name: 'Test Patient',
      email: 'patient@lablink.com',
      passwordHash,
      phone: '+1234567890',
      role: 'patient',
      isVerified: true,
      isActive: true,
      walletBalance: 100,
    });

    // Log in patient
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'patient@lablink.com', password: 'password123' });
    patientToken = loginRes.body.accessToken;

    // 2. Create a region
    regionDoc = await Region.create({
      _id: 'reg_reserv_test',
      name: 'Reservation Test Region',
      city: 'Islamabad',
      country: 'Pakistan',
      isActive: true,
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];
    const [year, month, day] = dateStr.split('-').map(Number);
    const tomorrowDayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

    // 3. Create a phlebotomist staff member with shift
    staffUser = await User.create({
      name: 'Phlebotomist John',
      email: 'john@lablink.com',
      passwordHash,
      phone: '+1234567891',
      role: 'staff',
      isVerified: true,
      isActive: true,
      assignedRegions: [regionDoc._id],
      shifts: [
        {
          dayOfWeek: tomorrowDayOfWeek,
          startTime: '08:00',
          endTime: '17:00',
          timezone: 'Asia/Karachi',
        }
      ]
    });

    // 4. Create a test category and test
    const TestCategory = (await import('../models/TestCategory.model.js')).default;
    const cat = await TestCategory.create({ name: 'General Blood' });
    testDoc = await Test.create({
      name: 'Complete Blood Count',
      description: 'CBC test description',
      type: 'lab',
      categoryId: cat._id,
      price: 50,
      isHomeCollectionAvailable: true,
      duration: '24 hours',
    });
  });

  it('should list available slots from AvailabilityService and then reserve it', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    // 1. Query available slots (GET)
    const slotsRes = await request(app)
      .get(`/api/v1/reservations/available-slots?regionId=${regionDoc._id}&date=${dateStr}`);

    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.success).toBe(true);
    expect(slotsRes.body.data.length).toBeGreaterThan(0);
    expect(slotsRes.body.data).toContain('09:00');

    // 2. Reserve "09:00" slot (POST)
    const reserveRes = await request(app)
      .post('/api/v1/reservations/reserve')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        region: regionDoc._id,
        streetAddress: '123 Test Street',
        city: 'Islamabad',
        country: 'Pakistan',
        scheduledAt: `${dateStr}T09:00:00`,
        tests: [testDoc._id.toString()],
      });

    expect(reserveRes.status).toBe(201);
    expect(reserveRes.body.success).toBe(true);
    expect(reserveRes.body.data.status).toBe('ACTIVE');
    expect(reserveRes.body.data.staffId).toBe(staffUser._id.toString());

    const reservationId = reserveRes.body.data._id;

    // 3. Query available slots again. "09:00" slot should now be gone because phlebotomist is booked!
    const slotsResAfter = await request(app)
      .get(`/api/v1/reservations/available-slots?regionId=${regionDoc._id}&date=${dateStr}`);

    expect(slotsResAfter.body.data).not.toContain('09:00');

    // 4. Try to reserve the exact same slot. Should fail with locking conflict (409)
    const reserveResConflict = await request(app)
      .post('/api/v1/reservations/reserve')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        region: regionDoc._id,
        streetAddress: '123 Test Street',
        city: 'Islamabad',
        country: 'Pakistan',
        scheduledAt: `${dateStr}T09:00:00`,
        tests: [testDoc._id.toString()],
      });

    expect(reserveResConflict.status).toBe(409);
    expect(reserveResConflict.body.success).toBe(false);
  });

  it('should apply region travel buffers correctly (same region vs different region)', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    // 1. Create a second region
    const otherRegion = await Region.create({
      _id: 'reg_reserv_other',
      name: 'Other Region',
      city: 'Islamabad',
      country: 'Pakistan',
      isActive: true,
    });

    // Make our phlebotomist cover both regions
    await User.findByIdAndUpdate(staffUser._id, {
      $addToSet: { assignedRegions: otherRegion._id }
    });

    // Create an existing booking at 11:00 AM Pakistan Standard Time (UTC+5) for reg_reserv_test
    const testBooking = await Booking.create({
      patientId: patientUser._id,
      status: 'scheduled',
      totalAmount: 50,
      discountAmount: 0,
      finalAmount: 50,
      walletAmountUsed: 0,
      tests: [{
        testId: testDoc._id,
        name: testDoc.name,
        price: testDoc.price
      }],
      homeSampling: {
        requested: true,
        address: '123 Test Street',
        scheduledAt: new Date(`${dateStr}T11:00:00+05:00`),
        assignedStaffId: staffUser._id,
        region: regionDoc._id
      }
    });

    // Case A: Same region (reg_reserv_test). Buffer is 20 minutes.
    // - 10:00 AM slot: AVAILABLE (ends at 10:30, gap is 30 mins)
    // - 10:30 AM slot: BLOCKED (ends at 11:00, gap is 0 mins)
    // - 11:00 AM slot: BLOCKED (exact overlap)
    // - 11:30 AM slot: BLOCKED (starts at 11:30, gap is 0 mins)
    // - 12:00 PM slot: AVAILABLE (starts at 12:00, gap is 30 mins)
    const slotsSameRes = await request(app)
      .get(`/api/v1/reservations/available-slots?regionId=${regionDoc._id}&date=${dateStr}`);

    expect(slotsSameRes.status).toBe(200);
    const slotsSame = slotsSameRes.body.data;
    expect(slotsSame).toContain('10:00');
    expect(slotsSame).toContain('12:00');
    expect(slotsSame).not.toContain('10:30');
    expect(slotsSame).not.toContain('11:00');
    expect(slotsSame).not.toContain('11:30');

    // Case B: Different region (reg_reserv_other). Buffer is 45 minutes.
    // - 10:00 AM slot: BLOCKED (ends at 10:30, gap 30 mins is < 45 mins)
    // - 12:00 PM slot: BLOCKED (starts at 12:00, gap 30 mins is < 45 mins)
    const slotsDiffRes = await request(app)
      .get(`/api/v1/reservations/available-slots?regionId=${otherRegion._id}&date=${dateStr}`);

    expect(slotsDiffRes.status).toBe(200);
    const slotsDiff = slotsDiffRes.body.data;
    expect(slotsDiff).not.toContain('10:00');
    expect(slotsDiff).not.toContain('10:30');
    expect(slotsDiff).not.toContain('11:00');
    expect(slotsDiff).not.toContain('11:30');
    expect(slotsDiff).not.toContain('12:00');

    // Cleanup
    await Booking.deleteOne({ _id: testBooking._id });
    await Region.deleteOne({ _id: otherRegion._id });
  });
});
