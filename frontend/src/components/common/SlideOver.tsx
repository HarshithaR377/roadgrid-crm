import React from 'react';
import { Icon } from './Icon';

interface SlideOverProps {
  onClose: () => void;
  header: React.ReactNode;
  children: React.ReactNode;
}

export function SlideOver({ onClose, header, children }: SlideOverProps) {
  return (
    <div className="slideover-wrap">
      <div className="slideover-backdrop" onClick={onClose} />
      <div className="slideover">
        <div className="slideover-head">
          {header}
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="slideover-body">{children}</div>
      </div>
    </div>
  );
}
