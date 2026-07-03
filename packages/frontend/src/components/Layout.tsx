import { type ReactNode } from 'react';

import type { ConnectionStatus as Status } from '../hooks/useSocket.js';
import { ConnectionStatus } from './ConnectionStatus.js';

interface LayoutProps {
  children: ReactNode;
  connectionStatus?: Status;
}

export function Layout({ children, connectionStatus }: LayoutProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b bg-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          <h1 className="text-lg font-semibold tracking-tight">
            CSV Collaboration
          </h1>
          {connectionStatus && (
            <ConnectionStatus status={connectionStatus} />
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
