const CandidateNomination = require('../models/CandidateNomination');
const Event = require('../models/Event');
const { getStartDateTime } = require('./votingWindow');

const getTrimmedField = (row = {}, candidates = []) => {
  const entries = Object.entries(row || {});
  for (const candidateKey of candidates) {
    const match = entries.find(
      ([k]) => String(k).trim().toLowerCase() === candidateKey.toLowerCase(),
    );
    if (match && match[1] !== undefined && match[1] !== null) {
      const val = String(match[1]).trim();
      if (val) return val;
    }
  }
  return '';
};

/**
 * Extract normalized voter identity fields from a raw Excel voter row.
 */
const extractVoterIdentity = (row = {}, rowIndex = 0) => {
  const values = Object.values(row || {});
  const idNumber =
    getTrimmedField(row, [
      'Id Number',
      'ID Number',
      'Voter Id',
      'Voter ID',
      'ID',
      'Id',
      'Roll No',
      'Roll Number',
    ]) || (values.length >= 2 ? String(values[1] ?? '').trim() : '');

  const name =
    getTrimmedField(row, [
      'Name',
      'Full Name',
      'Voter Name',
      'Student Name',
      'Candidate Name',
    ]) || (values.length >= 3 ? String(values[2] ?? '').trim() : '');

  const email = getTrimmedField(row, ['Email', 'Email ID', 'E-mail']);
  const phone = getTrimmedField(row, [
    'Contact Number',
    'Phone',
    'Mobile',
    'Mobile Number',
    'Phone Number',
    'Contact',
  ]);

  return {
    rowIndex,
    idNumber,
    name,
    email,
    phone,
  };
};

/**
 * Find a voter row inside an event's uploaded Excel fileData by voterId.
 */
const findVoterRowInEvent = (event, voterId) => {
  const normalizedTarget = String(voterId || '').trim();
  if (!normalizedTarget) return null;

  const fileData =
    Array.isArray(event?.fileData) && event.fileData.length > 0
      ? event.fileData
      : Array.isArray(event?.ballots?.[0]?.fileData)
        ? event.ballots[0].fileData
        : [];

  for (let i = 0; i < fileData.length; i += 1) {
    const extracted = extractVoterIdentity(fileData[i], i);
    if (extracted.idNumber === normalizedTarget) {
      return { row: fileData[i], identity: extracted, rowIndex: i };
    }
  }
  return null;
};

const candidateMatchesVoter = (candidate = {}, voterId = '') => {
  const extracted = extractVoterIdentity(candidate);
  return (
    extracted.idNumber &&
    String(extracted.idNumber).trim() === String(voterId).trim()
  );
};

const buildCandidateObjectFromNomination = (
  event,
  nomination,
  selectedIndex,
) => {
  const matched = findVoterRowInEvent(event, nomination.voterId);
  const baseRow = matched?.row ? { ...matched.row } : {};
  const hasImage = Boolean(
    nomination.candidateImage?.key ||
      nomination.candidateImage?.url ||
      nomination.candidateImage?.public_id,
  );
  const candidateImage = hasImage
    ? {
        key:
          nomination.candidateImage.key ||
          nomination.candidateImage.public_id ||
          '',
        url: nomination.candidateImage.url || '',
        public_id:
          nomination.candidateImage.public_id ||
          nomination.candidateImage.key ||
          '',
        provider: nomination.candidateImage.provider || '',
      }
    : null;

  const rowIndex =
    matched?.rowIndex ?? nomination.fileRowIndex ?? selectedIndex;

  return {
    rowIndex,
    candidateImage,
    candidate: {
      ...baseRow,
      'Id Number': baseRow['Id Number'] || nomination.voterId,
      Name: baseRow.Name || baseRow.name || nomination.voterName,
      candidateImage,
      candidateRowIndex: rowIndex,
      candidateSelectionIndex: selectedIndex,
    },
  };
};

/**
 * Idempotently merge an accepted CandidateNomination into the target Event ballot.
 */
