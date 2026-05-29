import mongoose from 'mongoose';
import { Queue } from 'bullmq';
import dotenv from 'dotenv';

dotenv.config();

console.log(' CONTROL PANEL SYSTEM CONNECTION TEST ');
console.log(`Checking MongoDB URI: ${process.env.MONGO_URI || 'mongodb://localhost:27017/control_panel'}`);
console.log(`Checking Redis Host: ${process.env.REDIS_HOST || '127.0.0.1'}:${process.env.REDIS_PORT || '6379'}`);

async function testMongo() {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/control_panel';
    const conn = await mongoose.connect(mongoUri);
    console.log(`[PASS] MongoDB Connection Successful! Host: ${conn.connection.host}`);
    await mongoose.disconnect();
  } catch (error) {
    console.error(`[FAIL] MongoDB Connection Failed: ${error.message}`);
  }
}

async function testRedis() {
  try {
    const connection = {
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
    };
    
    // Create a temporary queue to test Redis availability
    const testQueue = new Queue('test-ping-queue', { connection });
    
    // Check connection using client ping
    const client = await testQueue.client;
    const ping = await client.ping();
    
    console.log(`[PASS] Redis Connection Successful! Ping Response: ${ping}`);
    await testQueue.close();
  } catch (error) {
    console.error(`[FAIL] Redis Connection Failed: ${error.message}`);
  }
}

async function runTests() {
  await testMongo();
  console.log('------------------------------------------');
  await testRedis();
  console.log('------------------------------------------');
  process.exit(0);
}

runTests();
