import React, { createContext, useCallback, useContext, useState } from 'react';
import { Icon } from '@/components/common/Icon';

interface ToastItem {
  id: string;
  message: string;
  tone: 'ok' | 'error';
}

interface ToastContextValue {
  pushToast: (message: string, tone?: 'ok' | 'error') => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3200);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="toast-wrap">
        {toasts.map((t) => (
          <div className={'toast' + (t.tone === 'error' ? ' toast-error' : '')} key={t.id}>
            <Icon name={t.tone === 'ok' ? 'checkCircle' : 'alert'} size={16} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}
