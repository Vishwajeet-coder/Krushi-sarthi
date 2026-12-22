import mongoose from 'mongoose';

/** Connect to MongoDB using the URI supplied by the environment. */
export async function connectDB() {
  const { MONGODB_URI } = process.env;

  if (!MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured. Add it to backend/.env.');
  }

  try {
    await mongoose.connect(MONGODB_URI);
    console.info('MongoDB connected');
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    throw error;
  }
}
