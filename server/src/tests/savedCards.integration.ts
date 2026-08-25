import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../app.js';
import User from '../models/User.model.js';

describe('Saved Cards & Payment Methods Integration Tests', () => {
  let patientToken: string;
  let patientUser: any;

  beforeAll(async () => {
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash('password123', salt);

    const email = `patient_cards_${Date.now()}@test.com`;
    patientUser = await User.create({
      name: 'Card Test Patient',
      email,
      passwordHash,
      phone: '+923009998877',
      role: 'patient',
      isVerified: true,
      isActive: true,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'password123' });

    patientToken = loginRes.body.accessToken;
  });

  it('should create a Stripe SetupIntent for adding a card', async () => {
    const res = await request(app)
      .post('/api/v1/payments/setup-intent')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.clientSecret).toBe('seti_dummy_secret');

    // Verify user now has stripeCustomerId saved
    const updatedUser = await User.findById(patientUser._id);
    expect(updatedUser?.stripeCustomerId).toBe('cus_dummy_id');
  });

  it('should list saved cards for the patient', async () => {
    const res = await request(app)
      .get('/api/v1/payments/methods')
      .set('Authorization', `Bearer ${patientToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.cards)).toBe(true);
    expect(res.body.data.cards.length).toBeGreaterThan(0);
    expect(res.body.data.cards[0]).toMatchObject({
      id: 'pm_card_visa',
      brand: 'visa',
      last4: '4242',
      isDefault: true,
    });
  });

  it('should set a default payment method', async () => {
    const res = await request(app)
      .patch('/api/v1/payments/methods/pm_card_visa/default')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('Default payment method updated');
  });

  it('should detach/remove a payment method', async () => {
    const res = await request(app)
      .delete('/api/v1/payments/methods/pm_card_visa')
      .set('Authorization', `Bearer ${patientToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('Payment method removed');
  });
});
