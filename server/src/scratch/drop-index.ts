import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'dns';
import { env } from '../config/env.js';

// Resolve Atlas SRV DNS lookup issues on Windows
dns.setServers(['8.8.8.8', '1.1.1.1']);

// Load env variables
dotenv.config({ override: true });

async function dropIndex() {
  const uri = env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not defined in env');
    process.exit(1);
  }

  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(uri);
    console.log('Connected.');

    console.log('Attempting to drop expiresAt_1 index on reservations collection...');
    await mongoose.connection.db!.collection('reservations').dropIndex('expiresAt_1');
    console.log('Successfully dropped expiresAt_1 index!');
  } catch (err: any) {
    if (err.codeName === 'IndexNotFound') {
      console.log('Note: expiresAt_1 index was not found (it might have already been dropped).');
    } else {
      console.error('Failed to drop index:', err.message || err);
    }
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
    process.exit(0);
  }
}

dropIndex();
