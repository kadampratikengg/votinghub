import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiCalendar,
  FiCheck,
  FiClock,
  FiCopy,
  FiEdit3,
  FiExternalLink,
  FiImage,
  FiPlay,
  FiTrendingUp,
  FiUserCheck,
  FiUsers,
  FiX,
} from 'react-icons/fi';
import './Voting.css';
import './Dashboard.css';
import Popup from '../../components/Popup';
import ActionMenu from '../../components/ActionMenu';
import PageTitle from '../../components/site/PageTitle';
import { resolveStoredAssetUrl, resolveStoredImageUrl } from '../../utils/imageUrl';
import { buildClientIpHeaders } from '../../utils/clientIp';
import { getCandidateApplyLink } from '../../utils/eventSummary';

const hiddenCandidateKeys = new Set([
  'candidateImage',
  'candidateRowIndex',
  'candidateSelectionIndex',
  '__candidateImage',
  '__candidateRowIndex',
  '__candidateSelectionIndex',
]);

const getDisplayHeaders = (candidate) =>
  Object.keys(candidate || {}).filter(
    (key) => !hiddenCandidateKeys.has(key) && !key.startsWith('__'),
  );

const getBallots = (event) =>
  Array.isArray(event?.ballots) && event.ballots.length > 0
    ? event.ballots
    : event?.selectedData && event.selectedData.length > 0
      ? [
          {
            ballotId: 'main',
            name: event.name || 'Voting',
            description: event.description || '',
            selectedData: event.selectedData,
            candidateImages: event.candidateImages || [],
          },
        ]
      : [];

const getOrganizationDetails = (event, currentUser, apiUrl, s3BucketUrl) => {
  const orgObjectSource =
    event?.profile ||
    event?.owner ||
    event?.createdBy ||
    event?.user ||
    currentUser ||
    null;

  const orgName =
    event?.organizationName ||
    event?.orgName ||
    event?.ownerName ||
    (typeof event?.organization === 'string' ? event.organization : '') ||
    orgObjectSource?.organization ||
    orgObjectSource?.organisation ||
    orgObjectSource?.name ||
    '';

  const orgLogoSource =
    orgObjectSource?.logo ||
    orgObjectSource?.organizationLogo ||
    orgObjectSource?.logoPreview ||
    orgObjectSource?.logoPreviewUrl ||
    event?.organizationLogo ||
    event?.logo ||
    currentUser?.logo ||
    null;

  return {
    orgName,
    orgLogo: resolveStoredAssetUrl(orgLogoSource, s3BucketUrl, apiUrl),
  };
};

