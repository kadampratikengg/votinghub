/**
 * Shared helpers for event status, counts, date formatting, and vote totals.
 */

export const EVENT_STATUS_META = {
  open: {
    key: 'open',
    label: 'Live Now',
    color: '#1f7a4d',
    badgeClass: 'dash-phase-badge--open',
  },
  buffer: {
    key: 'buffer',
    label: 'Buffer Active',
    color: '#f4b44f',
    badgeClass: 'dash-phase-badge--buffer',
  },
  'before-start': {
    key: 'upcoming',
    label: 'Upcoming',
    color: '#d7f06e',
    badgeClass: 'dash-phase-badge--upcoming',
  },
  closed: {
    key: 'closed',
    label: 'Completed',
    color: '#355e49',
    badgeClass: 'dash-phase-badge--closed',
  },
};

/**
 * Resolve normalized voting window phase for an event.
 */
export const getNormalizedPhase = (event) => {
  const rawPhase = event?.votingWindow?.phase;
  if (rawPhase === 'active' || rawPhase === 'open') return 'open';
  if (rawPhase === 'buffer' || rawPhase === 'before-start' || rawPhase === 'closed') {
    return rawPhase;
  }

  if (event?.date && event?.stopTime) {
    const start = new Date(`${event.date}T${event.startTime || '00:00'}`);
    const end = new Date(`${event.date}T${event.stopTime}`);
    const now = new Date();
    if (!Number.isNaN(start.getTime()) && now < start) return 'before-start';
    if (!Number.isNaN(end.getTime()) && now > end) return 'closed';
    return 'open';
  }
  return 'before-start';
};

/**
 * Count ballot posts, candidates, and registered voters for an event.
 */
export const getEventCounts = (event) => {
  const ballots = Array.isArray(event?.ballots) ? event.ballots : [];
  const postCount = ballots.length > 0 ? ballots.length : 1;
  const candidateCount =
    ballots.length > 0
      ? ballots.reduce(
          (sum, b) =>
            sum + (Array.isArray(b?.selectedData) ? b.selectedData.length : 0),
          0,
        )
      : Array.isArray(event?.selectedData)
        ? event.selectedData.length
        : 0;
  const voterCount = Array.isArray(event?.fileData) ? event.fileData.length : 0;
  return { postCount, candidateCount, voterCount };
};

/**
 * Format an event date string as YYYY-MM-DD when valid.
 */
export const formatEventDate = (date) => {
  if (!date) return 'Scheduled date';
  const value = String(date);
  const parsed = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-CA');
};

/**
 * Map eventId -> highest recorded vote total from event history records.
 */
export const buildVotesByEventMap = (history = []) => {
  const map = new Map();
  (Array.isArray(history) ? history : []).forEach((record) => {
    if (!record?.eventId) return;
    const prev = map.get(record.eventId) || 0;
    const count = Number(record.totalVotes || 0);
    if (count >= prev) {
      map.set(record.eventId, count);
    }
  });
  return map;
};

/**
 * Build the public candidate self-application URL for an event.
 */
export const getCandidateApplyLink = (eventId) =>
  `${window.location.origin}/apply/${eventId}`;

/**
 * Check if an upcoming event has pending candidate applications within 24 hours of start.
 */
export const get24HourNominationWarning = (event, now = new Date()) => {
  const pendingCount = Number(event?.nominationCounts?.pending || 0);
  if (pendingCount <= 0) {
    return { hasWarning: false, pendingCount: 0, hoursLeftLabel: '' };
  }

  const phase = getNormalizedPhase(event);
  if (phase !== 'before-start') {
    return { hasWarning: false, pendingCount, hoursLeftLabel: '' };
  }

  const startRaw = event?.votingWindow?.startDateTime
    ? new Date(event.votingWindow.startDateTime)
    : event?.date && event?.startTime
      ? new Date(`${event.date}T${event.startTime}`)
      : null;

  if (!startRaw || Number.isNaN(startRaw.getTime())) {
    return { hasWarning: false, pendingCount, hoursLeftLabel: '' };
  }

  const diffMs = startRaw.getTime() - now.getTime();
  if (diffMs <= 0 || diffMs > 24 * 60 * 60 * 1000) {
    return { hasWarning: false, pendingCount, hoursLeftLabel: '' };
  }

  const totalMinutes = Math.max(1, Math.ceil(diffMs / (1000 * 60)));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hoursLeftLabel =
    hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

  return {
    hasWarning: true,
    pendingCount,
    hoursLeftLabel,
  };
};

export const handleUnauthorizedResponse = (response, navigate, setIsAuthenticated) => {
  if (!response || (response.status !== 401 && response.status !== 403)) {
    return false;
  }

  ['isAuthenticated', 'token', 'userId', 'role', 'subUserRole', 'permissions'].forEach((key) => {
    localStorage.removeItem(key);
  });

  if (typeof setIsAuthenticated === 'function') {
    setIsAuthenticated(false);
  }
  if (typeof navigate === 'function') {
    navigate('/login', { replace: true });
  }
  return true;
};
