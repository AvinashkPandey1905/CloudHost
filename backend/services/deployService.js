import { Client } from 'ssh2';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { SSMClient, SendCommandCommand } from '@aws-sdk/client-ssm';
import Deployment from '../models/Deployment.js';

export const addDeploymentLog = async (id, message) => {
  const timestamp = new Date().toLocaleTimeString();
  const formattedLog = `[${timestamp}] ${message}`;
  console.log(`[Deployment ${id}] ${formattedLog}`);
  
  await Deployment.findByIdAndUpdate(
    id,
    { $push: { logs: formattedLog } },
    { new: true }
  );
};

const getAWSConfig = () => {
  const region = process.env.AWS_REGION || 'us-east-1';
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (accessKeyId && secretAccessKey) {
    return {
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    };
  }
  return null;
};

const deployDockerViaSSH = (config, clientName, domain, image, id) => {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    
    conn.on('ready', () => {
      addDeploymentLog(id, 'SSH Connection established to EC2 server.');
      const containerName = `client-${clientName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
      const cmd = `docker pull ${image} && docker stop ${containerName} || true && docker rm ${containerName} || true && docker run -d --name ${containerName} -e DOMAIN=${domain} ${image}`;
      
      addDeploymentLog(id, `Executing command on EC2: ${cmd}`);
      
      conn.exec(cmd, (err, stream) => {
        if (err) {
          conn.end();
          return reject(new Error(`SSH Execution error: ${err.message}`));
        }
        
        let stdout = '';
        let stderr = '';
        
        stream.on('close', (code, signal) => {
          conn.end();
          if (code === 0) {
            addDeploymentLog(id, 'Docker container successfully deployed on EC2 via SSH.');
            resolve(stdout);
          } else {
            reject(new Error(`SSH script failed with code ${code}. Error: ${stderr}`));
          }
        }).on('data', (data) => {
          stdout += data.toString();
        }).stderr.on('data', (data) => {
          stderr += data.toString();
        });
      });
    }).on('error', (err) => {
      reject(new Error(`SSH Connection failed: ${err.message}`));
    }).connect({
      host: config.host,
      port: config.port || 22,
      username: config.username,
      privateKey: config.privateKey,
      password: config.password,
    });
  });
};

const deployDockerViaSSM = async (awsConfig, instanceId, clientName, domain, image, id) => {
  addDeploymentLog(id, `AWS SSM mode activated. Sending command to EC2 instance: ${instanceId}`);
  
  const ssm = new SSMClient(awsConfig);
  const containerName = `client-${clientName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  const dockerCmd = `docker pull ${image} && docker stop ${containerName} || true && docker rm ${containerName} || true && docker run -d --name ${containerName} -e DOMAIN=${domain} ${image}`;

  const command = new SendCommandCommand({
    InstanceIds: [instanceId],
    DocumentName: 'AWS-RunShellScript',
    Parameters: {
      commands: [dockerCmd],
    },
  });

  const response = await ssm.send(command);
  const commandId = response.Command?.CommandId;
  addDeploymentLog(id, `SSM Command sent. Command ID: ${commandId}`);
  addDeploymentLog(id, `SSM Docker container setup initiated successfully.`);
  return response;
};

const triggerAWSLambda = async (awsConfig, clientName, domain, id) => {
  const functionName = process.env.AWS_LAMBDA_FUNCTION_NAME || 'ControlPanelPostDeploy';
  addDeploymentLog(id, `AWS Lambda trigger requested. Invoking function: ${functionName}`);

  const lambda = new LambdaClient(awsConfig);
  const payload = JSON.stringify({
    clientName,
    domain,
    action: 'POST_DEPLOY_SETUP',
    timestamp: new Date().toISOString(),
  });

  const command = new InvokeCommand({
    FunctionName: functionName,
    Payload: new TextEncoder().encode(payload),
  });

  const response = await lambda.send(command);
  const resultPayload = new TextDecoder().decode(response.Payload);
  
  addDeploymentLog(id, `Lambda execution completed. StatusCode: ${response.StatusCode}`);
  return JSON.parse(resultPayload || '{}');
};

export const runDeploymentPipeline = async (deploymentId) => {
  const deployment = await Deployment.findById(deploymentId);
  if (!deployment) {
    throw new Error(`Deployment record ${deploymentId} not found`);
  }

  const { clientName, domain, image } = deployment;
  
  try {
    const isMock = process.env.MOCK_DEPLOYMENT === 'true' || 
                   (!process.env.EC2_HOST && !process.env.AWS_SSM_INSTANCE_ID);

    if (isMock) {
      addDeploymentLog(deploymentId, '⚠️ Running in Demo/Mock mode (No server configuration found in environment).');
      
      const shouldFail = !!deployment.simulateFailure;

      if (shouldFail) {
        await new Promise(r => setTimeout(r, 1500));
        addDeploymentLog(deploymentId, `[Mock] Connecting to server...`);
        
        await new Promise(r => setTimeout(r, 1500));
        addDeploymentLog(deploymentId, `[Mock] Pulling Docker image: ${image}`);
        
        await new Promise(r => setTimeout(r, 1500));
        addDeploymentLog(deploymentId, `❌ [Mock Error] Failed to pull image: "${image}". Reason: Image not found or access denied.`);
        throw new Error(`Docker execution failed on EC2 server while pulling "${image}"`);
      }

      await new Promise(r => setTimeout(r, 1500));
      addDeploymentLog(deploymentId, `[Mock] Connecting to server...`);
      
      await new Promise(r => setTimeout(r, 1500));
      addDeploymentLog(deploymentId, `[Mock] Pulling Docker image: ${image}`);
      
      await new Promise(r => setTimeout(r, 2000));
      addDeploymentLog(deploymentId, `[Mock] Starting container 'client-${clientName.toLowerCase()}' mapped to domain '${domain}'`);
      
      await new Promise(r => setTimeout(r, 1000));
      addDeploymentLog(deploymentId, `[Mock] Docker deployment simulation successful.`);

      await new Promise(r => setTimeout(r, 1500));
      addDeploymentLog(deploymentId, `[Mock] Invoking Lambda function 'ControlPanelPostDeploy' for post-deployment DNS mapping...`);
      
      await new Promise(r => setTimeout(r, 1500));
      addDeploymentLog(deploymentId, `[Mock] Lambda execution simulated successfully (Status 200).`);
      
      deployment.status = 'Completed';
      await deployment.save();
      addDeploymentLog(deploymentId, `✅ Deployment pipeline fully completed.`);
      return;
    }

    const awsConfig = getAWSConfig();

    if (process.env.AWS_SSM_INSTANCE_ID && awsConfig) {
      await deployDockerViaSSM(
        awsConfig, 
        process.env.AWS_SSM_INSTANCE_ID, 
        clientName, 
        domain, 
        image, 
        deploymentId
      );
    } else if (process.env.EC2_HOST) {
      const sshConfig = {
        host: process.env.EC2_HOST,
        port: parseInt(process.env.EC2_PORT || '22', 10),
        username: process.env.EC2_USERNAME,
        privateKey: process.env.EC2_PRIVATE_KEY,
        password: process.env.EC2_PASSWORD,
      };
      await deployDockerViaSSH(sshConfig, clientName, domain, image, deploymentId);
    } else {
      throw new Error('Server credentials missing. Set AWS SSM parameters or SSH credentials.');
    }

    if (awsConfig) {
      await triggerAWSLambda(awsConfig, clientName, domain, deploymentId);
    } else {
      addDeploymentLog(deploymentId, '⚠️ AWS credentials missing; skipping AWS Lambda execution trigger.');
    }

    deployment.status = 'Completed';
    await deployment.save();
    addDeploymentLog(deploymentId, '✅ Deployment pipeline completed successfully.');

  } catch (error) {
    deployment.status = 'Failed';
    await deployment.save();
    await addDeploymentLog(deploymentId, `❌ Deployment failed: ${error.message}`);
    throw error;
  }
};
