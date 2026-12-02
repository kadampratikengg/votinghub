import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  FiAlertTriangle,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiExternalLink,
  FiImage,
  FiSearch,
  FiUploadCloud,
  FiUserCheck,
  FiUsers,
} from 'react-icons/fi';
import './Voting.css';
import './Workspace.css';
import './Dashboard.css';
import PageTitle from '../../components/site/PageTitle';
import {
  resolveStoredAssetUrl,
  resolveStoredImageUrl,
} from '../../utils/imageUrl';

const CandidateApply = () => {
  const { eventId } = useParams();
  const apiUrl = process.env.REACT_APP_API_URL;
  const s3BucketUrl = process.env.REACT_APP_S3_BUCKET_URL;

  const [eventInfo, setEventInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('apply');

  // Step 1: Search voter list
  const [voterQuery, setVoterQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');

  // Step 2: Application form fields (supports multiple voting posts)
  const [selectedVoter, setSelectedVoter] = useState(null);
  const [selectedBallotIds, setSelectedBallotIds] = useState([]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [manifesto, setManifesto] = useState('');
  const [candidateImage, setCandidateImage] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedSummary, setSubmittedSummary] = useState(null);

  // Status checker
  const [statusVoterId, setStatusVoterId] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusResults, setStatusResults] = useState([]);
  const [statusChecked, setStatusChecked] = useState(false);

  const loadApplyInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(
        `${apiUrl}/api/public/events/${eventId}/apply-info`,
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Unable to load candidate application');
      }
      setEventInfo(data);
      if (Array.isArray(data.ballots) && data.ballots.length > 0) {
        setSelectedBallotIds((prev) =>
          prev.length > 0 ? prev : [data.ballots[0].ballotId],
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to load voting event.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, eventId]);

  useEffect(() => {
    loadApplyInfo();
  }, [loadApplyInfo]);

  const handleSearchVoters = async (e) => {
    if (e) e.preventDefault();
    const q = voterQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchMessage('Please enter your ID Number or Name to search.');
      return;
    }

    setSearching(true);
    setSearchMessage('');
    try {
      const response = await fetch(
        `${apiUrl}/api/public/events/${eventId}/voters/search?q=${encodeURIComponent(q)}`,
      );
      const data = await response.json().catch(() => []);
      if (!response.ok) {
        throw new Error(data.message || 'Search failed');
      }
      const list = Array.isArray(data) ? data : [];
      setSearchResults(list);
      if (list.length === 0) {
        setSearchMessage(
          'No matching voter found in the event voter list. Please verify your ID Number or Name.',
        );
      }
    } catch (err) {
      setSearchMessage(err.message || 'Failed to search voter list.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectVoter = (voter) => {
    setSelectedVoter(voter);
    setPhone(voter.phone || '');
    setEmail(voter.email || '');
    setSubmitError('');
    setSubmittedSummary(null);
  };

  const toggleBallotSelection = (id) => {
    setSelectedBallotIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    setSubmitError('');
  };

  const handleSelectAllPosts = () => {
    const allIds = (eventInfo?.ballots || []).map((b) => b.ballotId);
    if (selectedBallotIds.length === allIds.length) {
      setSelectedBallotIds([]);
    } else {
      setSelectedBallotIds(allIds);
    }
  };

  const handlePhotoUpload = async (file) => {
    if (!file) return;
    setUploadingImage(true);
    setSubmitError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await fetch(
        `${apiUrl}/api/public/events/${eventId}/nominations/upload`,
        {
          method: 'POST',
          body: formData,
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || 'Failed to upload image');
      }
      setCandidateImage({
        key: result.key || result.public_id || '',
        public_id: result.public_id || result.key || '',
        url:
          result.url ||
          result.secure_url ||
          (result.proxyUrl ? `${apiUrl}${result.proxyUrl}` : ''),
        provider: result.provider || '',
      });
    } catch (err) {
      setSubmitError(err.message || 'Failed to upload photo.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmitApplication = async (e) => {
    e.preventDefault();
    if (!selectedVoter) return;
    if (selectedBallotIds.length === 0) {
      setSubmitError('Please select at least one voting post to apply for.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');

    try {
      const response = await fetch(
        `${apiUrl}/api/public/events/${eventId}/nominations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            voterId: selectedVoter.idNumber,
            voterName: selectedVoter.name,
            ballotIds: selectedBallotIds,
            phone,
            email,
            address,
            pincode,
            manifesto,
            candidateImage,
          }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to submit application');
      }
      const created = Array.isArray(data.nominations)
        ? data.nominations
        : data.nomination
          ? [data.nomination]
          : [];
      setSubmittedSummary({
        voterId: selectedVoter.idNumber,
        voterName: selectedVoter.name,
        nominations: created,
        skippedPosts: Array.isArray(data.skippedPosts) ? data.skippedPosts : [],
      });
      setStatusVoterId(selectedVoter.idNumber);
    } catch (err) {
      setSubmitError(err.message || 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async (e, overrideVoterId) => {
    if (e) e.preventDefault();
    const targetId = String(overrideVoterId ?? statusVoterId).trim();
    if (!targetId) return;
    setStatusLoading(true);
    setStatusChecked(false);
    try {
      const response = await fetch(
        `${apiUrl}/api/public/events/${eventId}/nominations/status?voterId=${encodeURIComponent(targetId)}`,
      );
      const data = await response.json().catch(() => []);
      if (!response.ok) {
        throw new Error(data.message || 'Failed to load application status');
      }
      setStatusResults(Array.isArray(data) ? data : []);
      setStatusChecked(true);
    } catch {
      setStatusResults([]);
      setStatusChecked(true);
    } finally {
      setStatusLoading(false);
    }
  };

  if (loading) {
    return (
      <div className='vote-public-shell'>
        <div className='vote-state-card'>
          Loading candidate enrollment form...
        </div>
      </div>
    );
  }

  if (error || !eventInfo) {
    return (
      <div className='vote-public-shell'>
        <div className='vote-state-card vote-state-card--error'>
          {error || 'Voting event not found.'}
        </div>
      </div>
    );
  }

  const orgLogo = resolveStoredAssetUrl(
    eventInfo.owner?.logo,
    s3BucketUrl,
    apiUrl,
  );
  const orgName =
    eventInfo.owner?.organization || eventInfo.owner?.name || eventInfo.name;
  const photoPreviewUrl = candidateImage
    ? resolveStoredImageUrl(candidateImage, s3BucketUrl, apiUrl) ||
      candidateImage.url
    : '';
  const allBallots = eventInfo.ballots || [];

  return (
    <main className='vote-public-shell'>
      <PageTitle
        title={
          eventInfo?.name
            ? `${eventInfo.name} - Candidate Enrollment | PrivateVoting`
            : 'Candidate Enrollment | PrivateVoting'
        }
      />
      <div className='apply-top-strip'>
        <div className='dash-topbar__left'>
          <span
            className={`dash-chip ${
              eventInfo.enrollmentOpen ? 'dash-chip--live' : 'dash-chip--amber'
            }`}
          >
            <span className='dash-live-dot' aria-hidden='true' />
            {eventInfo.enrollmentOpen
              ? 'Candidate Enrollment Open'
              : 'Enrollment Closed'}
          </span>
          <span className='dash-chip'>
            <FiUsers /> {allBallots.length}{' '}
            {allBallots.length === 1 ? 'Post' : 'Posts'} Available
          </span>
        </div>

        <div className='dash-topbar__right'>
          <div className='dash-segment-group'>
            <button
              type='button'
              className={`dash-segment-btn ${
                activeTab === 'apply' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('apply')}
            >
              Apply for Post
            </button>
            <button
              type='button'
              className={`dash-segment-btn ${
                activeTab === 'status' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('status')}
            >
              Check Status
            </button>
          </div>
         
        </div>
      </div>

      <section className='vote-hero'>
        <div>
          <div className='vote-hero-identity'>
            {orgLogo ? (
              <img
                src={orgLogo}
                alt={orgName}
                className='vote-org-logo'
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
            ) : (
              <span className='vote-image-placeholder'>
                <FiUsers />
              </span>
            )}
            <div>
              <span className='vote-kicker'>
                <FiUserCheck /> Candidate Enrollment Portal
              </span>
              <h1>{orgName}</h1>
              <p>
                {eventInfo.name} &mdash; Search your voter record by ID Number
                or Name, choose one or more voting posts, and submit your
                candidate profile.
              </p>
            </div>
          </div>
        </div>
        <div className='vote-hero-card'>
          <span>
            <FiCalendar /> {eventInfo.date}
          </span>
          <strong>
            <FiClock /> {eventInfo.startTime} - {eventInfo.stopTime}
          </strong>
        </div>
      </section>

      <section className='vote-card' style={{ marginBottom: 18 }}>
        {activeTab === 'status' ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <span className='vote-kicker'>Application Tracker</span>
              <h2 style={{ margin: '6px 0 0' }}>Check Application Status</h2>
            </div>

            <form
              onSubmit={(e) => handleCheckStatus(e)}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}
            >
              <input
                type='text'
                className='work-search-input'
                placeholder='Enter your Voter ID Number...'
                value={statusVoterId}
                onChange={(e) => setStatusVoterId(e.target.value)}
                style={{ flex: '1 1 260px' }}
              />
              <button
                type='submit'
                className='work-button work-button--primary'
                disabled={statusLoading}
              >
                <FiSearch /> {statusLoading ? 'Checking...' : 'Check Status'}
              </button>
            </form>

            {statusChecked && statusResults.length === 0 && (
              <div className='work-empty'>
                No candidate applications found for Voter ID &ldquo;
                {statusVoterId}&rdquo;.
              </div>
            )}

            {statusResults.length > 0 && (
              <div className='work-table-wrap'>
                <table className='work-table'>
                  <thead>
                    <tr>
                      <th>Post</th>
                      <th>Name</th>
                      <th>Voter ID</th>
                      <th>Status</th>
                      <th>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statusResults.map((item) => (
                      <tr key={item._id}>
                        <td>
                          <strong>{item.ballotName || 'Voting Post'}</strong>
                        </td>
                        <td>{item.voterName}</td>
                        <td>{item.voterId}</td>
                        <td>
                          <span
                            className={`dash-phase-badge ${
                              item.status === 'accepted'
                                ? 'dash-phase-badge--open'
                                : item.status === 'rejected'
                                  ? 'dash-phase-badge--closed'
                                  : 'dash-phase-badge--buffer'
                            }`}
                          >
                            {item.status === 'accepted'
                              ? item.autoAccepted
                                ? 'Auto-Accepted'
                                : 'Accepted'
                              : item.status === 'rejected'
                                ? 'Rejected'
                                : 'Pending Review'}
                          </span>
                        </td>
                        <td>
                          {item.status === 'rejected'
                            ? item.rejectionReason ||
                              'Rejected by administrator'
                            : item.status === 'accepted'
                              ? 'Approved for ballot'
                              : 'Awaiting administrator decision'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : !eventInfo.enrollmentOpen ? (
          <div className='vote-state-card'>
            <FiAlertTriangle /> Candidate applications are closed because voting
            has already started or ended.
          </div>
        ) : submittedSummary ? (
          <div className='work-success-box' style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FiCheckCircle size={24} color='#1f7a4d' />
              <h3 style={{ margin: 0 }}>
                Application Submitted ({submittedSummary.nominations.length}{' '}
                {submittedSummary.nominations.length === 1 ? 'Post' : 'Posts'})
              </h3>
            </div>
            <p style={{ margin: 0 }}>
              <strong>{submittedSummary.voterName}</strong> (ID:{' '}
              <strong>{submittedSummary.voterId}</strong>) has applied for:
            </p>
            <div className='work-candidate-chips'>
              {submittedSummary.nominations.map((n) => (
                <span key={n._id} className='work-candidate-chip'>
                  {n.ballotName} &bull; Pending Review
                </span>
              ))}
            </div>
            {submittedSummary.skippedPosts.length > 0 && (
              <p style={{ margin: 0, fontSize: 13, color: '#7c510d' }}>
                Skipped already-applied posts:{' '}
                {submittedSummary.skippedPosts.join(', ')}
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type='button'
                className='work-button work-button--primary'
                onClick={() => {
                  setSubmittedSummary(null);
                  setSubmitError('');
                }}
              >
                Apply for More Posts
              </button>
              <button
                type='button'
                className='work-button work-button--light'
                onClick={() => {
                  setActiveTab('status');
                  handleCheckStatus(null, submittedSummary.voterId);
                }}
              >
                View Application Status
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 18 }}>
            

            {!selectedVoter ? (
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <span className='vote-kicker'>Step 1 of 2</span>
                  <h2 style={{ margin: '6px 0 4px' }}>
                    Find Yourself in Voter List
                  </h2>
                  <p style={{ margin: 0, color: '#667066' }}>
                    Search by your ID Number or Name ({eventInfo.votersCount}{' '}
                    registered voters).
                  </p>
                </div>

                <form
                  onSubmit={handleSearchVoters}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}
                >
                  <input
                    type='text'
                    className='work-search-input'
                    placeholder='Search by Id Number or Name...'
                    value={voterQuery}
                    onChange={(e) => setVoterQuery(e.target.value)}
                    style={{ flex: '1 1 280px' }}
                  />
                  <button
                    type='submit'
                    className='work-button work-button--primary'
                    disabled={searching}
                  >
                    <FiSearch /> {searching ? 'Searching...' : 'Search Voter'}
                  </button>
                </form>

                {searchMessage && (
                  <div className='work-empty'>{searchMessage}</div>
                )}

                {searchResults.length > 0 && (
                  <div className='work-table-wrap'>
                    <table className='work-table'>
                      <thead>
                        <tr>
                          <th>Id Number</th>
                          <th>Name</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {searchResults.map((voter) => (
                          <tr key={`${voter.rowIndex}-${voter.idNumber}`}>
                            <td>
                              <strong>{voter.idNumber}</strong>
                            </td>
                            <td>{voter.name}</td>
                            <td>
                              <button
                                type='button'
                                className='dash-action-btn dash-action-btn--primary'
                                onClick={() => handleSelectVoter(voter)}
                              >
                                <FiUserCheck /> Select &amp; Continue
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleSubmitApplication}
                className='work-form'
                style={{ display: 'grid', gap: 18 }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: 14,
                    borderRadius: 18,
                    background: 'rgba(31, 122, 77, 0.08)',
                    border: '1px solid rgba(31, 122, 77, 0.22)',
                  }}
                >
                  <div>
                    <span className='vote-kicker'>
                      Step 2 of 2 &bull; Voter Verified
                    </span>
                    <div style={{ marginTop: 4, fontWeight: 800, fontSize: 16 }}>
                      {selectedVoter.name} (ID: {selectedVoter.idNumber})
                    </div>
                  </div>
                  <button
                    type='button'
                    className='work-button work-button--light work-button--small'
                    onClick={() => setSelectedVoter(null)}
                  >
                    Change Voter
                  </button>
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <span className='vote-kicker'>
                        Select Voting Posts (Multiple Allowed) *
                      </span>
                      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#667066' }}>
                        Choose one or more posts you want to apply for.
                      </p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className='work-status-pill'>
                        {selectedBallotIds.length} selected
                      </span>
                      {allBallots.length > 1 && (
                        <button
                          type='button'
                          className='dash-filter-pill'
                          onClick={handleSelectAllPosts}
                        >
                          {selectedBallotIds.length === allBallots.length
                            ? 'Clear All'
                            : 'Select All'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className='apply-posts-grid'>
                    {allBallots.map((post, idx) => {
                      const isSelected = selectedBallotIds.includes(
                        post.ballotId,
                      );
                      return (
                        <button
                          key={post.ballotId}
                          type='button'
                          className={`apply-post-option ${
                            isSelected ? 'is-selected' : ''
                          }`}
                          onClick={() => toggleBallotSelection(post.ballotId)}
                          aria-pressed={isSelected}
                        >
                          <span className='apply-post-check' aria-hidden='true'>
                            {isSelected && <FiCheck />}
                          </span>
                          <div>
                            <strong>
                              {idx + 1}. {post.name}
                            </strong>
                            {post.description && <span>{post.description}</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className='work-form-grid'>
                  <label className='work-field'>
                    <span>Voter ID Number (Auto-detected)</span>
                    <input
                      type='text'
                      value={selectedVoter.idNumber}
                      disabled
                    />
                  </label>
                  <label className='work-field'>
                    <span>Full Name (Auto-detected)</span>
                    <input type='text' value={selectedVoter.name} disabled />
                  </label>
                  <label className='work-field'>
                    <span>Mobile / Contact Number *</span>
                    <input
                      type='tel'
                      placeholder='Enter mobile number'
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </label>
                  <label className='work-field'>
                    <span>Email Address *</span>
                    <input
                      type='email'
                      placeholder='Enter email address'
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </label>
                  <label className='work-field'>
                    <span>Pincode *</span>
                    <input
                      type='text'
                      placeholder='Enter area pincode'
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      required
                    />
                  </label>
                  <label className='work-field work-field--full'>
                    <span>Address *</span>
                    <textarea
                      placeholder='Enter your full address'
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      style={{ minHeight: 80 }}
                      required
                    />
                  </label>
                  <label className='work-field work-field--full'>
                    <span>Candidate Statement / Manifesto (Optional)</span>
                    <textarea
                      placeholder='Briefly share why voters should elect you...'
                      value={manifesto}
                      onChange={(e) => setManifesto(e.target.value)}
                      style={{ minHeight: 75 }}
                    />
                  </label>
                </div>

                <div className='work-upload-box'>
                  <div>
                    <span>
                      <FiUploadCloud /> Upload Candidate Photo
                    </span>
                    <p>
                      {uploadingImage
                        ? 'Uploading image...'
                        : candidateImage
                          ? 'Photo uploaded successfully.'
                          : 'Optional portrait photo shown on the ballot.'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <input
                      type='file'
                      accept='image/*'
                      disabled={uploadingImage}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(file);
                      }}
                    />
                    {photoPreviewUrl && (
                      <div className='work-image-preview'>
                        <img src={photoPreviewUrl} alt='Candidate preview' />
                        <button
                          type='button'
                          className='work-button work-button--danger work-button--small'
                          onClick={() => setCandidateImage(null)}
                        >
                          <FiImage /> Clear
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {submitError && (
                  <div className='work-empty work-empty--error'>
                    {submitError}
                  </div>
                )}

                <button
                  type='submit'
                  className='work-button work-button--primary work-button--full'
                  disabled={
                    submitting ||
                    uploadingImage ||
                    selectedBallotIds.length === 0
                  }
                >
                  {submitting
                    ? 'Submitting Application...'
                    : `Submit Candidate Application (${selectedBallotIds.length} ${
                        selectedBallotIds.length === 1 ? 'Post' : 'Posts'
                      })`}
                </button>
              </form>
            )}
          </div>
        )}
      </section>
    </main>
  );
};

export default CandidateApply;
