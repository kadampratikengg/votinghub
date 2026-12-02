import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Sidebar from './Sidebar';
import './Workspace.css';
import './Dashboard.css';
import Popup from '../../components/Popup';
import ActionMenu from '../../components/ActionMenu';
import { useNavigate } from 'react-router-dom';
import {
  FiActivity,
  FiAlertTriangle,
  FiArrowUpRight,
  FiBarChart2,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCopy,
  FiCreditCard,
  FiEdit3,
  FiExternalLink,
  FiLayers,
  FiList,
  FiLock,
  FiPieChart,
  FiPlusCircle,
  FiRefreshCw,
  FiShield,
  FiTrash2,
  FiTrendingUp,
  FiUser,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
} from 'react-icons/fi';
import {
  EVENT_STATUS_META as STATUS_META,
  buildVotesByEventMap,
  formatEventDate,
  get24HourNominationWarning,
  getCandidateApplyLink,
  getEventCounts,
  getNormalizedPhase,
  handleUnauthorizedResponse,
} from '../../utils/eventSummary';

const truncateLabel = (value, maxLength = 12) => {
  const text = String(value || 'Event').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
};

const Dashboard = ({ setIsAuthenticated }) => {
  const [activeEvents, setActiveEvents] = useState([]);
  const [eventHistory, setEventHistory] = useState([]);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [chartView, setChartView] = useState('events');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredBarIndex, setHoveredBarIndex] = useState(null);
  const [copiedEventId, setCopiedEventId] = useState(null);
  const [copiedApplyEventId, setCopiedApplyEventId] = useState(null);

  const navigate = useNavigate();
  const role = localStorage.getItem('role') || 'admin';
  const subUserRole = localStorage.getItem('subUserRole') || '';
  const permissions = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('permissions') || '[]');
    } catch {
      return [];
    }
  }, []);
  const canManage =
    role === 'admin' ||
    (role === 'subuser' &&
      (subUserRole === 'admin' || permissions.includes('/manage')));

  const fetchDashboardData = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const apiUrl = process.env.REACT_APP_API_URL;
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const [eventsRes, historyRes, userRes] = await Promise.allSettled([
        fetch(`${apiUrl}/api/events`, { method: 'GET', headers }),
        fetch(`${apiUrl}/api/event-history`, { method: 'GET', headers }),
        fetch(`${apiUrl}/api/users`, { method: 'GET', headers }),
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
      setActiveEvents(Array.isArray(events) ? events : []);

      if (historyRes.status === 'fulfilled' && historyRes.value.ok) {
        const history = await historyRes.value.json();
        setEventHistory(Array.isArray(history) ? history : []);
      }

      if (userRes.status === 'fulfilled' && userRes.value.ok) {
        const profile = await userRes.value.json();
        setUserProfile(profile || null);
      }

      setLastSyncedAt(new Date());
    } catch (err) {
      setError('Failed to load voting events. Please try again later.');
      console.error('Error fetching dashboard data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigate, setIsAuthenticated]);

  useEffect(() => {
    fetchDashboardData();
    const interval = setInterval(
      () => fetchDashboardData({ silent: true }),
      60000,
    );
    return () => clearInterval(interval);
  }, [fetchDashboardData]);

  const handleViewResults = (eventId) => {
    navigate(`/results/${eventId}`);
  };

  // Delete flow: open popup to collect reason, then confirm deletion
  const [showDeletePopup, setShowDeletePopup] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');

  const requestDeleteEvent = (id) => {
    setDeletingEventId(id);
    setDeleteReason('');
    setShowDeletePopup(true);
  };

  const handleConfirmDelete = async () => {
    try {
      const trimmedReason = (deleteReason || '').trim();
      if (!trimmedReason) {
        alert('Please enter a delete reason before continuing.');
        return;
      }

      const apiUrl = process.env.REACT_APP_API_URL;
      const token = localStorage.getItem('token');
      const response = await fetch(`${apiUrl}/api/events/${deletingEventId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: trimmedReason }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to delete voting event');
      }

      setActiveEvents((prevEvents) =>
        prevEvents.filter((event) => event.id !== deletingEventId),
      );
      setShowDeletePopup(false);
      setDeletingEventId(null);
      setDeleteReason('');
      fetchDashboardData({ silent: true });
    } catch (err) {
      console.error('Error deleting event:', err);
      alert(
        err.message ||
          'There was an error deleting the voting event. Please try again.',
      );
    }
  };

  const votesByEventId = useMemo(
    () => buildVotesByEventMap(eventHistory),
    [eventHistory],
  );

  const dashboardMetrics = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    let liveCount = 0;
    let bufferCount = 0;
    let upcomingCount = 0;
    let closedCount = 0;
    let totalPosts = 0;
    let totalCandidates = 0;
    let totalVoters = 0;

    const todayEvents = [];

    activeEvents.forEach((event) => {
      const phase = getNormalizedPhase(event);
      if (phase === 'open') liveCount += 1;
      else if (phase === 'buffer') bufferCount += 1;
      else if (phase === 'before-start') upcomingCount += 1;
      else closedCount += 1;

      const counts = getEventCounts(event);
      totalPosts += counts.postCount;
      totalCandidates += counts.candidateCount;
      totalVoters += counts.voterCount;

      if (event.date === today) {
        todayEvents.push(event);
      }
    });

    const totalVotesFromHistory = eventHistory.reduce(
      (sum, record) => sum + Number(record?.totalVotes || 0),
      0,
    );

    const activeNow = liveCount + bufferCount;
    const totalEvents = activeEvents.length;
    const readinessRatio =
      totalEvents > 0
        ? Math.round(((activeNow + upcomingCount) / totalEvents) * 100)
        : 100;

    return {
      todayEvents,
      liveCount,
      bufferCount,
      upcomingCount,
      closedCount,
      activeNow,
      totalEvents,
      totalPosts,
      totalCandidates,
      totalVoters,
      totalVotesFromHistory,
      readinessRatio,
    };
  }, [activeEvents, eventHistory]);

  const statusBreakdown = useMemo(() => {
    const items = [
      {
        filterKey: 'open',
        label: 'Live Voting',
        count: dashboardMetrics.liveCount,
        color: '#1f7a4d',
      },
      {
        filterKey: 'buffer',
        label: 'Buffer Active',
        count: dashboardMetrics.bufferCount,
        color: '#f4b44f',
      },
      {
        filterKey: 'upcoming',
        label: 'Upcoming',
        count: dashboardMetrics.upcomingCount,
        color: '#b8d938',
      },
      {
        filterKey: 'closed',
        label: 'Completed',
        count: dashboardMetrics.closedCount,
        color: '#355e49',
      },
    ];

    const total = items.reduce((acc, item) => acc + item.count, 0);
    if (total === 0) {
      return {
        total: 0,
        items,
        conicGradient: 'rgba(23, 33, 26, 0.08) 0% 100%',
      };
    }

    let cursor = 0;
    const segments = items
      .filter((item) => item.count > 0)
      .map((item) => {
        const pct = (item.count / total) * 100;
        const start = cursor;
        cursor += pct;
        return `${item.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
      });

    return {
      total,
      items: items.map((item) => ({
        ...item,
        percent: total > 0 ? Math.round((item.count / total) * 100) : 0,
      })),
      conicGradient: segments.join(', '),
    };
  }, [dashboardMetrics]);

  const eventChartSeries = useMemo(() => {
    const sorted = [...activeEvents].sort((a, b) => {
      const left = new Date(a.createdAt || a.date || 0).getTime();
      const right = new Date(b.createdAt || b.date || 0).getTime();
      return right - left;
    });

    const slice = sorted.slice(0, 6).reverse();
    return slice.map((event) => {
      const counts = getEventCounts(event);
      const votes = votesByEventId.get(event.id) || 0;
      const turnout =
        counts.voterCount > 0
          ? Math.min(100, Math.round((votes / counts.voterCount) * 100))
          : 0;
      return {
        id: event.id,
        name: event.name || 'Untitled',
        shortName: truncateLabel(event.name, 11),
        date: formatEventDate(event.date),
        votes,
        voters: counts.voterCount,
        candidates: counts.candidateCount,
        turnout,
      };
    });
  }, [activeEvents, votesByEventId]);

  const trendSeries = useMemo(() => {
    const byDate = new Map();
    activeEvents.forEach((event) => {
      const key = formatEventDate(event.date);
      if (!byDate.has(key)) {
        byDate.set(key, { date: key, events: 0, votes: 0 });
      }
      const entry = byDate.get(key);
      entry.events += 1;
      entry.votes += votesByEventId.get(event.id) || 0;
    });

    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-6);
  }, [activeEvents, votesByEventId]);

  const filteredAllEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return activeEvents.filter((event) => {
      const phase = getNormalizedPhase(event);
      const mappedFilter = phase === 'before-start' ? 'upcoming' : phase;
      const matchesStatus =
        statusFilter === 'all' || mappedFilter === statusFilter;
      if (!matchesStatus) return false;

      if (!query) return true;
      return (
        String(event.name || '')
          .toLowerCase()
          .includes(query) ||
        String(event.description || '')
          .toLowerCase()
          .includes(query) ||
        String(event.date || '')
          .toLowerCase()
          .includes(query)
      );
    });
  }, [activeEvents, statusFilter, searchQuery]);

  const availableCredits = Number(
    userProfile?.subscription?.votingCredits ?? 0,
  );
  const ipGuardEnabled = !!userProfile?.ipRestrictionEnabled;

  const shortcuts = useMemo(() => {
    const items = [];

    if (canManage) {
      items.push(
        {
          id: 'create-event',
          title: 'Create Voting',
          description: 'Build ballots, upload voter Excel & launch.',
          icon: <FiPlusCircle />,
          badge: 'Quick Launch',
          featured: true,
          onClick: () => navigate('/create-event'),
        },
        {
          id: 'voters',
          title: 'Voting Events',
          description: 'Review voting events, voter counts & live access.',
          icon: <FiUsers />,
          badge: `${dashboardMetrics.totalEvents} events`,
          iconTone: 'amber',
          onClick: () => navigate('/voters'),
        },
        {
          id: 'results',
          title: 'Results & Reports',
          description: 'Open vote counts, charts & PDF exports.',
          icon: <FiBarChart2 />,
          badge: `${dashboardMetrics.totalVotesFromHistory} votes`,
          onClick: () => navigate('/results'),
        },
      );
    }

    if (role === 'admin') {
      items.push(
        {
          id: 'settings',
          title: 'Security & Sub-Users',
          description: 'Configure IP guard rules & team roles.',
          icon: <FiShield />,
          badge: ipGuardEnabled ? 'IP Guard On' : 'IP Open',
          iconTone: 'ink',
          onClick: () => navigate('/settings'),
        },
        {
          id: 'profile',
          title: 'Profile & Invoices',
          description: 'Update organization branding & billing.',
          icon: <FiUser />,
          badge: userProfile?.organization ? 'Verified' : 'Account',
          onClick: () => navigate('/profile'),
        },
        {
          id: 'plans',
          title: 'Voting Credits',
          description: 'Inspect credit balance or upgrade plan.',
          icon: <FiCreditCard />,
          badge: `${availableCredits} left`,
          iconTone: 'amber',
          onClick: () => navigate('/planspage'),
        },
      );
    }

    if (items.length === 0) {
      items.push(
        {
          id: 'jump-today',
          title: "Today's Voting",
          description: 'Jump directly to today’s active voting sessions.',
          icon: <FiCalendar />,
          badge: `${dashboardMetrics.todayEvents.length} today`,
          featured: true,
          onClick: () => {
            document
              .getElementById('dash-today-panel')
              ?.scrollIntoView({ behavior: 'smooth' });
          },
        },
        {
          id: 'refresh-feed',
          title: 'Refresh Dashboard',
          description: 'Sync the latest event statuses and schedules.',
          icon: <FiRefreshCw />,
          badge: 'Sync now',
          onClick: () => fetchDashboardData({ silent: true }),
        },
      );
    }

    return items;
  }, [
    availableCredits,
    canManage,
    dashboardMetrics.todayEvents.length,
    dashboardMetrics.totalEvents,
    dashboardMetrics.totalVotesFromHistory,
    fetchDashboardData,
    ipGuardEnabled,
    navigate,
    role,
    userProfile?.organization,
  ]);

  const featureHighlights = [
    {
      icon: <FiLock />,
      title: 'Secure & Encrypted',
      copy: 'End-to-end encryption ensures complete vote security.',
    },
    {
      icon: <FiUserPlus />,
      title: 'Anonymous Voting',
      copy: 'Voter identity remains private and anonymous.',
    },
    {
      icon: <FiShield />,
      title: 'Tamper Proof',
      copy: 'Verified audit logs keep voting transparent and tamper-proof.',
    },
    {
      icon: <FiPieChart />,
      title: 'Real-time Results',
      copy: 'Get instant results and detailed analytics.',
    },
  ];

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

  const renderEvents = (events, sectionTitle, emptyCopy) => {
    if (loading) {
      return (
        <div className='work-empty'>
          <FiRefreshCw className='dash-spin' /> Loading voting events...
        </div>
      );
    }
    if (error) {
      return <div className='work-empty work-empty--error'>{error}</div>;
    }
    if (events.length === 0) {
      return (
        <div className='work-empty'>
          <FiExternalLink />
          <strong>
            {emptyCopy || `No ${sectionTitle.toLowerCase()} available.`}
          </strong>
          <span>All events will appear here when scheduled.</span>
        </div>
      );
    }
    return (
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
            {events.map((event, idx) => {
              const phase = getNormalizedPhase(event);
              const statusMeta =
                STATUS_META[phase] || STATUS_META['before-start'];
              const { postCount, candidateCount, voterCount } =
                getEventCounts(event);
              const votesCast = votesByEventId.get(event.id) || 0;
              const turnoutPct =
                voterCount > 0
                  ? Math.min(100, Math.round((votesCast / voterCount) * 100))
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
                    </div>
                  </td>
                  <td>
                    <span className={`dash-phase-badge ${statusMeta.badgeClass}`}>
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
                  <td>
                    <ActionMenu
                      label={`Actions for ${event.name}`}
                      badgeCount={
                        canManage && phase === 'before-start'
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
                          label: isCopied ? 'Vote Link Copied' : 'Copy Vote Link',
                          icon: isCopied ? <FiCheck /> : <FiCopy />,
                          onClick: () => handleCopyVotingLink(event),
                        },
                        canManage &&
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
                        canManage &&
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
                        canManage && {
                          id: 'results',
                          label: 'View Results',
                          icon: <FiTrendingUp />,
                          tone: 'green',
                          onClick: () => handleViewResults(event.id),
                        },
                        canManage &&
                          phase === 'before-start' && {
                            id: 'edit',
                            label: 'Edit Event',
                            icon: <FiEdit3 />,
                            tone: 'amber',
                            onClick: () =>
                              navigate('/create-event', {
                                state: { editEventId: event.id },
                              }),
                          },
                        canManage && {
                          id: 'delete',
                          label: 'Delete Event',
                          icon: <FiTrash2 />,
                          tone: 'danger',
                          onClick: () => requestDeleteEvent(event.id),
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
    );
  };

  const renderEventBarChart = () => {
    if (loading) {
      return (
        <div className='work-empty'>
          <FiRefreshCw className='dash-spin' /> Loading chart data...
        </div>
      );
    }

    if (eventChartSeries.length === 0) {
      return (
        <div className='work-empty work-empty--action'>
          <FiBarChart2 />
          <strong>No voting activity yet</strong>
          <span>Create your first voting event to view turnout graphs.</span>
          {canManage && (
            <button
              type='button'
              className='work-button work-button--primary work-button--small'
              onClick={() => navigate('/create-event')}
            >
              <FiPlusCircle /> Create Voting
            </button>
          )}
        </div>
      );
    }

    if (chartView === 'trend') {
      const svgWidth = 540;
      const svgHeight = 220;
      const padLeft = 38;
      const padRight = 20;
      const padTop = 22;
      const padBottom = 34;
      const plotW = svgWidth - padLeft - padRight;
      const plotH = svgHeight - padTop - padBottom;

      const maxVal = Math.max(
        1,
        ...trendSeries.map((d) => Math.max(d.votes, d.events)),
      );

      const points = trendSeries.map((item, idx) => {
        const x =
          trendSeries.length === 1
            ? padLeft + plotW / 2
            : padLeft + (idx / (trendSeries.length - 1)) * plotW;
        const yVotes = padTop + plotH - (item.votes / maxVal) * plotH;
        const yEvents = padTop + plotH - (item.events / maxVal) * plotH;
        return { ...item, x, yVotes, yEvents };
      });

      const linePath = points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.yVotes}`)
        .join(' ');
      const areaPath =
        points.length > 0
          ? `${linePath} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
          : '';

      return (
        <>
          <div className='dash-svg-wrap'>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className='dash-svg-chart'
              role='img'
              aria-label='Voting activity trend chart'
            >
              <defs>
                <linearGradient id='dashTrendFill' x1='0' y1='0' x2='0' y2='1'>
                  <stop offset='0%' stopColor='#1f7a4d' stopOpacity='0.34' />
                  <stop offset='100%' stopColor='#d7f06e' stopOpacity='0.04' />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = padTop + plotH - step * plotH;
                const val = Math.round(step * maxVal);
                return (
                  <g key={step}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke='rgba(23, 33, 26, 0.1)'
                      strokeDasharray='3 4'
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor='end'
                      fontSize='10'
                      fontWeight='700'
                      fill='#667066'
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {areaPath && <path d={areaPath} fill='url(#dashTrendFill)' />}
              {linePath && (
                <path
                  d={linePath}
                  fill='none'
                  stroke='#1f7a4d'
                  strokeWidth='3'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              )}

              {points.map((p) => (
                <g key={p.date}>
                  <circle
                    cx={p.x}
                    cy={p.yEvents}
                    r='4'
                    fill='#f4b44f'
                    stroke='#fffaf0'
                    strokeWidth='1.5'
                  />
                  <circle
                    cx={p.x}
                    cy={p.yVotes}
                    r='5.5'
                    fill='#1f7a4d'
                    stroke='#d7f06e'
                    strokeWidth='2'
                  />
                  <text
                    x={p.x}
                    y={p.yVotes - 10}
                    textAnchor='middle'
                    fontSize='10.5'
                    fontWeight='800'
                    fill='#17211a'
                  >
                    {p.votes}
                  </text>
                  <text
                    x={p.x}
                    y={svgHeight - 10}
                    textAnchor='middle'
                    fontSize='10'
                    fontWeight='700'
                    fill='#667066'
                  >
                    {p.date.slice(5)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className='dash-chart-caption'>
            <span>Activity across your latest {trendSeries.length} event dates</span>
            <div className='dash-chart-legend-inline'>
              <span>
                <i style={{ background: '#1f7a4d' }} /> Votes
              </span>
              <span>
                <i style={{ background: '#f4b44f' }} /> Events
              </span>
            </div>
          </div>
        </>
      );
    }

    const svgWidth = 540;
    const svgHeight = 220;
    const padLeft = 38;
    const padRight = 16;
    const padTop = 24;
    const padBottom = 38;
    const plotW = svgWidth - padLeft - padRight;
    const plotH = svgHeight - padTop - padBottom;
    const maxMetric = Math.max(
      1,
      ...eventChartSeries.map((d) => Math.max(d.votes, d.voters, d.candidates)),
    );
    const slotW = plotW / eventChartSeries.length;
    const barW = Math.min(26, Math.max(12, slotW * 0.28));

    return (
      <>
        <div className='dash-svg-wrap'>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className='dash-svg-chart'
            role='img'
            aria-label='Votes and voters per event bar chart'
          >
            <defs>
              <linearGradient id='dashBarGreen' x1='0' y1='0' x2='0' y2='1'>
                <stop offset='0%' stopColor='#1f7a4d' />
                <stop offset='100%' stopColor='#2e9360' />
              </linearGradient>
              <linearGradient id='dashBarAmber' x1='0' y1='0' x2='0' y2='1'>
                <stop offset='0%' stopColor='#f4b44f' />
                <stop offset='100%' stopColor='#f7cb7d' />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = padTop + plotH - step * plotH;
              const val = Math.round(step * maxMetric);
              return (
                <g key={step}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke='rgba(23, 33, 26, 0.1)'
                    strokeDasharray='3 4'
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor='end'
                    fontSize='10'
                    fontWeight='700'
                    fill='#667066'
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {eventChartSeries.map((item, idx) => {
              const centerX = padLeft + slotW * idx + slotW / 2;
              const votesH = Math.max(4, (item.votes / maxMetric) * plotH);
              const secondaryVal =
                item.voters > 0 ? item.voters : item.candidates;
              const secondaryH = Math.max(
                4,
                (secondaryVal / maxMetric) * plotH,
              );
              const isHovered = hoveredBarIndex === idx;

              return (
                <g
                  key={item.id}
                  className='dash-bar-group'
                  onMouseEnter={() => setHoveredBarIndex(idx)}
                  onMouseLeave={() => setHoveredBarIndex(null)}
                  onClick={() => canManage && handleViewResults(item.id)}
                >
                  {isHovered && (
                    <rect
                      x={centerX - slotW * 0.44}
                      y={padTop - 4}
                      width={slotW * 0.88}
                      height={plotH + 8}
                      rx='10'
                      fill='rgba(31, 122, 77, 0.07)'
                    />
                  )}

                  <rect
                    className='dash-bar-primary'
                    x={centerX - barW - 2}
                    y={padTop + plotH - votesH}
                    width={barW}
                    height={votesH}
                    rx='6'
                    fill='url(#dashBarGreen)'
                  />
                  <rect
                    x={centerX + 2}
                    y={padTop + plotH - secondaryH}
                    width={barW}
                    height={secondaryH}
                    rx='6'
                    fill='url(#dashBarAmber)'
                  />

                  <text
                    x={centerX - barW / 2 - 2}
                    y={padTop + plotH - votesH - 5}
                    textAnchor='middle'
                    fontSize='10'
                    fontWeight='800'
                    fill='#17211a'
                  >
                    {item.votes}
                  </text>
                  <text
                    x={centerX + barW / 2 + 2}
                    y={padTop + plotH - secondaryH - 5}
                    textAnchor='middle'
                    fontSize='10'
                    fontWeight='800'
                    fill='#7c510d'
                  >
                    {secondaryVal}
                  </text>

                  <text
                    x={centerX}
                    y={svgHeight - 18}
                    textAnchor='middle'
                    fontSize='10.5'
                    fontWeight='800'
                    fill='#17211a'
                  >
                    {item.shortName}
                  </text>
                  <text
                    x={centerX}
                    y={svgHeight - 5}
                    textAnchor='middle'
                    fontSize='9.5'
                    fontWeight='700'
                    fill='#667066'
                  >
                    {item.date.slice(5)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className='dash-chart-caption'>
          <span>
            {hoveredBarIndex !== null && eventChartSeries[hoveredBarIndex]
              ? `${eventChartSeries[hoveredBarIndex].name}: ${eventChartSeries[hoveredBarIndex].votes} votes • ${eventChartSeries[hoveredBarIndex].voters} voters (${eventChartSeries[hoveredBarIndex].turnout}% turnout)`
              : canManage
                ? 'Click any event bar to open detailed results.'
                : 'Recent event participation overview.'}
          </span>
          <div className='dash-chart-legend-inline'>
            <span>
              <i style={{ background: '#1f7a4d' }} /> Votes Cast
            </span>
            <span>
              <i style={{ background: '#f4b44f' }} /> Voters / Candidates
            </span>
          </div>
        </div>
      </>
    );
  };

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference -
    (dashboardMetrics.readinessRatio / 100) * ringCircumference;

  return (
    <div className='work-shell'>
      <Sidebar setIsAuthenticated={setIsAuthenticated} />
      <main className='work-page'>
        <header className='dash-topbar'>
          <div className='dash-topbar__left'>
            <span
              className={`dash-chip ${
                dashboardMetrics.activeNow > 0 ? 'dash-chip--live' : ''
              }`}
            >
              <span className='dash-live-dot' aria-hidden='true' />
              {dashboardMetrics.activeNow > 0
                ? `${dashboardMetrics.activeNow} Live Voting`
                : loading
                  ? 'Syncing Workspace'
                  : 'System Ready'}
            </span>
            {lastSyncedAt && (
              <span className='dash-chip'>
                <FiClock />
                Synced{' '}
                {lastSyncedAt.toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
            <button
              type='button'
              className='dash-chip dash-chip--button'
              onClick={() => fetchDashboardData({ silent: true })}
              disabled={refreshing}
              title='Refresh dashboard data'
            >
              <FiRefreshCw className={refreshing ? 'dash-spin' : ''} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          <div className='dash-topbar__right'>
            {role === 'admin' && userProfile && (
              <>
                <button
                  type='button'
                  className='dash-chip dash-chip--button dash-chip--amber'
                  onClick={() => navigate('/planspage')}
                >
                  <FiCreditCard /> {availableCredits} Credits
                </button>
                <button
                  type='button'
                  className='dash-chip dash-chip--button'
                  onClick={() => navigate('/settings')}
                >
                  <FiShield /> {ipGuardEnabled ? 'IP Guard On' : 'IP Open'}
                </button>
              </>
            )}
            {canManage && (
              <button
                type='button'
                className='work-button work-button--primary work-button--small'
                onClick={() => navigate('/create-event')}
              >
                <FiPlusCircle /> Create Voting
              </button>
            )}
          </div>
        </header>

        <section className='work-hero dash-hero'>
          <div className='dash-hero__content'>
            <span className='work-kicker'>
              <FiActivity /> Secure Digital Voting Platform
            </span>
            <h1>
              {userProfile?.organization
                ? `${userProfile.organization} Command Center`
                : 'Monitor voting activity in one place.'}
            </h1>
            <span className='work-hero-rule' />
            <p>
              Track live polls, visualize event lifecycles and turnout trends,
              and jump straight to any election workflow.
            </p>
          </div>

          <div className='dash-hero-telemetry' aria-label='Election status summary'>
            <div className='dash-hero-ring'>
              <svg viewBox='0 0 112 112' aria-hidden='true'>
                <circle
                  cx='56'
                  cy='56'
                  r={ringRadius}
                  fill='none'
                  stroke='rgba(255, 255, 255, 0.16)'
                  strokeWidth='10'
                />
                <circle
                  cx='56'
                  cy='56'
                  r={ringRadius}
                  fill='none'
                  stroke='#d7f06e'
                  strokeWidth='10'
                  strokeLinecap='round'
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className='dash-hero-ring__center'>
                <strong>{dashboardMetrics.totalEvents}</strong>
                <span>Events</span>
              </div>
            </div>

            <div className='dash-hero-metrics'>
              <div className='dash-hero-metric'>
                <span>Live</span>
                <strong>{dashboardMetrics.activeNow}</strong>
              </div>
              <div className='dash-hero-metric'>
                <span>Upcoming</span>
                <strong>{dashboardMetrics.upcomingCount}</strong>
              </div>
              <div className='dash-hero-metric'>
                <span>Completed</span>
                <strong>{dashboardMetrics.closedCount}</strong>
              </div>
            </div>
          </div>
        </section>

        {canManage && warning24hEvents.length > 0 && (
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

        <section className='dash-kpi-grid'>
          <article className='dash-kpi-card'>
            <div className='dash-kpi-card__top'>
              <div>
                <span className='dash-kpi-card__label'>Today&apos;s Voting</span>
                <strong className='dash-kpi-card__value'>
                  {dashboardMetrics.todayEvents.length}
                </strong>
              </div>
              <span className='dash-kpi-card__icon'>
                <FiCalendar />
              </span>
            </div>
            <div className='dash-kpi-card__foot'>
              <p className='dash-kpi-card__sub'>
                {dashboardMetrics.activeNow} active now across workspace
              </p>
              <div className='dash-mini-track'>
                <div
                  className='dash-mini-fill'
                  style={{
                    width: `${
                      dashboardMetrics.totalEvents > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (dashboardMetrics.todayEvents.length /
                                dashboardMetrics.totalEvents) *
                                100,
                            ),
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </article>

          <article className='dash-kpi-card'>
            <div className='dash-kpi-card__top'>
              <div>
                <span className='dash-kpi-card__label'>Configured Ballots</span>
                <strong className='dash-kpi-card__value'>
                  {dashboardMetrics.totalPosts}
                </strong>
              </div>
              <span className='dash-kpi-card__icon dash-kpi-card__icon--lime'>
                <FiLayers />
              </span>
            </div>
            <div className='dash-kpi-card__foot'>
              <p className='dash-kpi-card__sub'>
                {dashboardMetrics.totalCandidates} total candidates listed
              </p>
              <div className='dash-mini-track'>
                <div
                  className='dash-mini-fill'
                  style={{
                    width: `${Math.min(100, dashboardMetrics.totalPosts * 16)}%`,
                  }}
                />
              </div>
            </div>
          </article>

          <article className='dash-kpi-card'>
            <div className='dash-kpi-card__top'>
              <div>
                <span className='dash-kpi-card__label'>Votes Recorded</span>
                <strong className='dash-kpi-card__value'>
                  {dashboardMetrics.totalVotesFromHistory}
                </strong>
              </div>
              <span className='dash-kpi-card__icon'>
                <FiCheckCircle />
              </span>
            </div>
            <div className='dash-kpi-card__foot'>
              <p className='dash-kpi-card__sub'>
                Across {eventHistory.length || dashboardMetrics.totalEvents}{' '}
                tracked sessions
              </p>
              <div className='dash-mini-track'>
                <div
                  className='dash-mini-fill'
                  style={{
                    width: `${
                      dashboardMetrics.totalVoters > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (dashboardMetrics.totalVotesFromHistory /
                                dashboardMetrics.totalVoters) *
                                100,
                            ),
                          )
                        : dashboardMetrics.totalVotesFromHistory > 0
                          ? 100
                          : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </article>

          <article className='dash-kpi-card'>
            <div className='dash-kpi-card__top'>
              <div>
                <span className='dash-kpi-card__label'>
                  {role === 'admin' ? 'Voting Credits' : 'Registered Voters'}
                </span>
                <strong className='dash-kpi-card__value'>
                  {role === 'admin'
                    ? availableCredits
                    : dashboardMetrics.totalVoters}
                </strong>
              </div>
              <span className='dash-kpi-card__icon dash-kpi-card__icon--amber'>
                {role === 'admin' ? <FiCreditCard /> : <FiUsers />}
              </span>
            </div>
            <div className='dash-kpi-card__foot'>
              <p className='dash-kpi-card__sub'>
                {role === 'admin'
                  ? `${dashboardMetrics.totalVoters} registered voters across polls`
                  : `${dashboardMetrics.totalEvents} accessible voting events`}
              </p>
              <div className='dash-mini-track'>
                <div
                  className='dash-mini-fill dash-mini-fill--amber'
                  style={{
                    width: `${
                      role === 'admin'
                        ? Math.min(100, availableCredits * 10)
                        : Math.min(100, dashboardMetrics.totalVoters)
                    }%`,
                  }}
                />
              </div>
            </div>
          </article>
        </section>

        <section className='work-panel dash-shortcuts-panel'>
          <div className='work-panel__header work-panel__header--row'>
            <div>
              <span className='work-kicker'>Quick Access</span>
              <h2>Workspace Shortcuts</h2>
            </div>
            <span className='dash-chip'>
              <FiList /> {shortcuts.length} quick actions
            </span>
          </div>

          <div className='dash-shortcuts-grid'>
            {shortcuts.map((shortcut) => (
              <button
                key={shortcut.id}
                type='button'
                className={`dash-shortcut-card ${
                  shortcut.featured ? 'dash-shortcut-card--featured' : ''
                }`}
                onClick={shortcut.onClick}
              >
                <div className='dash-shortcut-card__head'>
                  <span
                    className={`dash-shortcut-card__icon ${
                      shortcut.iconTone
                        ? `dash-shortcut-card__icon--${shortcut.iconTone}`
                        : ''
                    }`}
                  >
                    {shortcut.icon}
                  </span>
                  <span className='dash-shortcut-card__badge'>
                    {shortcut.badge}
                  </span>
                </div>
                <div className='dash-shortcut-card__body'>
                  <strong>
                    <span>{shortcut.title}</span>
                    <FiArrowUpRight className='dash-shortcut-card__arrow' />
                  </strong>
                  <p>{shortcut.description}</p>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className='dash-charts-grid'>
          <article className='work-panel dash-chart-panel'>
            <div className='work-panel__header work-panel__header--row'>
              <div>
                <span className='work-kicker'>Event Analytics</span>
                <h2>Status Breakdown</h2>
              </div>
              {statusFilter !== 'all' && (
                <button
                  type='button'
                  className='dash-filter-pill is-active'
                  onClick={() => setStatusFilter('all')}
                >
                  Clear filter
                </button>
              )}
            </div>

            <div className='dash-donut-layout'>
              <div
                className='dash-donut'
                style={{ background: `conic-gradient(${statusBreakdown.conicGradient})` }}
                role='img'
                aria-label='Event status distribution chart'
              >
                <div className='dash-donut__hole'>
                  <strong>{statusBreakdown.total}</strong>
                  <span>Total</span>
                </div>
              </div>

              <div className='dash-legend-list'>
                {statusBreakdown.items.map((item) => (
                  <button
                    key={item.filterKey}
                    type='button'
                    className={`dash-legend-item ${
                      statusFilter === item.filterKey ? 'is-active' : ''
                    }`}
                    onClick={() =>
                      setStatusFilter((prev) =>
                        prev === item.filterKey ? 'all' : item.filterKey,
                      )
                    }
                  >
                    <span
                      className='dash-legend-dot'
                      style={{ background: item.color }}
                    />
                    <strong>{item.label}</strong>
                    <span>{item.percent ?? 0}%</span>
                    <b>{item.count}</b>
                  </button>
                ))}
              </div>
            </div>

            <div className='dash-chart-caption'>
              <span>Click any status row to filter the All Voting list below.</span>
            </div>
          </article>

          <article className='work-panel dash-chart-panel'>
            <div className='work-panel__header work-panel__header--row'>
              <div>
                <span className='work-kicker'>Participation Graph</span>
                <h2>Voting Activity</h2>
              </div>
              <div className='dash-segment-group' role='tablist'>
                <button
                  type='button'
                  role='tab'
                  aria-selected={chartView === 'events'}
                  className={`dash-segment-btn ${
                    chartView === 'events' ? 'is-active' : ''
                  }`}
                  onClick={() => setChartView('events')}
                >
                  By Event
                </button>
                <button
                  type='button'
                  role='tab'
                  aria-selected={chartView === 'trend'}
                  className={`dash-segment-btn ${
                    chartView === 'trend' ? 'is-active' : ''
                  }`}
                  onClick={() => setChartView('trend')}
                >
                  Trend
                </button>
              </div>
            </div>

            {renderEventBarChart()}
          </article>
        </section>

        <section className='dash-tables-stack'>
          <div className='work-panel' id='dash-today-panel'>
            <div className='work-panel__header work-panel__header--row'>
              <div>
                <span className='work-kicker'>Today</span>
                <h2>Today&apos;s Voting</h2>
              </div>
              <span className='work-status-pill'>
                {dashboardMetrics.todayEvents.length} scheduled
              </span>
            </div>
            {renderEvents(
              dashboardMetrics.todayEvents,
              'voting today',
              'No voting events scheduled for today.',
            )}
          </div>

          <div className='work-panel'>
            <div className='work-panel__header work-panel__header--row'>
              <div>
                <span className='work-kicker'>All Events</span>
                <h2>All Voting</h2>
              </div>
              <span className='work-status-pill'>
                {filteredAllEvents.length} shown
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

                <input
                  type='text'
                  className='work-search-input'
                  placeholder='Search events...'
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            )}

            {renderEvents(
              filteredAllEvents,
              'voting events',
              statusFilter !== 'all' || searchQuery.trim()
                ? 'No voting events match the selected filter.'
                : undefined,
            )}
          </div>
        </section>

        <section className='work-feature-strip'>
          {featureHighlights.map((item) => (
            <article key={item.title} className='work-feature'>
              <span>{item.icon}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
              </div>
            </article>
          ))}
        </section>

        <Popup
          title='Delete Voting Event'
          visible={showDeletePopup}
          onClose={() => setShowDeletePopup(false)}
          onConfirm={handleConfirmDelete}
          confirmLabel='Delete'
          cancelLabel='Cancel'
        >
          <p>Please enter a reason for deleting this event.</p>
          <textarea
            value={deleteReason}
            onChange={(e) => setDeleteReason(e.target.value)}
            style={{ width: '100%', minHeight: 80 }}
          />
        </Popup>
        <p className='work-copyright'>
          &copy; {new Date().getFullYear()} Private Voting. All rights reserved.
        </p>
      </main>
    </div>
  );
};

export default Dashboard;
