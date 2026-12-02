const mongoose = require('mongoose');

const candidateNominationSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    ballotId: { type: String, required: true },
    ballotName: { type: String, default: '' },
    fileRowIndex: { type: Number, default: null },
    voterId: { type: String, required: true },
    voterName: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    address: { type: String, required: true },
    pincode: { type: String, required: true },
    manifesto: { type: String, default: '' },
    candidateImage: {
      key: { type: String, default: '' },
      url: { type: String, default: '' },
      public_id: { type: String, default: '' },
      provider: { type: String, default: '' },
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending',
      index: true,
    },
    rejectionReason: { type: String, default: '' },
    autoAccepted: { type: Boolean, default: false },
    reviewedAt: { type: Date, default: null },
    reviewedBy: {
      id: { type: String, default: '' },
      name: { type: String, default: '' },
      role: { type: String, default: '' },
      type: { type: String, default: '' },
    },
  },
  { timestamps: true },
);

candidateNominationSchema.index({ eventId: 1, ballotId: 1, voterId: 1 });

module.exports = mongoose.model(
  'CandidateNomination',
  candidateNominationSchema,
);
