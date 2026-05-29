# Full-Stack & AWS Automation

This project is a Control Panel for a hosting platform. It allows an administrator to onboard new clients by spinning up a Docker container on an EC2 server and invoking an AWS Lambda function for post-deployment configuration.

## Features
- **Frontend**: A React control panel with client onboarding and a live-updating status dashboard.
- **Backend**: Node.js/Express API that receives onboarding requests, saves them to MongoDB, and schedules them via BullMQ.
- **Worker**: Background queue processor that:
  - Deploys a Docker container to an EC2 instance via SSH or AWS SSM.
  - Invokes an AWS Lambda function via AWS SDK v3 `InvokeCommand`.
  - Updates the MongoDB database status.
