import mongoose from 'mongoose';

const deploymentSchema = new mongoose.Schema(
  {
    clientName: {
      type: String,
      required: true,
      trim: true,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Completed', 'Failed'],
      default: 'Pending',
    },
    simulateFailure: {
      type: Boolean,
      default: false,
    },
    logs: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const Deployment = mongoose.model('Deployment', deploymentSchema);
export default Deployment;
