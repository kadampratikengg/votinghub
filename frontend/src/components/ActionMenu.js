import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiMoreVertical } from 'react-icons/fi';

/**
 * Reusable 3-dot dropdown action menu rendered via portal so table scroll
 * containers never clip the menu.
 */
const ActionMenu = ({
  items = [],
  label = 'Open actions',
  badgeCount = 0,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, right: 0, openUp: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const visibleItems = items.filter(Boolean);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(340, visibleItems.length * 42 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();

    const handleOutside = (event) => {
      if (
        triggerRef.current?.contains(event.target) ||
        menuRef.current?.contains(event.target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleScrollOrResize = (event) => {
      if (event?.target && menuRef.current?.contains(event.target)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, visibleItems.length]);

  if (visibleItems.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type='button'
        className={`dash-kebab-btn ${open ? 'is-open' : ''}`}
        aria-haspopup='menu'
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <FiMoreVertical />
        {badgeCount > 0 && (
          <span className='dash-kebab-badge'>{badgeCount}</span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role='menu'
            className={`dash-kebab-menu ${coords.openUp ? 'is-up' : ''}`}
            style={{
              top: `${coords.top}px`,
              right: `${coords.right}px`,
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {visibleItems.map((item, idx) => {
              const toneClass = item.tone
                ? `dash-kebab-item--${item.tone}`
                : '';

              if (item.href) {
                return (
                  <a
                    key={item.id || idx}
                    role='menuitem'
                    href={item.href}
                    target={item.target || '_blank'}
                    rel='noopener noreferrer'
                    className={`dash-kebab-item ${toneClass}`}
                    onClick={() => setOpen(false)}
                  >
                    {item.icon && (
                      <span className='dash-kebab-item__icon'>{item.icon}</span>
                    )}
                    <span className='dash-kebab-item__label'>
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge !== null && (
                      <span className='dash-kebab-item__badge'>
                        {item.badge}
                      </span>
                    )}
                  </a>
                );
              }

              return (
                <button
                  key={item.id || idx}
                  type='button'
                  role='menuitem'
                  disabled={item.disabled}
                  className={`dash-kebab-item ${toneClass}`}
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                >
                  {item.icon && (
                    <span className='dash-kebab-item__icon'>{item.icon}</span>
                  )}
                  <span className='dash-kebab-item__label'>{item.label}</span>
                  {item.badge !== undefined && item.badge !== null && (
                    <span className='dash-kebab-item__badge'>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
};

export default ActionMenu;
