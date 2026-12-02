import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { v4 as uuidv4 } from 'uuid';
import Sidebar from './Sidebar';
import Popup from '../../components/Popup';
import Footer from '../../components/Footer';
import PageTitle from '../../components/site/PageTitle';
import {
  FiCheck,
  FiCopy,
  FiDownload,
  FiEdit3,
  FiExternalLink,
  FiImage,
  FiPlus,
  FiTrash2,
  FiUploadCloud,
  FiX,
} from 'react-icons/fi';
import { resolveStoredImageUrl } from '../../utils/imageUrl';
import { handleUnauthorizedResponse } from '../../utils/eventSummary';
import './Workspace.css';
import './Dashboard.css';

const getCandidateDisplayName = (row, index) =>
  row?.Name ||
  row?.name ||
  row?.Candidate ||
  row?.candidate ||
  `Candidate ${index + 1}`;

const CreateEvent = ({ setIsAuthenticated }) => {
  const [fileData, setFileData] = useState([]);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [checkedRows, setCheckedRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [selectedData, setSelectedData] = useState([]);
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [stopTime, setStopTime] = useState('');
  const [eventName, setEventName] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [ballots, setBallots] = useState([]);
  const [activeBallotId, setActiveBallotId] = useState(() => uuidv4());
  const [editingBallotId, setEditingBallotId] = useState(null);
  const [generatedLink, setGeneratedLink] = useState('');
  const [generatedApplyLink, setGeneratedApplyLink] = useState('');
  const [copiedApplyLink, setCopiedApplyLink] = useState(false);
  const [eventCreated, setEventCreated] = useState(false);
  const [candidateImages, setCandidateImages] = useState({});
  const [candidateSelectionError, setCandidateSelectionError] = useState('');
  const [availableCredits, setAvailableCredits] = useState(0);
  const [subscriptionMessage, setSubscriptionMessage] = useState('');
  const [showEventForm, setShowEventForm] = useState(true);
  const [editingEventId, setEditingEventId] = useState(null);
  const [editingOriginalBallotCount, setEditingOriginalBallotCount] =
    useState(0);
  const composerRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const apiUrl = process.env.REACT_APP_API_URL;
  const s3BucketUrl = process.env.REACT_APP_S3_BUCKET_URL;

  const getTodayDate = () => {
    const now = new Date();
    return now.toISOString().slice(0, 10);
  };

  const getCurrentTime = () => {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  };

  const isDateToday = (dateValue) => dateValue === getTodayDate();

  const minStartTime = isDateToday(eventDate) ? getCurrentTime() : undefined;
  const minStopTime = isDateToday(eventDate)
    ? startTime && startTime > getCurrentTime()
      ? startTime
      : getCurrentTime()
    : startTime || undefined;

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

  const normalizeBallotForForm = (ballot = {}) => ({
    ballotId: ballot.ballotId || ballot.id || uuidv4(),
    name: ballot.name || '',
    description: ballot.description || '',
    checkedRows: Array.isArray(ballot.checkedRows) ? ballot.checkedRows : [],
    selectedData: Array.isArray(ballot.selectedData) ? ballot.selectedData : [],
    candidateImages: ballot.candidateImages || {},
  });

  const buildSelectedRows = useCallback(
    (rows = [], imagesMap = {}) =>
      rows
        .map((rowIndex, selectedIndex) => {
          const row = fileData[rowIndex];
          if (!row) return null;
          const image = imagesMap[rowIndex];
          return {
            ...row,
            candidateImage: image
              ? {
                  key: image.key || image.public_id || image.uuid || '',
                  url: image.url || image.cdnUrl || '',
                  public_id: image.public_id || image.key || '',
                  provider: image.provider || '',
                }
              : null,
            candidateRowIndex: rowIndex,
            candidateSelectionIndex: selectedIndex,
          };
        })
        .filter(Boolean),
    [fileData],
  );

  const buildBallotPayload = useCallback(
    (ballot = {}) => {
      const normalized = normalizeBallotForForm(ballot);
      const rows = normalized.checkedRows || [];
      const selected =
        rows.length > 0 && fileData.length > 0
          ? buildSelectedRows(rows, normalized.candidateImages)
          : normalized.selectedData;

      return {
        ballotId: normalized.ballotId,
        name: normalized.name.trim(),
        description: normalized.description.trim(),
        selectedData: selected,
        candidateImages: rows
          .map((rowIndex, selectedIndex) => {
            const image = normalized.candidateImages[rowIndex];
            if (
              !image ||
              (!image.key &&
                !image.public_id &&
                !image.uuid &&
                !image.url &&
                !image.cdnUrl)
            )
              return null;
            return {
              candidateIndex: rowIndex,
              fileRowIndex: rowIndex,
              selectedIndex,
              key: image.key || image.public_id || image.uuid || null,
              url: image.url || image.cdnUrl || null,
              public_id: image.public_id || image.key || null,
              provider: image.provider || null,
            };
          })
          .filter(Boolean),
      };
    },
    [buildSelectedRows, fileData.length],
  );

  const loadBallotIntoForm = useCallback((ballot) => {
    const normalized = normalizeBallotForForm(ballot);
    setActiveBallotId(normalized.ballotId);
    setEventName(normalized.name);
    setEventDescription(normalized.description);
    setCheckedRows(normalized.checkedRows);
    setSelectedData(normalized.selectedData);
    setCandidateImages(normalized.candidateImages);
    setCandidateSelectionError('');
  }, []);

  const clearComposerForNextPost = useCallback(() => {
    setActiveBallotId(uuidv4());
    setEditingBallotId(null);
    setEventName('');
    setEventDescription('');
    setCheckedRows([]);
    setSelectedData([]);
    setCandidateImages({});
    setCandidateSearch('');
    setCandidateSelectionError('');
  }, []);

  const persistBallot = useCallback((ballotId, nextState) => {
    setBallots((prev) =>
      prev.map((ballot) =>
        ballot.ballotId === ballotId ? { ...ballot, ...nextState } : ballot,
      ),
    );
  }, []);

  const syncActiveBallot = useCallback(
    (patch = {}) => {
      if (!editingBallotId) return;
      const nextRows = patch.checkedRows ?? checkedRows;
      const nextImages = patch.candidateImages ?? candidateImages;
      const nextSelected = Object.prototype.hasOwnProperty.call(
        patch,
        'checkedRows',
      )
        ? buildSelectedRows(nextRows, nextImages)
        : Object.prototype.hasOwnProperty.call(patch, 'candidateImages')
          ? buildSelectedRows(nextRows, nextImages)
          : (patch.selectedData ?? selectedData);

      persistBallot(editingBallotId, {
        ballotId: editingBallotId,
        name: patch.name ?? eventName,
        description: patch.description ?? eventDescription,
        checkedRows: nextRows,
        selectedData: nextSelected,
        candidateImages: nextImages,
      });
    },
    [
      buildSelectedRows,
      candidateImages,
      checkedRows,
      editingBallotId,
      eventDescription,
      eventName,
      persistBallot,
      selectedData,
    ],
  );

  const filteredFileData = useMemo(() => {
    if (!candidateSearch.trim()) return fileData;
    const searchLower = candidateSearch.toLowerCase();
    return fileData.filter((row) => {
      const idNumber = (row['Id Number'] || row.id || row.ID || '')
        .toString()
        .toLowerCase();
      const name = (row.Name || row.name || '').toString().toLowerCase();
      return idNumber.includes(searchLower) || name.includes(searchLower);
    });
  }, [fileData, candidateSearch]);

  const findFileIndexForRow = (row) =>
    fileData.findIndex((r) => JSON.stringify(r) === JSON.stringify(row));

  const fetchUserSubscription = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/users`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });
      if (!response.ok) {
        if (handleUnauthorizedResponse(response, navigate, setIsAuthenticated)) {
          return;
        }
        throw new Error('Failed to load subscription');
      }
      const data = await response.json();
      setAvailableCredits(data.subscription?.votingCredits || 0);
      setSubscriptionMessage('');
    } catch (err) {
      console.error('Error fetching subscription:', err);
      setSubscriptionMessage('Unable to load subscription details.');
    }
  }, [apiUrl, navigate, setIsAuthenticated]);

  useEffect(() => {
    fetchUserSubscription();
    setEventDate(getTodayDate());
  }, [fetchUserSubscription]);

  useEffect(() => {
    const editEventId = location.state?.editEventId;
    if (!editEventId) return;

    const loadEventForEdit = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await fetch(`${apiUrl}/api/events/${editEventId}`, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (!response.ok) {
          if (handleUnauthorizedResponse(response, navigate, setIsAuthenticated)) {
            return;
          }
          throw new Error('Failed to load event for editing');
        }
        const eventToEdit = await response.json();

        const start = new Date(`${eventToEdit.date}T${eventToEdit.startTime}`);
        if (!Number.isNaN(start.getTime()) && start <= new Date()) {
          setPopup({
            visible: true,
            title: 'Cannot Edit Event',
            message: 'Event has already started and cannot be edited.',
            onConfirm: () => {
              setPopup((p) => ({ ...p, visible: false }));
              navigate('/voters');
            },
            hideCancel: true,
          });
          return;
        }

        setEventDate(eventToEdit.date || getTodayDate());
        setStartTime(eventToEdit.startTime || '');
        setStopTime(eventToEdit.stopTime || '');

        const mapImages = (imgs = []) =>
          imgs.reduce((acc, image) => {
            const imageIndex =
              image.fileRowIndex ?? image.candidateIndex ?? image.selectedIndex;
            if (imageIndex !== undefined && imageIndex !== null) {
              acc[imageIndex] = image;
            }
            return acc;
          }, {});

        const loadedBallots =
          Array.isArray(eventToEdit.ballots) && eventToEdit.ballots.length > 0
            ? eventToEdit.ballots.map((ballot, index) =>
                normalizeBallotForForm({
                  ballotId:
                    ballot.ballotId || ballot.id || `ballot-${index + 1}`,
                  name: ballot.name,
                  description: ballot.description,
                  selectedData: ballot.selectedData || [],
                  candidateImages: mapImages(ballot.candidateImages || []),
                  checkedRows: (ballot.selectedData || [])
                    .map(
                      (candidate, selectedIndex) =>
                        candidate?.candidateRowIndex ?? selectedIndex,
                    )
                    .filter((rowIndex) => rowIndex !== null),
                }),
              )
            : [
                normalizeBallotForForm({
                  ballotId: 'main',
                  name: eventToEdit.name,
                  description: eventToEdit.description,
                  selectedData: eventToEdit.selectedData || [],
                  candidateImages: mapImages(eventToEdit.candidateImages || []),
                  checkedRows: (eventToEdit.selectedData || []).map(
                    (_, index) => index,
                  ),
                }),
              ];

        if (loadedBallots.length > 1) {
          setBallots(loadedBallots);
          setEditingBallotId(loadedBallots[0].ballotId);
        } else {
          setBallots([]);
          setEditingBallotId(null);
        }

        loadBallotIntoForm(loadedBallots[0]);
        setFileData(eventToEdit.fileData || []);
        setFileName(
          Array.isArray(eventToEdit.fileData) && eventToEdit.fileData.length > 0
            ? `${eventToEdit.fileData.length} voter records loaded`
            : '',
        );

        const matchedRows = eventToEdit.fileData
          ? eventToEdit.fileData
              .map((data, index) =>
                (loadedBallots[0]?.selectedData || []).some((selected) =>
                  Object.keys(data).every((key) => selected[key] === data[key]),
                )
                  ? index
                  : null,
              )
              .filter((index) => index !== null)
          : [];
        if (matchedRows.length > 0) {
          setCheckedRows(matchedRows);
        }

        const images = {};
        const candidateSource =
          loadedBallots[0]?.selectedData?.length > 0
            ? loadedBallots[0].selectedData
            : eventToEdit.selectedData || [];
        candidateSource.forEach((candidate, index) => {
          const candidateImage = candidate?.candidateImage;
          const fileRowIndex =
            candidate?.candidateRowIndex ??
            candidate?.candidateSelectionIndex ??
            index;
          if (candidateImage?.key || candidateImage?.url) {
            images[fileRowIndex] = {
              key: candidateImage.key || '',
              url: candidateImage.url || '',
            };
          }
        });
        if (Object.keys(images).length > 0) {
          setCandidateImages(images);
        }

        setEditingEventId(editEventId);
        setEditingOriginalBallotCount(
          Array.isArray(eventToEdit.ballots) && eventToEdit.ballots.length > 0
            ? eventToEdit.ballots.length
            : 1,
        );
        setShowEventForm(true);
      } catch (err) {
        console.error('Error loading event for edit:', err);
        setPopup({
          visible: true,
          title: 'Error',
          message: err.message || 'Failed to load event for editing.',
          onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
          hideCancel: true,
        });
      }
    };

    loadEventForEdit();
  }, [apiUrl, loadBallotIntoForm, location.state, navigate, setIsAuthenticated]);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = event.target?.result;
        if (!data) return;
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const parsedData = XLSX.utils.sheet_to_json(firstSheet);
        setFileData(parsedData);
        setFileName(file.name);
        setCheckedRows([]);
        setSelectedData([]);
        setCandidateImages({});
        setCandidateSearch('');
      } catch (error) {
        console.error('Error parsing file:', error);
        alert('Error parsing file. Please ensure it is a valid Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCheckboxChange = (index) => {
    const nextCheckedRows = checkedRows.includes(index)
      ? checkedRows.filter((i) => i !== index)
      : [...checkedRows, index];
    const nextSelected = buildSelectedRows(nextCheckedRows, candidateImages);
    setCheckedRows(nextCheckedRows);
    setSelectedData(nextSelected);
    setCandidateSelectionError('');
    syncActiveBallot({
      checkedRows: nextCheckedRows,
      selectedData: nextSelected,
    });
  };

  const buildCurrentComposerBallot = () => {
    const computedSelected = buildSelectedRows(checkedRows, candidateImages);
    return {
      ballotId: editingBallotId || activeBallotId || uuidv4(),
      name: eventName.trim(),
      description: eventDescription.trim(),
      checkedRows: [...checkedRows],
      selectedData:
        computedSelected.length > 0 ? computedSelected : selectedData,
      candidateImages: { ...candidateImages },
    };
  };

  const validateComposerDraft = () => {
    if (!eventName.trim() || !eventDescription.trim()) {
      setCandidateSelectionError(
        'Enter a Voting Name and Description for this voting post.',
      );
      return false;
    }
    return true;
  };

  const handleAddBallot = () => {
    if (!validateComposerDraft()) return;

    const committedBallot = buildCurrentComposerBallot();
    setBallots((prev) => {
      const exists = prev.some((b) => b.ballotId === committedBallot.ballotId);
      return exists
        ? prev.map((b) =>
            b.ballotId === committedBallot.ballotId ? committedBallot : b,
          )
        : [...prev, committedBallot];
    });
    clearComposerForNextPost();
  };

  const handleSaveEditedBallot = () => {
    if (!validateComposerDraft() || !editingBallotId) return;

    const updatedBallot = buildCurrentComposerBallot();
    setBallots((prev) =>
      prev.map((b) => (b.ballotId === editingBallotId ? updatedBallot : b)),
    );
    clearComposerForNextPost();
  };

  const handleEditBallotRow = (ballot) => {
    setEditingBallotId(ballot.ballotId);
    loadBallotIntoForm(ballot);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRemoveBallotRow = (ballotId) => {
    setBallots((prev) => prev.filter((b) => b.ballotId !== ballotId));
    if (editingBallotId === ballotId) {
      clearComposerForNextPost();
    }
  };

  const handleImageUpload = async (index, file) => {
    if (!file) return;
    try {
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'voting-candidate-images');
      const res = await fetch(`${apiUrl}/api/upload/s3`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || errorData.error || 'Upload failed');
      }
      const result = await res.json();
      setCandidateImages((prevImages) => {
        const nextImages = {
          ...prevImages,
          [index]: {
            key: result.key || result.public_id,
            public_id: result.public_id || result.key,
            url:
              result.url ||
              result.secure_url ||
              (result.proxyUrl ? `${apiUrl}${result.proxyUrl}` : ''),
            provider: result.provider,
          },
        };
        syncActiveBallot({ candidateImages: nextImages });
        return nextImages;
      });
    } catch (err) {
      console.error('Failed to upload candidate image:', err);
      alert(err.message || 'Failed to upload image.');
    }
  };

  const handleClearImage = async (index) => {
    const image = candidateImages[index];
    if (image && (image.key || image.public_id || image.url || image.uuid)) {
      try {
        const token = localStorage.getItem('token');
        const keyOrUrl =
          image.key || image.public_id || image.url || image.uuid;
        const response = await fetch(
          `${apiUrl}/api/uploadcare/delete/${encodeURIComponent(keyOrUrl)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          console.warn('Image deletion warning:', errorData.message);
        }
      } catch (error) {
        console.error('Error deleting image:', error);
      }
    }
    setCandidateImages((prevImages) => {
      const newImages = { ...prevImages };
      delete newImages[index];
      syncActiveBallot({ candidateImages: newImages });
      return newImages;
    });
  };

  const getBallotCandidateNames = (ballot) => {
    if (
      Array.isArray(ballot?.checkedRows) &&
      ballot.checkedRows.length > 0 &&
      fileData.length > 0
    ) {
      return ballot.checkedRows
        .map((rowIndex) =>
          fileData[rowIndex]
            ? getCandidateDisplayName(fileData[rowIndex], rowIndex)
            : null,
        )
        .filter(Boolean);
    }
    return (Array.isArray(ballot?.selectedData) ? ballot.selectedData : []).map(
      (candidate, index) => getCandidateDisplayName(candidate, index),
    );
  };

  const handleEventFormSubmit = async (e) => {
    e.preventDefault();
    setCandidateSelectionError('');

    const hasEditorContent = Boolean(
      eventName.trim() || eventDescription.trim() || checkedRows.length > 0,
    );

    let ballotList = [...ballots];
    if (editingBallotId) {
      if (!validateComposerDraft()) return;
      const updated = buildCurrentComposerBallot();
      ballotList = ballotList.map((b) =>
        b.ballotId === editingBallotId ? updated : b,
      );
    } else if (hasEditorContent || ballotList.length === 0) {
      if (!validateComposerDraft()) return;
      ballotList = [...ballotList, buildCurrentComposerBallot()];
    }

    const ballotPayloads = ballotList.map((ballot) =>
      buildBallotPayload(ballot),
    );
    const primaryBallot = ballotPayloads[0];

    if (!primaryBallot?.name || !primaryBallot?.description) {
      setCandidateSelectionError(
        'Add at least one voting post with a Voting Name and Description.',
      );
      return;
    }

    const incompleteBallot = ballotPayloads.find(
      (ballot) => !ballot.name || !ballot.description,
    );
    if (incompleteBallot) {
      setCandidateSelectionError(
        'Every voting post must have a Voting Name and Description.',
      );
      return;
    }

    const hasAnyCandidate = ballotPayloads.some(
      (ballot) =>
        Array.isArray(ballot.selectedData) && ballot.selectedData.length > 0,
    );
    if ((!Array.isArray(fileData) || fileData.length === 0) && !hasAnyCandidate) {
      setCandidateSelectionError(
        'Please upload a Voters Excel File so voters can apply or be selected as candidates.',
      );
      return;
    }

    const missingFields = [];
    if (!eventDate) missingFields.push('date');
    if (!startTime) missingFields.push('startTime');
    if (!stopTime) missingFields.push('stopTime');

    if (missingFields.length > 0) {
      alert(`Please fill in all required fields: ${missingFields.join(', ')}`);
      return;
    }

    const originalBallotCount = editingEventId
      ? Math.max(1, editingOriginalBallotCount || 1)
      : 0;
    const creditsNeeded = editingEventId
      ? Math.max(0, ballotPayloads.length - originalBallotCount)
      : ballotPayloads.length;

    if (availableCredits < creditsNeeded) {
      alert(
        `You need ${creditsNeeded} voting credits for ${creditsNeeded} voting posts.`,
      );
      navigate('/planspage');
      return;
    }

    const selectedStart = new Date(`${eventDate}T${startTime}`);
    const selectedStop = new Date(`${eventDate}T${stopTime}`);
    const now = new Date();

    if (selectedStart < now) {
      alert(
        'Start time must be in the future. Please choose a valid date and time.',
      );
      return;
    }
    if (selectedStop < now) {
      alert(
        'Stop time must be in the future. Please choose a valid date and time.',
      );
      return;
    }
    if (selectedStop <= selectedStart) {
      alert('Stop time must be greater than Start time.');
      return;
    }

    const expiryTime = new Date(`${eventDate}T${stopTime}`).getTime();
    const isEditing = !!editingEventId;
    const eventId = editingEventId || uuidv4();
    const serializedCandidateImages = primaryBallot.candidateImages;
    const selectedCandidates = primaryBallot.selectedData;

    const formData = new FormData();
    formData.append('id', eventId);
    formData.append('date', eventDate);
    formData.append('startTime', startTime);
    formData.append('stopTime', stopTime);
    formData.append('name', primaryBallot.name);
    formData.append('description', primaryBallot.description);
    formData.append('selectedData', JSON.stringify(selectedCandidates));
    formData.append('fileData', JSON.stringify(fileData));
    formData.append('expiry', expiryTime.toString());
    formData.append('link', `${window.location.origin}/voting/${eventId}`);
    formData.append(
      'candidateImages',
      JSON.stringify(serializedCandidateImages),
    );
    formData.append('ballots', JSON.stringify(ballotPayloads));

    try {
      const token = localStorage.getItem('token');
      const url = isEditing
        ? `${apiUrl}/api/events/${editingEventId}`
        : `${apiUrl}/api/events`;
      const method = isEditing ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) {
        if (handleUnauthorizedResponse(response, navigate, setIsAuthenticated)) {
          return;
        }
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          errorData.message ||
            `Failed to ${isEditing ? 'update' : 'create'} event`,
        );
      }

      const result = await response.json();
      setGeneratedLink(
        result?.link || `${window.location.origin}/voting/${eventId}`,
      );
      setGeneratedApplyLink(`${window.location.origin}/apply/${eventId}`);
      setCopiedApplyLink(false);
      setEventCreated(true);
      setShowEventForm(false);
      fetchUserSubscription();

      // Reset form after success
      setTimeout(() => {
        setEventCreated(false);
        setEditingEventId(null);
        setEditingOriginalBallotCount(0);
        setFileName('');
        setFileData([]);
        setBallots([]);
        clearComposerForNextPost();
        setEventDate(getTodayDate());
        setStartTime('');
        setStopTime('');
        setShowEventForm(true);
        if (isEditing) {
          navigate('/voters', { replace: true });
        }
      }, isEditing ? 2500 : 8000);
    } catch (err) {
      console.error(
        `Failed to ${isEditing ? 'update' : 'create'} event:`,
        err,
      );
      setPopup({
        visible: true,
        title: 'Error',
        message:
          err.message ||
          `Failed to ${isEditing ? 'update' : 'create'} event. Please try again.`,
        onConfirm: () => setPopup((p) => ({ ...p, visible: false })),
        hideCancel: true,
      });
    }
  };

  const canSubmitEvent =
    fileData.length > 0 ||
    checkedRows.length > 0 ||
    ballots.some(
      (b) =>
        (Array.isArray(b.checkedRows) && b.checkedRows.length > 0) ||
        (Array.isArray(b.selectedData) && b.selectedData.length > 0),
    );

  const editingPostIndex = editingBallotId
    ? ballots.findIndex((b) => b.ballotId === editingBallotId)
    : -1;

  return (
    <div className='work-shell'>
      <PageTitle
        title={
          editingEventId
            ? 'Edit Voting Event | PrivateVoting'
            : 'Create Event | PrivateVoting'
        }
      />
      <Sidebar setIsAuthenticated={setIsAuthenticated} />
      <main className='work-page'>
        <div className='work-panel work-create-panel'>
          <div className='work-panel__header work-panel__header--row'>
            <div>
              <span className='work-kicker'>Builder</span>
              <h2>{editingEventId ? 'Edit Voting' : 'Create Voting'}</h2>
              <p>
                {editingEventId
                  ? 'Update schedule, voting posts, or candidate selections before voting starts.'
                  : 'Upload your voters Excel sheet, configure schedule, and select candidates for one or more voting posts.'}
              </p>
            </div>
            {editingEventId && (
              <button
                type='button'
                className='work-button work-button--light'
                onClick={() => navigate('/voters')}
              >
                Cancel Edit
              </button>
            )}
            {subscriptionMessage && (
              <div
                className='work-empty work-empty--info'
                style={{ marginTop: 8 }}
              >
                {subscriptionMessage}
              </div>
            )}
          </div>

          {!showEventForm ? (
            <div className='work-empty work-empty--action'>
              <FiPlus />
              <strong>No builder open</strong>
              <span>Create a new voting event or edit an existing one.</span>
              <button
                className='work-button work-button--primary'
                onClick={() => setShowEventForm(true)}
              >
                Create Voting
              </button>
            </div>
          ) : (
            <form onSubmit={handleEventFormSubmit} className='work-form'>
              <div className='work-upload-box'>
                <div>
                  <span>
                    <FiUploadCloud /> Upload Voters Excel File
                  </span>
                  <p>File uploaded: {fileName || 'No file selected'}</p>
                </div>
                <input
                  type='file'
                  accept='.xlsx'
                  onChange={handleFileUpload}
                />
                <a
                  className='work-link'
                  href='https://ucarecdn.com/fc73b582-f0fa-4069-aec3-d262bcae3236/'
                  target='_blank'
                  rel='noopener noreferrer'
                  download='AllDetailsFile.xlsm'
                >
                  <FiDownload /> Download sample file
                </a>
              </div>

              <div className='work-form-grid'>
                <label className='work-field'>
                  <span>Voting Date</span>
                  <input
                    type='date'
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    min={getTodayDate()}
                    required
                  />
                </label>
                <label className='work-field'>
                  <span>Start Time</span>
                  <input
                    type='time'
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    min={minStartTime}
                    required
                  />
                </label>
                <label className='work-field'>
                  <span>Stop Time</span>
                  <input
                    type='time'
                    value={stopTime}
                    onChange={(e) => setStopTime(e.target.value)}
                    min={minStopTime}
                    required
                  />
                </label>
              </div>

              {ballots.length > 0 && (
                <section className='work-posts-section'>
                  <div className='work-posts-section__header'>
                    <div>
                      <span className='work-kicker'>Added Voting Posts</span>
                      <h3>
                        Voting Posts ({ballots.length}{' '}
                        {ballots.length === 1 ? 'post' : 'posts'})
                      </h3>
                    </div>
                    <span className='work-status-pill'>
                      Each post uses 1 credit &bull; First post is default
                    </span>
                  </div>

                  <div className='work-table-wrap'>
                    <table className='work-table work-posts-table'>
                      <thead>
                        <tr>
                          <th>Voting Post</th>
                          <th>Voting Name</th>
                          <th>Description</th>
                          <th>Selected Candidates</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ballots.map((ballot, index) => {
                          const candidateNames =
                            getBallotCandidateNames(ballot);
                          const isEditingThisPost =
                            editingBallotId === ballot.ballotId;

                          return (
                            <tr
                              key={ballot.ballotId}
                              className={isEditingThisPost ? 'is-editing' : ''}
                            >
                              <td>
                                <div className='dash-table-ballots'>
                                  <strong>Post #{index + 1}</strong>
                                  <span>
                                    {index === 0 ? 'Default ballot' : '1 credit'}
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div className='dash-table-event-name'>
                                  <strong>
                                    {ballot.name || 'Untitled voting'}
                                  </strong>
                                  {isEditingThisPost && (
                                    <span className='dash-phase-badge dash-phase-badge--upcoming'>
                                      Currently Editing
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div className='dash-table-event-name'>
                                  <p>{ballot.description || 'No description'}</p>
                                </div>
                              </td>
                              <td>
                                <div className='work-candidate-chips'>
                                  {candidateNames.length > 0 ? (
                                    <>
                                      {candidateNames.slice(0, 4).map((cname, cIdx) => (
                                        <span
                                          key={`${ballot.ballotId}-${cIdx}`}
                                          className='work-candidate-chip'
                                        >
                                          {cname}
                                        </span>
                                      ))}
                                      {candidateNames.length > 4 && (
                                        <span className='work-candidate-chip'>
                                          +{candidateNames.length - 4} more (
                                          {candidateNames.length} total)
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className='dash-phase-badge dash-phase-badge--closed'>
                                      0 selected
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div className='dash-table-actions'>
                                  <button
                                    type='button'
                                    className='dash-action-btn dash-action-btn--amber'
                                    onClick={() => handleEditBallotRow(ballot)}
                                  >
                                    <FiEdit3 /> Edit
                                  </button>
                                  <button
                                    type='button'
                                    className='dash-action-btn dash-action-btn--danger'
                                    onClick={() =>
                                      handleRemoveBallotRow(ballot.ballotId)
                                    }
                                  >
                                    <FiTrash2 /> Remove
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <div className='work-post-composer' ref={composerRef} id='post-composer'>
                <div className='work-post-composer__bar'>
                  <div>
                    <span className='work-kicker'>
                      {editingBallotId
                        ? `Editing Voting Post #${editingPostIndex + 1}`
                        : ballots.length === 0
                          ? 'Voting Post Details'
                          : `New Voting Post #${ballots.length + 1}`}
                    </span>
                    <h3>
                      {editingBallotId
                        ? `Modify "${eventName || 'Untitled Post'}"`
                        : ballots.length === 0
                          ? 'Voting Name, Description & Candidates'
                          : 'Add Another Voting Post'}
                    </h3>
                  </div>

                  <div className='work-post-composer__actions'>
                    {editingBallotId ? (
                      <>
                        <button
                          type='button'
                          className='work-button work-button--primary work-button--small'
                          onClick={handleSaveEditedBallot}
                        >
                          <FiCheck /> Save Post Changes
                        </button>
                        <button
                          type='button'
                          className='work-button work-button--light work-button--small'
                          onClick={clearComposerForNextPost}
                        >
                          <FiX /> Done / New Post
                        </button>
                      </>
                    ) : (
                      <button
                        type='button'
                        className='work-button work-button--accent'
                        onClick={handleAddBallot}
                        title='Save current post to table and add another voting post'
                      >
                        <FiPlus /> Add Voting
                      </button>
                    )}
                  </div>
                </div>

                <div className='work-form-grid'>
                  <label className='work-field work-field--full'>
                    <span>
                      Voting Name{' '}
                      {ballots.length > 0 && !editingBallotId
                        ? `(Post #${ballots.length + 1})`
                        : ''}
                    </span>
                    <input
                      type='text'
                      placeholder='e.g. President, Secretary, Class Representative...'
                      value={eventName}
                      onChange={(e) => {
                        setEventName(e.target.value);
                        syncActiveBallot({ name: e.target.value });
                      }}
                      required={ballots.length === 0}
                    />
                  </label>
                  <label className='work-field work-field--full'>
                    <span>Description</span>
                    <textarea
                      placeholder='Describe this voting post or election instructions...'
                      value={eventDescription}
                      onChange={(e) => {
                        setEventDescription(e.target.value);
                        syncActiveBallot({ description: e.target.value });
                      }}
                      required={ballots.length === 0}
                    />
                  </label>
                </div>

                {fileData.length > 0 && (
                  <div className='work-table-wrap work-table-wrap--builder'>
                    <div
                      className='work-panel__header work-panel__header--row'
                      style={{ marginBottom: 10 }}
                    >
                      <div>
                        <span className='work-kicker'>Candidates (Optional)</span>
                        <h3>
                          Selected Candidates
                          {eventName ? ` for ${eventName}` : ''}
                        </h3>
                        <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#667066' }}>
                          Optional during event setup &mdash; you can pre-select
                          candidates below, or share the public Candidate
                          Application Link so voters can apply directly.
                        </p>
                      </div>
                      <span className='work-status-pill'>
                        {checkedRows.length} selected / {fileData.length} voters
                      </span>
                    </div>
                    <div style={{ margin: '8px 0 12px' }}>
                      <input
                        type='text'
                        className='work-search-input'
                        placeholder='Search by Id Number, Name, etc...'
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                        style={{
                          width: '100%',
                          maxWidth: 420,
                        }}
                      />
                    </div>
                    <table className='work-table'>
                      <thead>
                        <tr>
                          <th>Sr.No</th>
                          <th>Select</th>
                          <th>Id Number</th>
                          <th>Name</th>
                          <th>Image</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredFileData.map((data, idx) => {
                          const fileIndex = findFileIndexForRow(data);
                          const checked =
                            fileIndex >= 0 && checkedRows.includes(fileIndex);
                          const idNumber =
                            data['Id Number'] || data.id || data.ID || '';
                          const candidateName = data.Name || data.name || '';

                          return (
                            <tr
                              key={fileIndex >= 0 ? fileIndex : idx}
                              className={checked ? 'is-selected' : ''}
                            >
                              <td>{idx + 1}</td>
                              <td>
                                <input
                                  type='checkbox'
                                  checked={checked}
                                  onChange={() =>
                                    handleCheckboxChange(fileIndex)
                                  }
                                />
                              </td>
                              <td>{idNumber}</td>
                              <td>{candidateName}</td>
                              <td>
                                <div className='work-image-upload-cell'>
                                  {checked ? (
                                    <input
                                      type='file'
                                      accept='image/*'
                                      onClick={(e) => {
                                        e.currentTarget.value = '';
                                      }}
                                      onChange={async (e) => {
                                        const file =
                                          e.target.files && e.target.files[0];
                                        if (!file) return;
                                        await handleImageUpload(
                                          fileIndex,
                                          file,
                                        );
                                      }}
                                    />
                                  ) : (
                                    <span className='work-image-upload-placeholder'>
                                      Select candidate first
                                    </span>
                                  )}
                                  {checked && candidateImages[fileIndex] && (
                                    <div className='work-image-preview'>
                                      <img
                                        src={
                                          resolveStoredImageUrl(
                                            candidateImages[fileIndex],
                                            s3BucketUrl,
                                            apiUrl,
                                          ) ||
                                          candidateImages[fileIndex].url ||
                                          ''
                                        }
                                        alt={`Candidate ${fileIndex}`}
                                      />
                                      <button
                                        type='button'
                                        className='work-button work-button--danger work-button--small'
                                        onClick={() =>
                                          handleClearImage(fileIndex)
                                        }
                                      >
                                        <FiImage /> Clear
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                {candidateSelectionError && (
                  <div
                    className='work-empty work-empty--error'
                    style={{ marginBottom: 8 }}
                  >
                    {candidateSelectionError}
                  </div>
                )}
                <button
                  type='submit'
                  className='work-button work-button--primary work-button--full'
                  disabled={!canSubmitEvent}
                >
                  {editingEventId
                    ? 'Update Voting Event'
                    : 'Create Voting Event'}
                </button>
              </div>
            </form>
          )}

          {eventCreated && (
            <div className='work-success-box' style={{ display: 'grid', gap: 10 }}>
              <h3>
                {editingEventId
                  ? 'Voting Updated Successfully'
                  : 'Voting Created Successfully'}
              </h3>
              <div>
                <strong style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>
                  Public Voting &amp; Review Link:
                </strong>
                <a
                  className='work-link'
                  href={generatedLink}
                  target='_blank'
                  rel='noopener noreferrer'
                >
                  <FiExternalLink /> {generatedLink}
                </a>
              </div>
              {generatedApplyLink && (
                <div>
                  <strong style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>
                    Public Candidate Enrollment Link (share with voters to apply):
                  </strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <a
                      className='work-link'
                      href={generatedApplyLink}
                      target='_blank'
                      rel='noopener noreferrer'
                    >
                      <FiExternalLink /> {generatedApplyLink}
                    </a>
                    <button
                      type='button'
                      className='dash-action-btn dash-action-btn--neutral'
                      onClick={() => {
                        navigator.clipboard?.writeText(generatedApplyLink);
                        setCopiedApplyLink(true);
                      }}
                    >
                      {copiedApplyLink ? <FiCheck /> : <FiCopy />}
                      {copiedApplyLink ? 'Copied' : 'Copy Apply Link'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <Popup {...popup} setPopup={setPopup} />
        <Footer />
      </main>
    </div>
  );
};

export default CreateEvent;