const mergeNominationIntoEvent = (eventDoc, nomination) => {
  if (!eventDoc || !nomination) return false;

  let changed = false;
  if (!Array.isArray(eventDoc.ballots) || eventDoc.ballots.length === 0) {
    eventDoc.ballots = [
      {
        ballotId: 'main',
        name: eventDoc.name || 'Voting',
        description: eventDoc.description || '',
        selectedData: Array.isArray(eventDoc.selectedData)
          ? [...eventDoc.selectedData]
          : [],
        fileData: Array.isArray(eventDoc.fileData) ? [...eventDoc.fileData] : [],
        candidateImages: Array.isArray(eventDoc.candidateImages)
          ? [...eventDoc.candidateImages]
          : [],
      },
    ];
    changed = true;
  }

  let ballotIndex = eventDoc.ballots.findIndex(
    (b) => String(b.ballotId) === String(nomination.ballotId),
  );
  if (ballotIndex < 0) {
    ballotIndex = 0;
  }

  const targetBallot = eventDoc.ballots[ballotIndex];
  const existingSelected = Array.isArray(targetBallot.selectedData)
    ? targetBallot.selectedData
    : [];

  const alreadyExists = existingSelected.some((c) =>
    candidateMatchesVoter(c, nomination.voterId),
  );

  if (!alreadyExists) {
    const selectedIndex = existingSelected.length;
    const { candidate, candidateImage, rowIndex } =
      buildCandidateObjectFromNomination(eventDoc, nomination, selectedIndex);

    targetBallot.selectedData = [...existingSelected, candidate];
    if (candidateImage) {
      const existingImgs = Array.isArray(targetBallot.candidateImages)
        ? targetBallot.candidateImages
        : [];
      targetBallot.candidateImages = [
        ...existingImgs,
        {
          candidateIndex: rowIndex,
          fileRowIndex: rowIndex,
          selectedIndex,
          key: candidateImage.key || candidateImage.public_id || null,
          url: candidateImage.url || null,
        },
      ];
    }

    if (ballotIndex === 0) {
      eventDoc.selectedData = targetBallot.selectedData;
      eventDoc.candidateImages = targetBallot.candidateImages;
      eventDoc.markModified('selectedData');
      eventDoc.markModified('candidateImages');
    }

    eventDoc.markModified('ballots');
    changed = true;
  }

  return changed;
};

/**
 * Remove a voter candidate from the target Event ballot (e.g., if rejected after acceptance).
 */
const removeNominationFromEvent = (eventDoc, nomination) => {
  if (!eventDoc || !nomination || !Array.isArray(eventDoc.ballots)) return false;

  let changed = false;
  let ballotIndex = eventDoc.ballots.findIndex(
    (b) => String(b.ballotId) === String(nomination.ballotId),
  );
  if (ballotIndex < 0) ballotIndex = 0;

  const targetBallot = eventDoc.ballots[ballotIndex];
  if (targetBallot && Array.isArray(targetBallot.selectedData)) {
    const filtered = targetBallot.selectedData.filter(
      (c) => !candidateMatchesVoter(c, nomination.voterId),
    );
    if (filtered.length !== targetBallot.selectedData.length) {
      targetBallot.selectedData = filtered;
      if (ballotIndex === 0) {
        eventDoc.selectedData = filtered;
        eventDoc.markModified('selectedData');
      }
      eventDoc.markModified('ballots');
      changed = true;
    }
  }

  return changed;
};

/**
 * Auto-accept all pending nominations for an event once its voting start time has been reached.
 */
const autoAcceptPendingNominationsForEvent = async (
  eventDoc,
  now = new Date(),
) => {
  if (!eventDoc || !eventDoc.id) return 0;

  const startDateTime = getStartDateTime(eventDoc);
  if (!startDateTime || now < startDateTime) {
    return 0;
  }

  const pendingList = await CandidateNomination.find({
    eventId: eventDoc.id,
    status: 'pending',
  });

  if (!pendingList || pendingList.length === 0) {
    return 0;
  }

  let eventDirty = false;
  let acceptedCount = 0;

  for (const nomination of pendingList) {
    nomination.status = 'accepted';
    nomination.rejectionReason = '';
    nomination.autoAccepted = true;
    nomination.reviewedAt = now;
    nomination.reviewedBy = {
      id: 'system',
      name: 'Auto-accepted before voting start',
      role: 'system',
      type: 'system',
    };
    await nomination.save();

    if (mergeNominationIntoEvent(eventDoc, nomination)) {
      eventDirty = true;
    }
    acceptedCount += 1;
  }

  if (eventDirty && typeof eventDoc.save === 'function') {
    await eventDoc.save();
  }

  return acceptedCount;
};

/**
 * Sweep all events with pending nominations and auto-accept any whose voting has started.
 */
const runAutoAcceptNominationsSweep = async () => {
  const pendingEventIds = await CandidateNomination.distinct('eventId', {
    status: 'pending',
  });
  if (!Array.isArray(pendingEventIds) || pendingEventIds.length === 0) {
    return 0;
  }

  const events = await Event.find({ id: { $in: pendingEventIds } });
  let totalAccepted = 0;
  const now = new Date();
  for (const eventDoc of events) {
    totalAccepted += await autoAcceptPendingNominationsForEvent(eventDoc, now);
  }
  return totalAccepted;
};

/**
 * Aggregate nomination counts per eventId for dashboard/list summaries.
 */
const getNominationCountsByEventIds = async (eventIds = []) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {};

  const rows = await CandidateNomination.aggregate([
    { $match: { eventId: { $in: eventIds } } },
    {
      $group: {
        _id: { eventId: '$eventId', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  const summary = {};
  for (const row of rows) {
    const eventId = row._id.eventId;
    const status = row._id.status;
    if (!summary[eventId]) {
      summary[eventId] = { pending: 0, accepted: 0, rejected: 0, total: 0 };
    }
    summary[eventId][status] = row.count;
    summary[eventId].total += row.count;
  }
  return summary;
};

module.exports = {
  autoAcceptPendingNominationsForEvent,
  extractVoterIdentity,
  findVoterRowInEvent,
  getNominationCountsByEventIds,
  mergeNominationIntoEvent,
  removeNominationFromEvent,
  runAutoAcceptNominationsSweep,
};
