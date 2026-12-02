import React from 'react';
import './Popup.css';

const Popup = ({
  title,
  message,
  visible,
  onClose,
  onConfirm,
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  confirmTone = 'primary',
  confirmDisabled = false,
  children,
  hideCancel,
}) => {
  if (!visible) return null;

  const confirmBtnClass =
    confirmTone === 'danger'
      ? 'pv-modal-btn pv-modal-btn--danger'
      : 'pv-modal-btn pv-modal-btn--primary';

  return (
    <div
      className='pv-modal-overlay'
      role='dialog'
      aria-modal='true'
      onClick={onClose}
    >
      <div className='pv-modal-card' onClick={(e) => e.stopPropagation()}>
        <div className='pv-modal-header'>
          <h2>{title || 'Confirm'}</h2>
          <button
            type='button'
            className='pv-modal-close'
            onClick={onClose}
            aria-label='Close modal'
          >
            &times;
          </button>
        </div>
        <div className='pv-modal-body'>
          {message && <p>{message}</p>}
          {children}
        </div>
        <div className='pv-modal-footer'>
          {!hideCancel && (
            <button
              type='button'
              className='pv-modal-btn pv-modal-btn--cancel'
              onClick={onClose}
            >
              {cancelLabel}
            </button>
          )}
          {onConfirm && (
            <button
              type='button'
              className={confirmBtnClass}
              onClick={onConfirm}
              disabled={confirmDisabled}
            >
              {confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Popup;
