/**
 * MongoDB Connection Utility
 * Handles connection pooling for Next.js serverless environment
 */
import mongoose from 'mongoose';

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

export async function connectMongo() {
  const MONGODB_URI = process.env.MONGODB_URI;

  if (!MONGODB_URI) {
    throw new Error('Please define MONGODB_URI in .env.local');
  }
  if (cached.conn && mongoose.connection.readyState === 1) return cached.conn;
  if (cached.conn && mongoose.connection.readyState !== 1) {
    cached.conn = null;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: 10,
      family: 4,
      connectTimeoutMS: 10000,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 30000,
    };
    cached.promise = (async () => {
      try {
        return await mongoose.connect(MONGODB_URI, opts);
      } catch (firstErr) {
        await new Promise((r) => setTimeout(r, 500));
        return mongoose.connect(MONGODB_URI, opts);
      }
    })();
  }

  try {
    cached.conn = await cached.promise;
    if (!cached._listenersAttached) {
      cached._listenersAttached = true;
      mongoose.connection.on('disconnected', () => {
        cached.conn = null;
        cached.promise = null;
      });
      mongoose.connection.on('error', () => {
        cached.conn = null;
        cached.promise = null;
      });
    }
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default connectMongo;
