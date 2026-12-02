import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import ActionMenu from '../../components/ActionMenu';
import './Workspace.css';
import './Dashboard.css';
import {
  FiCalendar,
  FiCheck,
  FiClock,
  FiCopy,
  FiExternalLink,
  FiRefreshCw,
  FiTrendingUp,
} from 'react-icons/fi';
import {
  EVENT_STATUS_META,
  buildVotesByEventMap,
  formatEventDate,
  getEventCounts,
  getNormalizedPhase,
  handleUnauthorizedResponse,
} from '../../utils/eventSummary';

const Results = ({ setIsAuthenticated }) => {
  const [events, setEvents] = useState([]);
  const [eventHistory, setEventHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedEventId, setCopiedEventId] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchEvents = async () => {
      setLoading(true);
      setError(null);
      try {
        const apiUrl = process.env.REACT_APP_API_URL;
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
          throw new Error('Failed to fetch voting events');
        }
        const data = await eventsRes.value.json();
        setEvents(Array.isArray(data) ? data : []);

        if (historyRes.status === 'fulfilled' && historyRes.value.ok) {
          const historyData = await historyRes.value.json();
          setEventHistory(Array.isArray(historyData) ? historyData : []);
        }
      } catch (err) {
        setError('Failed to load voting events. Please try again later.');
        console.error('Error fetching events for results:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchEvents();
    const interval = setInterval(fetchEvents, 60000);
    return () => clearInterval(interval);
  }, [navigate, setIsAuthenticated]);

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

  const votesByEventId = useMemo(
    () => buildVotesByEventMap(eventHistory),
    [eventHistory],
  );

  const filteredEvents = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return events.filter((event) => {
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
  }, [events, searchQuery, statusFilter]);

  return (
    <div className='work-shell'>
      <Sidebar setIsAuthenticated={setIsAuthenticated} />
      <main className='work-page'>
        <header className='dash-topbar'>
          <div className='dash-topbar__left'>
            <span className='dash-chip'>
              <FiTrendingUp /> {events.length} Voting Events
            </span>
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
              onClick={() => navigate('/voters')}
            >
              Voting Events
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

        <section className='work-hero'>
          <div>
            <span className='work-kicker'>Verified Election Results</span>
            <h1>Election Results & Analytics</h1>
            <span className='work-hero-rule' />
            <p>
              Select any voting event below to view its live vote counts,
              candidate results, and audit reports.
            </p>
          </div>
          <div className='work-hero-art' aria-hidden='true'>
            <div className='work-vote-badge'>
              <span>RESULTS</span>
              <FiTrendingUp />
            </div>
          </div>
        </section>

        <section className='work-panel'>
          <div className='work-panel__header work-panel__header--row'>
            <div>
              <span className='work-kicker'>Select Event</span>
              <h2>All Voting Results</h2>
            </div>
            <span className='work-status-pill'>
              {filteredEvents.length} shown
            </span>
          </div>

          {events.length > 0 && (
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
                  : 'No voting events available.'}
              </strong>
              <span>
                {searchQuery || statusFilter !== 'all'
                  ? 'Try searching with a different keyword or status.'
                  : 'All voting results will appear here when events are created.'}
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
                    <th>Status</th>
                    <th>Ballots</th>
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
                      <tr
                        key={event.id}
                        className='dash-table-row--clickable'
                        onClick={() => handleViewResults(event.id)}
                      >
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
                          </div>
                        </td>
                        <td>
                          <span
                            className={`dash-phase-badge ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td>
                          <div className='dash-table-ballots'>
                            <strong>
                              {postCount} {postCount === 1 ? 'Post' : 'Posts'}
                            </strong>
                            <span>{candidateCount} candidates</span>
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
                        <td onClick={(e) => e.stopPropagation()}>
                          <ActionMenu
                            label={`Actions for ${event.name}`}
                            items={[
                              {
                                id: 'view-results',
                                label: 'View Results',
                                icon: <FiTrendingUp />,
                                tone: 'green',
                                onClick: () => handleViewResults(event.id),
                              },
                              event.link && {
                                id: 'vote-link',
                                label: 'Open Vote Link',
                                icon: <FiExternalLink />,
                                href: event.link,
                              },
                              event.link && {
                                id: 'copy-link',
                                label: isCopied
                                  ? 'Vote Link Copied'
                                  : 'Copy Vote Link',
                                icon: isCopied ? <FiCheck /> : <FiCopy />,
                                onClick: () => handleCopyVotingLink(event),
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

        <p className='work-copyright'>
          &copy; {new Date().getFullYear()} Private Voting. All rights reserved.
        </p>
      </main>
    </div>
  );
};

export default Results;
