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
  if (cached.conn) {
    if (cached.conn.connection?.readyState === 1) {
      return cached.conn;
    }
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: 10,
      connectTimeoutMS: 10000,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 30000,
    };
    cached.promise = mongoose.connect(MONGODB_URI, opts).then((m) => {
      m.connection.on('disconnected', () => {
        cached.conn = null;
        cached.promise = null;
      });
      m.connection.on('error', () => {
        cached.conn = null;
        cached.promise = null;
      });
      return m;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default connectMongo;
