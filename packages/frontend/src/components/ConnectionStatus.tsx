import { Wifi, WifiOff } from 'lucide-react';

import type { ConnectionStatus as Status } from '../hooks/useSocket.js';
import { cn } from '../lib/utils.js';

interface ConnectionStatusProps {
  status: Status;
}

const config: Record<Status, { label: string; color: string }> = {
  connected: { label: 'Connected', color: 'text-green-600' },
  connecting: { label: 'Connecting…', color: 'text-yellow-600' },
  disconnected: { label: 'Disconnected', color: 'text-red-600' },
};

export function ConnectionStatus({ status }: ConnectionStatusProps) {
  const { label, color } = config[status];
  const Icon = status === 'disconnected' ? WifiOff : Wifi;

  return (
    <div className={cn('flex items-center gap-1.5 text-sm', color)} aria-live="polite">
      <Icon className="h-4 w-4" />
      <span>{label}</span>
    </div>
  );
}
