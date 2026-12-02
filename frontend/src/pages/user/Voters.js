import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import Popup from '../../components/Popup';
import ActionMenu from '../../components/ActionMenu';
import Footer from '../../components/Footer';
import { FaUsers } from 'react-icons/fa';
import {
  FiAlertTriangle,
  FiCalendar,
  FiCheck,
  FiClock,
  FiCopy,
  FiEdit3,
  FiExternalLink,
  FiRefreshCw,
  FiTrash2,
  FiTrendingUp,
  FiUserCheck,
} from 'react-icons/fi';
import './Workspace.css';
import './Dashboard.css';
import {
  EVENT_STATUS_META,
  buildVotesByEventMap,
  formatEventDate,
  get24HourNominationWarning,
  getCandidateApplyLink,
  getEventCounts,
  getNormalizedPhase,
  handleUnauthorizedResponse,
} from '../../utils/eventSummary';

const Voters = ({ setIsAuthenticated }) => {
  const [activeEvents, setActiveEvents] = useState([]);
  const [eventHistory, setEventHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedEventId, setCopiedEventId] = useState(null);
  const [copiedApplyEventId, setCopiedApplyEventId] = useState(null);
  const [popup, setPopup] = useState({
    visible: false,
    title: '',
    message: '',
    onConfirm: null,
    hideCancel: false,
    confirmLabel: 'OK',
    cancelLabel: 'Cancel',
    children: null,
  });
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [bufferLoadingId, setBufferLoadingId] = useState(null);
  const navigate = useNavigate();
  const apiUrl = process.env.REACT_APP_API_URL;
  const role = localStorage.getItem('role') || 'admin';
  const isSuperAdmin = role === 'admin';

  useEffect(() => {
    const fetchActiveEvents = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = localStorage.getItem('token');
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        };

        const [eventsRes, historyRes] = await Promise.allSettled([
          fetch(`${apiUrl}/api/events`, { method: 'GET', headers }),
          fetch(`${apiUrl}/api/event-history`, { method: 'GET', headers }),
        ]);

        if (eventsRes.status !== 'fulfilled' || !eventsRes.value.ok) {
          if (
            eventsRes.status === 'fulfilled' &&
            handleUnauthorizedResponse(eventsRes.value, navigate, setIsAuthenticated)
          ) {
            return;
          }
          throw new Error('Failed to fetch events');
        }
        const events = await eventsRes.value.json();
        const sortedEvents = (Array.isArray(events) ? events : []).sort(
          (a, b) => {
            const dateA = new Date(`${a.date}T${a.startTime}`);
            const dateB = new Date(`${b.date}T${b.startTime}`);
            return dateB - dateA;
          },
        );
        setActiveEvents(sortedEvents);

        if (historyRes.status === 'fulfilled' && historyRes.value.ok) {
          const historyData = await historyRes.value.json();
          setEventHistory(Array.isArray(historyData) ? historyData : []);
        }
      } catch (err) {
        setError('Failed to load events. Please try again later.');
        console.error('Error fetching events:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchActiveEvents();
    const interval = setInterval(() => {
      fetchActiveEvents();
    }, 60000);
    return () => clearInterval(interval);
  }, [apiUrl, navigate, setIsAuthenticated]);

  const handleDeleteEvent = (eventId) => {
    setDeleteTargetId(eventId);
    setDeleteReason('');
    setDeleteModalVisible(true);
  };

  const performDeleteEvent = async (eventId, reason) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${apiUrl}/api/events/${eventId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to delete event');
      }

      setActiveEvents((prev) => prev.filter((event) => event.id !== eventId));
      setDeleteModalVisible(false);
      setDeleteTargetId(null);
      setDeleteReason('');

      setPopup({
        visible: true,
        title: 'Deleted',
        message: 'The voting event has been deleted successfully.',
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
    } catch (err) {
      console.error('Failed to delete event:', err);
      setPopup({
        visible: true,
        title: 'Error',
        message: err.message || 'Failed to delete event.',
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
    }
  };

  const shouldShowAddBufferButton = (event) => {
    try {
      const now = new Date();
      const effectiveEnd = event?.votingWindow?.effectiveEndDateTime
        ? new Date(event.votingWindow.effectiveEndDateTime)
        : event?.stopTime && event?.date
          ? new Date(`${event.date}T${event.stopTime}`)
          : null;
      if (!effectiveEnd || Number.isNaN(effectiveEnd.getTime())) return false;

      const oneHourBefore = new Date(effectiveEnd.getTime() - 60 * 60 * 1000);
      return now >= oneHourBefore && now < effectiveEnd;
    } catch {
      return false;
    }
  };

  const getTimeRemaining = (event) => {
    try {
      const now = new Date();
      const effectiveEnd = event?.votingWindow?.effectiveEndDateTime
        ? new Date(event.votingWindow.effectiveEndDateTime)
        : event?.stopTime && event?.date
          ? new Date(`${event.date}T${event.stopTime}`)
          : null;
      if (!effectiveEnd || Number.isNaN(effectiveEnd.getTime())) return null;

      const diffMs = effectiveEnd.getTime() - now.getTime();
      if (diffMs <= 0) return null;

      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      return hours > 0 ? `${hours}h ${minutes}m left` : `${minutes}m left`;
    } catch {
      return null;
    }
  };

  const handleAddBufferTime = async (targetEventId) => {
    setBufferLoadingId(targetEventId);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(
        `${apiUrl}/api/events/${targetEventId}/buffer-time`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ hours: 0, minutes: 15 }),
        },
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to add buffer time');
      }

      if (data?.event) {
        setActiveEvents((prev) =>
          prev.map((event) =>
            event.id === targetEventId ? { ...event, ...data.event } : event,
          ),
        );
      }

      setPopup({
        visible: true,
        title: 'Buffer Added',
        message: '15 minutes buffer time added successfully.',
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
    } catch (err) {
      console.error('Failed to add buffer time:', err);
      setPopup({
        visible: true,
        title: 'Buffer Add Failed',
        message: err.message || 'Failed to add buffer time.',
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
    } finally {
      setBufferLoadingId(null);
    }
  };

  const handleConfirmAddBuffer = (eventId) => {
    if (bufferLoadingId === eventId) return;
    setPopup({
      visible: true,
      title: 'Add Buffer Time',
      message:
        'Are you sure you want to add 15 minutes buffer time to this voting event?',
      onConfirm: async () => {
        setPopup((p) => ({ ...p, visible: false }));
        await handleAddBufferTime(eventId);
      },
      confirmLabel: 'Add Buffer',
      cancelLabel: 'Cancel',
      hideCancel: false,
    });
  };

  const handleEditEvent = (event) => {
    const start = new Date(`${event.date}T${event.startTime}`);
    if (!Number.isNaN(start.getTime()) && start <= new Date()) {
      setPopup({
        visible: true,
        title: 'Cannot Edit Event',
        message: 'Event has already started and cannot be edited.',
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
      return;
    }
    navigate('/create-event', { state: { editEventId: event.id } });
  };

  const handleViewResults = (eventId) => {
    navigate(`/results/${eventId}`);
  };

  const handleCopyVotingLink = async (event) => {
    if (!event?.link) return;
    try {
      await navigator.clipboard.writeText(event.link);
      setCopiedEventId(event.id);
      setTimeout(() => {
        setCopiedEventId((prev) => (prev === event.id ? null : prev));
      }, 2000);
    } catch (err) {
      console.error('Failed to copy voting link:', err);
    }
  };

  const handleCopyApplyLink = async (eventId) => {
    try {
      await navigator.clipboard.writeText(getCandidateApplyLink(eventId));
      setCopiedApplyEventId(eventId);
      setTimeout(() => {
        setCopiedApplyEventId((prev) => (prev === eventId ? null : prev));
      }, 2000);
    } catch (err) {
      console.error('Failed to copy application link:', err);
    }
  };

  const warning24hEvents = useMemo(
    () =>
      activeEvents
        .map((event) => ({ event, ...get24HourNominationWarning(event) }))
        .filter((item) => item.hasWarning),
    [activeEvents],
  );

  const votesByEventId = useMemo(
    () => buildVotesByEventMap(eventHistory),
    [eventHistory],
  );

  const filteredEvents = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return activeEvents.filter((event) => {
      const phase = getNormalizedPhase(event);
      const mappedFilter = phase === 'before-start' ? 'upcoming' : phase;
      const matchesStatus =
        statusFilter === 'all' || mappedFilter === statusFilter;
      if (!matchesStatus) return false;

      if (!query) return true;
      return (
        (event.name && event.name.toLowerCase().includes(query)) ||
        (event.description && event.description.toLowerCase().includes(query)) ||
        (event.date && String(event.date).toLowerCase().includes(query))
      );
    });
  }, [activeEvents, searchQuery, statusFilter]);

  const getWindowMessage = (phase) => {
    if (phase === 'before-start') return 'Voting has not started yet.';
    if (phase === 'closed') return 'Voting time is over.';
    if (phase === 'buffer') return 'Buffer period active.';
    return 'Voting active.';
  };

  return (
    <div className='work-shell'>
      <Sidebar setIsAuthenticated={setIsAuthenticated} />
      <main className='work-page'>
        <header className='dash-topbar'>
          <div className='dash-topbar__left'>
            <span className='dash-chip'>
              <FaUsers /> {activeEvents.length} Voting Events
            </span>
            {warning24hEvents.length > 0 && (
              <span className='dash-chip dash-chip--amber'>
                <FiAlertTriangle /> {warning24hEvents.length} Need Review
              </span>
            )}
          </div>
          <div className='dash-topbar__right'>
            <button
              type='button'
              className='dash-chip dash-chip--button'
              onClick={() => navigate('/dashboard')}
            >
              Dashboard
            </button>
            <button
              type='button'
              className='dash-chip dash-chip--button'
              onClick={() => navigate('/results')}
            >
              <FiTrendingUp /> Results
            </button>
            <button
              type='button'
              className='work-button work-button--primary work-button--small'
              onClick={() => navigate('/create-event')}
            >
              + Create Voting
            </button>
          </div>
        </header>

        <section className='work-hero work-hero--manage'>
          <div>
            <span className='work-kicker'>
              <FaUsers /> Voting Events
            </span>
            <h1>Voting Events</h1>
            <p>
              Monitor voting events, voter counts, and live window status from
              one workspace.
            </p>
          </div>
        </section>

        {warning24hEvents.length > 0 && (
          <section className='dash-warning-banner' role='alert'>
            <div className='dash-warning-banner__content'>
              <span className='dash-warning-banner__icon'>
                <FiAlertTriangle />
              </span>
              <div>
                <strong>
                  24-Hour Warning: Pending Candidate Applications Require Review
                </strong>
                <p>
                  {warning24hEvents.map((item, idx) => (
                    <span key={item.event.id}>
                      {idx > 0 ? ' • ' : ''}
                      <strong>{item.event.name}</strong> starts in{' '}
                      <strong>{item.hoursLeftLabel}</strong> (
                      {item.pendingCount} pending)
                    </span>
                  ))}
                  . Please accept or reject before voting starts &mdash; any
                  unreviewed applications will be auto-accepted when voting
                  begins.
                </p>
              </div>
            </div>
            <div className='dash-table-actions'>
              {warning24hEvents.map((item) => (
                <button
                  key={item.event.id}
                  type='button'
                  className='dash-action-btn dash-action-btn--primary'
                  onClick={() => navigate(`/voting/${item.event.id}`)}
                >
                  <FiUserCheck /> Review {item.event.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className='work-panel'>
          <div className='work-panel__header work-panel__header--row'>
            <div>
              <span className='work-kicker'>Configured</span>
              <h2>Voting Events</h2>
            </div>
            <span className='work-status-pill'>
              {filteredEvents.length} shown
            </span>
          </div>

          {activeEvents.length > 0 && (
            <div className='dash-filter-row'>
              <div className='dash-filter-pills'>
                {[
                  { key: 'all', label: 'All' },
                  { key: 'open', label: 'Live' },
                  { key: 'buffer', label: 'Buffer' },
                  { key: 'upcoming', label: 'Upcoming' },
                  { key: 'closed', label: 'Completed' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type='button'
                    className={`dash-filter-pill ${
                      statusFilter === tab.key ? 'is-active' : ''
                    }`}
                    onClick={() => setStatusFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className='work-search-bar'>
                <input
                  type='text'
                  className='work-search-input'
                  placeholder='Search by event name or date...'
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className='work-empty'>
              <FiRefreshCw className='dash-spin' /> Loading voting events...
            </div>
          ) : error ? (
            <div className='work-empty work-empty--error'>{error}</div>
          ) : filteredEvents.length === 0 ? (
            <div className='work-empty'>
              <FiExternalLink />
              <strong>
                {searchQuery || statusFilter !== 'all'
                  ? 'No voting events match your filter.'
                  : 'No voting events yet. Create one to get started.'}
              </strong>
              <span>
                {searchQuery || statusFilter !== 'all'
                  ? 'Try searching with a different keyword or status.'
                  : 'All voting events will appear here when configured.'}
              </span>
            </div>
          ) : (
            <div className='work-table-wrap'>
              <table className='work-table dash-events-table'>
                <thead>
                  <tr>
                    <th className='dash-table-index'>#</th>
                    <th>Event</th>
                    <th>Schedule</th>
                    <th>Window Status</th>
                    <th>Voters &amp; Ballots</th>
                    <th>Turnout</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEvents.map((event, idx) => {
                    const phase = getNormalizedPhase(event);
                    const statusMeta =
                      EVENT_STATUS_META[phase] ||
                      EVENT_STATUS_META['before-start'];
                    const { postCount, candidateCount, voterCount } =
                      getEventCounts(event);
                    const votesCast = votesByEventId.get(event.id) || 0;
                    const turnoutPct =
                      voterCount > 0
                        ? Math.min(
                            100,
                            Math.round((votesCast / voterCount) * 100),
                          )
                        : 0;
                    const isCopied = copiedEventId === event.id;

                    return (
                      <tr key={event.id}>
                        <td className='dash-table-index'>{idx + 1}</td>
                        <td>
                          <div className='dash-table-event-name'>
                            <strong>{event.name}</strong>
                            {event.description && <p>{event.description}</p>}
                          </div>
                        </td>
                        <td>
                          <div className='dash-table-schedule'>
                            <strong>
                              <FiCalendar /> {formatEventDate(event.date)}
                            </strong>
                            <span>
                              <FiClock /> {event.startTime || 'Start'} -{' '}
                              {event.stopTime || 'End'}
                            </span>
                            {event.votingWindow?.effectiveEndDateTime && (
                              <span>
                                Ends:{' '}
                                {new Date(
                                  event.votingWindow.effectiveEndDateTime,
                                ).toLocaleString([], {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className='dash-table-ballots'>
                            <span
                              className={`dash-phase-badge ${statusMeta.badgeClass}`}
                              style={{ width: 'fit-content' }}
                            >
                              {statusMeta.label}
                            </span>
                            <span>{getWindowMessage(phase)}</span>
                          </div>
                        </td>
                        <td>
                          <div className='dash-table-ballots'>
                            <strong>{voterCount} Voters</strong>
                            <span>
                              {postCount} {postCount === 1 ? 'post' : 'posts'}{' '}
                              &middot; {candidateCount} candidates
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className='dash-table-turnout'>
                            <div className='dash-table-turnout__top'>
                              <strong>
                                {votesCast}
                                {voterCount > 0 ? ` / ${voterCount}` : ' votes'}
                              </strong>
                              {voterCount > 0 && <span>{turnoutPct}%</span>}
                            </div>
                            <div className='dash-mini-track'>
                              <div
                                className='dash-mini-fill'
                                style={{
                                  width: `${
                                    voterCount > 0
                                      ? turnoutPct
                                      : votesCast > 0
                                        ? 100
                                        : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <ActionMenu
                            label={`Actions for ${event.name}`}
                            badgeCount={
                              phase === 'before-start'
                                ? Number(event.nominationCounts?.pending || 0)
                                : 0
                            }
                            items={[
                              event.link && {
                                id: 'vote-link',
                                label: 'Open Vote Link',
                                icon: <FiExternalLink />,
                                href: event.link,
                                tone: 'green',
                              },
                              event.link && {
                                id: 'copy-vote',
                                label: isCopied
                                  ? 'Vote Link Copied'
                                  : 'Copy Vote Link',
                                icon: isCopied ? <FiCheck /> : <FiCopy />,
                                onClick: () => handleCopyVotingLink(event),
                              },
                              phase === 'before-start' && {
                                id: 'copy-apply',
                                label:
                                  copiedApplyEventId === event.id
                                    ? 'Apply Link Copied'
                                    : 'Copy Apply Link',
                                icon:
                                  copiedApplyEventId === event.id ? (
                                    <FiCheck />
                                  ) : (
                                    <FiCopy />
                                  ),
                                onClick: () => handleCopyApplyLink(event.id),
                              },
                              phase === 'before-start' && {
                                id: 'review',
                                label: 'Review Applications',
                                icon: <FiUserCheck />,
                                badge:
                                  (event.nominationCounts?.pending || 0) > 0
                                    ? event.nominationCounts.pending
                                    : undefined,
                                tone:
                                  (event.nominationCounts?.pending || 0) > 0
                                    ? 'amber'
                                    : 'default',
                                onClick: () => navigate(`/voting/${event.id}`),
                              },
                              isSuperAdmin &&
                                shouldShowAddBufferButton(event) && {
                                  id: 'buffer',
                                  label:
                                    bufferLoadingId === event.id
                                      ? 'Adding Buffer...'
                                      : `Add +15m (${getTimeRemaining(event)})`,
                                  icon: <FiClock />,
                                  tone: 'amber',
                                  disabled: bufferLoadingId === event.id,
                                  onClick: () =>
                                    handleConfirmAddBuffer(event.id),
                                },
                              {
                                id: 'edit',
                                label: 'Edit Event',
                                icon: <FiEdit3 />,
                                tone: 'amber',
                                onClick: () => handleEditEvent(event),
                              },
                              {
                                id: 'results',
                                label: 'View Results',
                                icon: <FiTrendingUp />,
                                tone: 'green',
                                onClick: () => handleViewResults(event.id),
                              },
                              {
                                id: 'delete',
                                label: 'Delete Event',
                                icon: <FiTrash2 />,
                                tone: 'danger',
                                onClick: () => handleDeleteEvent(event.id),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <Popup
          visible={popup.visible}
          title={popup.title}
          message={popup.message}
          onClose={() => setPopup((p) => ({ ...p, visible: false }))}
          onConfirm={popup.onConfirm}
          confirmLabel={popup.confirmLabel}
          cancelLabel={popup.cancelLabel}
          hideCancel={popup.hideCancel}
        >
          {popup.children}
        </Popup>

        <Popup
          visible={deleteModalVisible}
          title='Delete Voting Event'
          message={null}
          onClose={() => setDeleteModalVisible(false)}
          onConfirm={() => performDeleteEvent(deleteTargetId, deleteReason)}
          confirmLabel='Delete'
          cancelLabel='Cancel'
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label>
              Enter reason for deleting this voting event:
              <textarea
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                rows={4}
                style={{ width: '100%', marginTop: 8 }}
              />
            </label>
          </div>
        </Popup>
        <Footer />
      </main>
    </div>
  );
};

export default Voters;
