import { Worker } from 'bullmq';
import dotenv from 'dotenv';
import { redisConnection, queueName } from './config/queue.js';
import { runDeploymentPipeline, addDeploymentLog } from './services/deployService.js';
import { connectDB } from './config/db.js';

dotenv.config();
connectDB();

console.log(`[Worker] Starting BullMQ Worker on queue: "${queueName}"...`);

const worker = new Worker(
  queueName,
  async (job) => {
    const { deploymentId } = job.data;
    console.log(`[Worker] Starting job ${job.id} for Deployment ID: ${deploymentId}`);
    
    await addDeploymentLog(deploymentId, `Background worker picked up job (Job ID: ${job.id}).`);
    await runDeploymentPipeline(deploymentId);
  },
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

worker.on('active', (job) => {
  console.log(`[Worker] Job ${job.id} is now active.`);
});

worker.on('completed', (job) => {
  console.log(`[Worker] Job ${job.id} completed successfully.`);
});

worker.on('failed', (job, err) => {
  console.error(`[Worker] Job ${job.id} failed with error: ${err.message}`);
});

worker.on('error', (err) => {
  console.error(`[Worker] Global worker error: ${err.message}`);
});

const gracefulShutdown = async (signal) => {
  console.log(`[Worker] Received ${signal}. Shutting down worker...`);
  await worker.close();
  process.exit(0);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
