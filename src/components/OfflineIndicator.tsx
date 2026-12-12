import React from 'react';
import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus.ts';

export const OfflineIndicator: React.FC<{pendingSyncCount: number}> = ({pendingSyncCount}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingSyncCount === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {!isOnline
          ? 'Sin señal en la calle — se guarda en tu cel y se sube al reconectar.'
          : `Sincronizando ${pendingSyncCount} cambios pendientes…`}
      </span>
    </div>
  );
};