const Voting = () => {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [accessInfo, setAccessInfo] = useState(null);
  const [bufferHistory, setBufferHistory] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [canReviewNominations, setCanReviewNominations] = useState(false);
  const [nominations, setNominations] = useState([]);
  const [nominationCounts, setNominationCounts] = useState({
    pending: 0,
    accepted: 0,
    rejected: 0,
    total: 0,
  });
  const [nominationMeta, setNominationMeta] = useState({
    votingStarted: false,
    hoursUntilStart: null,
    warning24h: false,
  });
  const [nominationFilter, setNominationFilter] = useState('all');
  const [nominationSearch, setNominationSearch] = useState('');
  const [nominationFeedback, setNominationFeedback] = useState('');
  const [copiedApplyLink, setCopiedApplyLink] = useState(false);
  const [acceptModal, setAcceptModal] = useState({
    visible: false,
    nomination: null,
    submitting: false,
  });
  const [rejectModal, setRejectModal] = useState({
    visible: false,
    nomination: null,
    reason: '',
    error: '',
    submitting: false,
  });
  const s3BucketUrl = process.env.REACT_APP_S3_BUCKET_URL;
  const apiUrl = process.env.REACT_APP_API_URL;
  const { orgName, orgLogo } = useMemo(
    () =>
      getOrganizationDetails(
        event,
        currentUser,
        process.env.REACT_APP_API_URL,
        s3BucketUrl,
      ),
    [currentUser, event, s3BucketUrl],
  );

  const fetchEvent = useCallback(async () => {
    try {
      const clientIpHeaders = await buildClientIpHeaders();
      const response = await fetch(
        `${process.env.REACT_APP_API_URL}/api/public/events/${eventId}`,
        {
          headers: {
            'Content-Type': 'application/json',
            ...clientIpHeaders,
          },
        },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setAccessInfo(data.votingAccess || null);
        throw new Error(data.message || 'Failed to fetch event');
      }

      setEvent(data);
      setAccessInfo(data.votingAccess || null);

      const token = localStorage.getItem('token');
      if (token) {
        try {
          const profileResp = await fetch(
            `${process.env.REACT_APP_API_URL}/api/users`,
            {
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
            },
          );
          if (profileResp.ok) {
            const profileData = await profileResp.json().catch(() => null);
            if (profileData) setCurrentUser(profileData);
          }
        } catch (err) {
          console.warn('Failed to fetch current user for voting header', err);
        }
      }

      // fetch public buffer history for this event
      try {
        const historyHeaders = await buildClientIpHeaders();
        const historyRes = await fetch(
          `${process.env.REACT_APP_API_URL}/api/public/events/${eventId}/history`,
          {
            headers: {
              'Content-Type': 'application/json',
              ...historyHeaders,
            },
          },
        );
        const historyData = await historyRes.json().catch(() => []);
        if (historyRes.ok && Array.isArray(historyData)) {
          setBufferHistory(historyData);
        }
      } catch (err) {
        // ignore history fetch errors for public view
        console.warn('Failed to load buffer history', err);
      }
    } catch (err) {
      setEvent(null);
      setError(err.message || 'Failed to load voting event');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  const fetchNominations = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setCanReviewNominations(false);
      return;
    }

    try {
      const response = await fetch(
        `${apiUrl}/api/events/${eventId}/nominations`,
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (!response.ok) {
        setCanReviewNominations(false);
        return;
      }
      const data = await response.json();
      setCanReviewNominations(true);
      setNominations(Array.isArray(data.nominations) ? data.nominations : []);
      setNominationCounts(
        data.counts || { pending: 0, accepted: 0, rejected: 0, total: 0 },
      );
      setNominationMeta({
        votingStarted: !!data.votingStarted,
        hoursUntilStart: data.hoursUntilStart ?? null,
        warning24h: !!data.warning24h,
      });
    } catch {
      setCanReviewNominations(false);
    }
  }, [apiUrl, eventId]);

  useEffect(() => {
    fetchEvent();
    fetchNominations();
  }, [fetchEvent, fetchNominations]);

  const handleConfirmAccept = async () => {
    const target = acceptModal.nomination;
    if (!target) return;
    setAcceptModal((prev) => ({ ...prev, submitting: true }));
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(
        `${apiUrl}/api/events/${eventId}/nominations/${target._id}/accept`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to accept application');
      }
      setAcceptModal({ visible: false, nomination: null, submitting: false });
      setNominationFeedback(
        `${target.voterName} was accepted for ${target.ballotName}.`,
      );
      await Promise.all([fetchNominations(), fetchEvent()]);
    } catch (err) {
      alert(err.message || 'Could not accept candidate application.');
      setAcceptModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleConfirmReject = async () => {
    const target = rejectModal.nomination;
    const reason = rejectModal.reason.trim();
    if (!target) return;
    if (!reason) {
      setRejectModal((prev) => ({
        ...prev,
        error: 'Please enter a rejection reason before continuing.',
      }));
      return;
    }

    setRejectModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(
        `${apiUrl}/api/events/${eventId}/nominations/${target._id}/reject`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to reject application');
      }
      setRejectModal({
        visible: false,
        nomination: null,
        reason: '',
        error: '',
        submitting: false,
      });
      setNominationFeedback(
        `${target.voterName} was rejected for ${target.ballotName}.`,
      );
      await Promise.all([fetchNominations(), fetchEvent()]);
    } catch (err) {
      setRejectModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || 'Could not reject candidate application.',
      }));
    }
  };

  const filteredNominations = useMemo(() => {
    const query = nominationSearch.trim().toLowerCase();
    return nominations.filter((item) => {
      if (nominationFilter !== 'all' && item.status !== nominationFilter) {
        return false;
      }
      if (!query) return true;
      return (
        String(item.voterName || '').toLowerCase().includes(query) ||
        String(item.voterId || '').toLowerCase().includes(query) ||
        String(item.ballotName || '').toLowerCase().includes(query) ||
        String(item.phone || '').toLowerCase().includes(query) ||
        String(item.email || '').toLowerCase().includes(query)
      );
    });
  }, [nominationFilter, nominationSearch, nominations]);

  const applyLink = useMemo(() => getCandidateApplyLink(eventId), [eventId]);

  const formatHoursWarningLabel = (hours) => {
    if (hours === null || hours === undefined || hours <= 0) return 'soon';
    const totalMinutes = Math.max(1, Math.ceil(hours * 60));
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const hiddenState = useMemo(
    () => ({
      notStarted: accessInfo?.phase === 'before-start',
      closed: accessInfo?.phase === 'closed',
      restricted: accessInfo?.enabled && accessInfo?.allowed === false,
      open: !!event?.votingWindow?.isOpen && accessInfo?.allowed !== false,
    }),
    [accessInfo, event],
  );

  const headers = useMemo(
    () =>
      event?.selectedData && event.selectedData.length > 0
        ? getDisplayHeaders(event.selectedData[0])
        : [],
    [event],
  );

  const ballots = useMemo(() => getBallots(event), [event]);

  const getCandidateImage = (candidate, images, index) => {
    if (candidate?.candidateImage?.key || candidate?.candidateImage?.url) {
      return candidate.candidateImage;
    }

    if (candidate?.__candidateImage?.key || candidate?.__candidateImage?.url) {
      return candidate.__candidateImage;
    }

    return images?.find(
      (img) =>
        Number(img.selectedIndex) === index ||
        Number(img.candidateIndex) === index ||
        Number(img.fileRowIndex) === index,
    );
  };

  if (loading) {
    return (
      <div className='vote-public-shell'>
        <div className='vote-state-card'>Loading voting event...</div>
      </div>
    );
  }

  if (error && !event) {
    return (
      <div className='vote-public-shell'>
        <div className='vote-state-card vote-state-card--error'>
          <div>Error: {error}</div>
          {accessInfo?.message && <p>{accessInfo.message}</p>}
        </div>
      </div>
    );
  }

  if (!event) {
    return (
      <div className='vote-public-shell'>
        <div className='vote-state-card'>Voting event not found.</div>
      </div>
    );
  }

  const votingStatus =
    event.votingWindow?.phase === 'before-start'
      ? 'Not started'
      : event.votingWindow?.phase === 'closed'
        ? 'Closed'
        : event.votingWindow?.phase === 'buffer'
          ? 'Buffer'
          : 'Open';

  return (
    <main className='vote-public-shell'>
      <PageTitle
        title={
          event?.name
            ? `${event.name} | PrivateVoting`
            : 'Voting Event | PrivateVoting'
        }
      />
      <div className='apply-top-strip'>
        <div className='dash-topbar__left'>
          {canReviewNominations && (
            <button
              type='button'
              className='dash-chip dash-chip--button'
              onClick={() => navigate('/voters')}
            >
              <FiArrowLeft /> Voting Events
            </button>
          )}
          <span
            className={`dash-chip ${
              hiddenState.open
                ? 'dash-chip--live'
                : hiddenState.notStarted
                  ? 'dash-chip--amber'
                  : ''
            }`}
          >
            <span className='dash-live-dot' aria-hidden='true' />
            Status: {votingStatus}
          </span>
        </div>

        <div className='dash-topbar__right'>
          {hiddenState.notStarted && (
            <a
              href={applyLink}
              target='_blank'
              rel='noopener noreferrer'
              className='work-button work-button--accent work-button--small'
              style={{ textDecoration: 'none' }}
            >
              <FiUserCheck /> Apply as Candidate
            </a>
          )}
          {hiddenState.open && accessInfo?.allowed !== false && (
            <button
              type='button'
              className='work-button work-button--primary work-button--small'
              onClick={() => navigate(`/voting/${eventId}/start`)}
            >
              <FiPlay /> Start Voting
            </button>
          )}
          {canReviewNominations && (
            <ActionMenu
              label='Event admin actions'
              badgeCount={
                !nominationMeta.votingStarted ? nominationCounts.pending : 0
              }
              items={[
                !nominationMeta.votingStarted && {
                  id: 'open-apply',
                  label: 'Open Candidate Apply Form',
                  icon: <FiExternalLink />,
                  href: applyLink,
                  tone: 'green',
                },
                !nominationMeta.votingStarted && {
                  id: 'copy-apply',
                  label: copiedApplyLink
                    ? 'Apply Link Copied'
                    : 'Copy Candidate Apply Link',
                  icon: copiedApplyLink ? <FiCheck /> : <FiCopy />,
                  onClick: () => {
                    navigator.clipboard?.writeText(applyLink);
                    setCopiedApplyLink(true);
                    setTimeout(() => setCopiedApplyLink(false), 2000);
                  },
                },
                !nominationMeta.votingStarted && {
                  id: 'edit-event',
                  label: 'Edit Voting Event',
                  icon: <FiEdit3 />,
                  tone: 'amber',
                  onClick: () =>
                    navigate('/create-event', {
                      state: { editEventId: eventId },
                    }),
                },
                {
                  id: 'view-results',
                  label: 'View Results',
                  icon: <FiTrendingUp />,
                  tone: 'green',
                  onClick: () => navigate(`/results/${eventId}`),
                },
                {
                  id: 'go-dashboard',
                  label: 'Back to Dashboard',
                  icon: <FiArrowLeft />,
                  onClick: () => navigate('/dashboard'),
                },
              ]}
            />
          )}
        </div>
      </div>

      <section className='vote-hero'>
        <div>
          <div className='vote-hero-identity'>
            {orgLogo ? (
              <img
                src={orgLogo}
                alt={orgName || 'Organization logo'}
                className='vote-org-logo'
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
            ) : (
              <span className='vote-image-placeholder'>
                <FiImage />
              </span>
            )}
            <div>
              <span className='vote-kicker'>
                <FiUsers /> Voting Event
              </span>
              <h1>{orgName || event.name}</h1>
            </div>
          </div>
        </div>
        <div className='vote-hero-card'>
          <span>
            <FiCalendar /> {event.date}
          </span>
          <strong>
            <FiClock /> {event.startTime} - {event.stopTime}
          </strong>
        </div>
      </section>

      {canReviewNominations && (
        <section className='vote-card' style={{ marginBottom: 18 }}>
          {nominationMeta.warning24h && (
            <div className='dash-warning-banner'>
              <div className='dash-warning-banner__content'>
                <span className='dash-warning-banner__icon'>
                  <FiAlertTriangle />
                </span>
                <div>
                  <strong>
                    Action Required: Voting starts in{' '}
                    {formatHoursWarningLabel(nominationMeta.hoursUntilStart)}
                  </strong>
                  <p>
                    You have{' '}
                    <strong>{nominationCounts.pending}</strong> pending
                    candidate application
                    {nominationCounts.pending === 1 ? '' : 's'}. Review and
                    accept or reject them below before voting starts &mdash; any
                    unreviewed applications will be auto-accepted when voting
                    begins.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className='vote-card-header'>
            <div>
              <span className='vote-kicker'>
                <FiUserCheck /> Candidate Applications
              </span>
              <h2>Candidate Nominations Review</h2>
              {!nominationMeta.votingStarted && (
                <p style={{ margin: '6px 0 0', color: '#667066' }}>
                  Share the enrollment link with voters:{' '}
                  <a
                    href={applyLink}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='work-link'
                  >
                    <FiExternalLink /> {applyLink}
                  </a>
                </p>
              )}
            </div>
            {!nominationMeta.votingStarted && (
              <button
                type='button'
                className={`dash-action-btn ${
                  copiedApplyLink
                    ? 'dash-action-btn--copied'
                    : 'dash-action-btn--neutral'
                }`}
                onClick={() => {
                  navigator.clipboard?.writeText(applyLink);
                  setCopiedApplyLink(true);
                  setTimeout(() => setCopiedApplyLink(false), 2000);
                }}
              >
                {copiedApplyLink ? <FiCheck /> : <FiCopy />}
                {copiedApplyLink ? 'Copied Apply Link' : 'Copy Apply Link'}
              </button>
            )}
          </div>

          <div className='dash-filter-row'>
            <div className='dash-filter-pills'>
              {[
                { key: 'all', label: `All (${nominationCounts.total})` },
                {
                  key: 'pending',
                  label: `Pending (${nominationCounts.pending})`,
                },
                {
                  key: 'accepted',
                  label: `Accepted (${nominationCounts.accepted})`,
                },
                {
                  key: 'rejected',
                  label: `Rejected (${nominationCounts.rejected})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type='button'
                  className={`dash-filter-pill ${
                    nominationFilter === tab.key ? 'is-active' : ''
                  }`}
                  onClick={() => setNominationFilter(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type='text'
              className='work-search-input'
              placeholder='Search applicant, ID, post...'
              value={nominationSearch}
              onChange={(e) => setNominationSearch(e.target.value)}
            />
          </div>

          {nominationFeedback && (
            <div
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 14,
                background: 'rgba(31, 122, 77, 0.1)',
                border: '1px solid rgba(31, 122, 77, 0.24)',
                color: '#1f7a4d',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              {nominationFeedback}
            </div>
          )}

          {filteredNominations.length === 0 ? (
            <div className='work-empty'>
              No candidate applications found in this view yet.
            </div>
          ) : (
            <div className='work-table-wrap'>
              <table className='work-table dash-events-table'>
                <thead>
                  <tr>
                    <th className='dash-table-index'>#</th>
                    <th>Applicant</th>
                    <th>Applied Post</th>
                    <th>Contact</th>
                    <th>Address &amp; Pincode</th>
                    <th>Photo</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNominations.map((item, idx) => {
                    const photoUrl = item.candidateImage
                      ? resolveStoredImageUrl(
                          item.candidateImage,
                          s3BucketUrl,
                          apiUrl,
                        ) || item.candidateImage.url
                      : '';

                    return (
                      <tr key={item._id}>
                        <td className='dash-table-index'>{idx + 1}</td>
                        <td>
                          <div className='dash-table-event-name'>
                            <strong>{item.voterName}</strong>
                            <p>Voter ID: {item.voterId}</p>
                            {item.manifesto && <p>{item.manifesto}</p>}
                          </div>
                        </td>
                        <td>
                          <strong>{item.ballotName || 'Voting Post'}</strong>
                        </td>
                        <td>
                          <div className='dash-table-ballots'>
                            <strong>{item.phone}</strong>
                            <span>{item.email}</span>
                          </div>
                        </td>
                        <td>
                          <div className='dash-table-event-name'>
                            <p style={{ maxWidth: 220 }}>{item.address}</p>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: '#667066',
                              }}
                            >
                              PIN: {item.pincode}
                            </span>
                          </div>
                        </td>
                        <td>
                          {photoUrl ? (
                            <img
                              src={photoUrl}
                              alt={item.voterName}
                              className='vote-candidate-image'
                            />
                          ) : (
                            <span className='vote-no-image'>
                              <FiImage /> None
                            </span>
                          )}
                        </td>
                        <td>
                          <div className='dash-table-ballots'>
                            <span
                              className={`dash-phase-badge ${
                                item.status === 'accepted'
                                  ? 'dash-phase-badge--open'
                                  : item.status === 'rejected'
                                    ? 'dash-phase-badge--closed'
                                    : 'dash-phase-badge--buffer'
                              }`}
                              style={{ width: 'fit-content' }}
                            >
                              {item.status === 'accepted'
                                ? item.autoAccepted
                                  ? 'Auto-Accepted'
                                  : 'Accepted'
                                : item.status === 'rejected'
                                  ? 'Rejected'
                                  : 'Pending'}
                            </span>
                            {item.status === 'rejected' &&
                              item.rejectionReason && (
                                <span style={{ color: '#c44536' }}>
                                  Reason: {item.rejectionReason}
                                </span>
                              )}
                          </div>
                        </td>
                        <td>
                          {!nominationMeta.votingStarted ? (
                            <ActionMenu
                              label={`Review actions for ${item.voterName}`}
                              items={[
                                item.status !== 'accepted' && {
                                  id: 'accept',
                                  label: 'Accept Candidate',
                                  icon: <FiCheck />,
                                  tone: 'green',
                                  onClick: () =>
                                    setAcceptModal({
                                      visible: true,
                                      nomination: item,
                                      submitting: false,
                                    }),
                                },
                                item.status !== 'rejected' && {
                                  id: 'reject',
                                  label: 'Reject Application',
                                  icon: <FiX />,
                                  tone: 'danger',
                                  onClick: () =>
                                    setRejectModal({
                                      visible: true,
                                      nomination: item,
                                      reason: '',
                                      submitting: false,
                                    }),
                                },
                              ]}
                            />
                          ) : (
                            <span
                              style={{
                                fontSize: 12,
                                color: '#667066',
                                fontWeight: 700,
                              }}
                            >
                              Locked (Voting Started)
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section
        className={`vote-access-banner ${
          accessInfo?.enabled
            ? 'vote-access-banner--restricted'
            : 'vote-access-banner--open'
        }`}
      >
        <div>
          <span className='vote-kicker'>
            {hiddenState.notStarted
              ? 'Voting not started'
              : hiddenState.closed
                ? 'Voting closed'
                : accessInfo?.enabled
                  ? 'Restricted access'
                  : 'Open access'}
          </span>
          <strong>
            {hiddenState.notStarted
              ? 'Voting has not started yet.'
              : hiddenState.closed
                ? 'Voting time is over.'
                : accessInfo?.enabled
                  ? accessInfo.allowed
                    ? 'This voting link is restricted to one IP address.'
                    : 'This voting link is restricted from this IP address.'
                  : 'This voting link is open to all IP addresses.'}
          </strong>
        </div>
        <p>
          {accessInfo?.message ||
            (hiddenState.notStarted || hiddenState.closed
              ? 'Voting access is controlled by the configured event window.'
              : 'IP restriction is disabled for this voting link.')}
        </p>
      </section>

      <section className='vote-summary-grid'>
        <div className='vote-summary-card'>
          <FiUsers />
          <span>Voting Posts</span>
          <strong>{ballots.length || 0}</strong>
        </div>
        <div className='vote-summary-card'>
          <FiCalendar />
          <span>Date</span>
          <strong>{event.date}</strong>
        </div>
        <div className='vote-summary-card'>
          <FiClock />
          <span>Status</span>
          <strong>{votingStatus}</strong>
        </div>
      </section>

      {bufferHistory && bufferHistory.length > 0 && (
        <section className='vote-card vote-buffer-section'>
          <div className='vote-card-header'>
            <div>
              <span className='vote-kicker'>Buffer Extensions</span>
              <h2>Buffer History</h2>
            </div>
          </div>
          <div className='vote-table-wrap'>
            <table className='vote-table'>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Minutes Added</th>
                  <th>Added By</th>
                </tr>
              </thead>
              <tbody>
                {bufferHistory.map((entry, idx) => (
                  <tr key={idx}>
                    <td>{new Date(entry.createdAt).toLocaleString()}</td>
                    <td>{entry.bufferMinutes}</td>
                    <td className='actor-cell'>
                      {entry.createdBy?.name ||
                        entry.createdBy?.email ||
                        'System'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className='vote-card'>
        <div className='vote-card-header'>
          <div>
            <span className='vote-kicker'>Ballot Preview</span>
            <h2>Candidates</h2>
          </div>
          {hiddenState.open && accessInfo?.allowed !== false && (
            <button
              className='vote-primary-button'
              onClick={() => navigate(`/voting/${eventId}/start`)}
            >
              <FiPlay /> Start Voting
            </button>
          )}
        </div>

        {hiddenState.notStarted && (
          <div className='vote-state-card'>Voting has not started yet.</div>
        )}

        {hiddenState.closed && (
          <div className='vote-state-card'>Voting time is over.</div>
        )}

        {ballots.length > 0 ? (
          <div className='vote-card-list'>
            {ballots.map((ballot, ballotIndex) => {
              const ballotHeaders =
                ballot?.selectedData && ballot.selectedData.length > 0
                  ? getDisplayHeaders(ballot.selectedData[0])
                  : headers;
              return (
                <article className='vote-card' key={ballot.ballotId || ballotIndex}>
                  <div className='vote-card-header'>
                    <div>
                      <span className='vote-kicker'>Voting Post {ballotIndex + 1}</span>
                      <h3>{ballot.name || `Voting Post ${ballotIndex + 1}`}</h3>
                      <p>{ballot.description}</p>
                    </div>
                    <strong>{ballot.selectedData?.length || 0} candidates</strong>
                  </div>
                  {ballot.selectedData && ballot.selectedData.length > 0 ? (
                    <div className='vote-table-wrap'>
                      <table className='vote-table'>
                        <thead>
                          <tr>
                            {ballotHeaders.map((header) => (
                              <th key={header}>{header}</th>
                            ))}
                            <th>Image</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ballot.selectedData.map((candidate, index) => {
                            const image = getCandidateImage(
                              candidate,
                              ballot.candidateImages,
                              index,
                            );
                            const imageUrl = resolveStoredImageUrl(
                              image,
                              s3BucketUrl,
                              process.env.REACT_APP_API_URL,
                            );
                            return (
                              <tr key={index}>
                                {ballotHeaders.map((header) => (
                                  <td key={header} data-label={header}>
                                    {candidate[header]}
                                  </td>
                                ))}
                                <td data-label='Image'>
                                  {imageUrl ? (
                                    <img
                                      src={imageUrl}
                                      alt={`Candidate ${index + 1}`}
                                      className='vote-candidate-image'
                                      onError={(e) => {
                                        e.target.style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <span className='vote-no-image'>
                                      <FiImage /> No image
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className='vote-state-card'>
                      No candidates configured for this voting post.
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className='vote-state-card'>
            No candidates available for this voting event.
          </div>
        )}

        {hiddenState.open ? (
          <div className='vote-closed-note'>
            Voting is available until{' '}
            {event.votingWindow?.effectiveEndDateTime
              ? new Date(
                  event.votingWindow.effectiveEndDateTime,
                ).toLocaleString([], {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : `${event.date} ${event.stopTime}`}
            .
          </div>
        ) : hiddenState.notStarted ? (
          <div className='vote-closed-note'>Voting has not started yet.</div>
        ) : hiddenState.restricted ? (
          <div className='vote-closed-note vote-closed-note--restricted'>
            Voting is restricted from this IP address.
          </div>
        ) : (
          <div className='vote-closed-note'>Voting time is over.</div>
        )}

        {accessInfo?.enabled && accessInfo.allowed === false && (
          <div className='vote-closed-note vote-closed-note--restricted'>
            Only {accessInfo.allowedIp || 'the configured IP'} can open this
            voting link.
          </div>
        )}
      </section>

      <Popup
        visible={acceptModal.visible}
        title='Accept Candidate Application'
        onClose={() =>
          setAcceptModal({ visible: false, nomination: null, submitting: false })
        }
        onConfirm={handleConfirmAccept}
        confirmLabel={acceptModal.submitting ? 'Accepting...' : 'Accept Candidate'}
        confirmTone='primary'
        confirmDisabled={acceptModal.submitting}
        cancelLabel='Cancel'
      >
        {acceptModal.nomination && (
          <p>
            Are you sure you want to accept{' '}
            <strong>{acceptModal.nomination.voterName}</strong> (ID:{' '}
            <strong>{acceptModal.nomination.voterId}</strong>) as a candidate for{' '}
            <strong>{acceptModal.nomination.ballotName}</strong>?
          </p>
        )}
      </Popup>

      <Popup
        visible={rejectModal.visible}
        title='Reject Candidate Application'
        onClose={() =>
          setRejectModal({
            visible: false,
            nomination: null,
            reason: '',
            error: '',
            submitting: false,
          })
        }
        onConfirm={handleConfirmReject}
        confirmLabel={rejectModal.submitting ? 'Rejecting...' : 'Reject Application'}
        confirmTone='danger'
        confirmDisabled={rejectModal.submitting}
        cancelLabel='Cancel'
      >
        {rejectModal.nomination && (
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>
              Please enter a reason for rejecting{' '}
              <strong>{rejectModal.nomination.voterName}</strong> (ID:{' '}
              <strong>{rejectModal.nomination.voterId}</strong>) for{' '}
              <strong>{rejectModal.nomination.ballotName}</strong>:
            </p>
            <textarea
              value={rejectModal.reason}
              onChange={(e) =>
                setRejectModal((prev) => ({
                  ...prev,
                  reason: e.target.value,
                  error: '',
                }))
              }
              rows={4}
              placeholder='Enter reason for rejection...'
            />
            {rejectModal.error && (
              <div style={{ color: '#c44536', fontSize: 13, fontWeight: 800 }}>
                {rejectModal.error}
              </div>
            )}
          </div>
        )}
      </Popup>
    </main>
  );
};

export default Voting;
