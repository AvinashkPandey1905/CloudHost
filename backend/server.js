import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { deploymentQueue } from './config/queue.js';
import Deployment from './models/Deployment.js';
import { addDeploymentLog } from './services/deployService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5005;

app.use(cors());
app.use(express.json());

connectDB();

app.post('/api/deploy', async (req, res) => {
  try {
    const { clientName, domain, image, simulateFailure } = req.body;

    if (!clientName || !domain || !image) {
      return res.status(400).json({
        success: false,
        message: 'Missing required inputs: clientName, domain, and image are required.',
      });
    }

    const deployment = new Deployment({
      clientName,
      domain,
      image,
      status: 'Pending',
      simulateFailure: !!simulateFailure,
      logs: [],
    });
    
    await deployment.save();
    
    await addDeploymentLog(
      deployment._id, 
      `Deployment requested for client "${clientName}" utilizing image "${image}" under domain "${domain}"`
    );

    const job = await deploymentQueue.add(
      'deploy-client-container',
      { deploymentId: deployment._id },
      { jobId: deployment._id.toString() }
    );

    await addDeploymentLog(deployment._id, `Job queued in background (Queue ID: ${job.id})`);

    res.status(200).json({
      success: true,
      message: 'Onboarding deployment pipeline initiated.',
      deploymentId: deployment._id,
    });
  } catch (error) {
    console.error(`[Server API Error] POST /api/deploy: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to schedule onboarding deployment.',
      error: error.message,
    });
  }
});

app.get('/api/status/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const deployment = await Deployment.findById(id);

    if (!deployment) {
      return res.status(404).json({
        success: false,
        message: `Deployment record with ID ${id} not found.`,
      });
    }

    res.status(200).json({
      success: true,
      deploymentId: deployment._id,
      clientName: deployment.clientName,
      domain: deployment.domain,
      image: deployment.image,
      status: deployment.status,
      logs: deployment.logs,
      createdAt: deployment.createdAt,
      updatedAt: deployment.updatedAt,
    });
  } catch (error) {
    console.error(`[Server API Error] GET /api/status/${req.params.id}: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve deployment status.',
      error: error.message,
    });
  }
});

app.get('/api/deployments', async (req, res) => {
  try {
    const deployments = await Deployment.find().sort({ createdAt: -1 }).limit(10);
    res.status(200).json({
      success: true,
      deployments,
    });
  } catch (error) {
    console.error(`[Server API Error] GET /api/deployments: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve deployments.',
      error: error.message,
    });
  }
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'hosting-control-panel-api' });
});

app.listen(PORT, () => {
  console.log(`[Server] Express API Server running on port ${PORT}`);
});
