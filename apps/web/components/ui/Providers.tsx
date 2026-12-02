'use client';

import { TooltipLayer } from './TooltipLayer';
import { ToastProvider } from './Toast';
import { VoiceProvider } from './VoiceProvider';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <VoiceProvider>
        {children}
        <TooltipLayer />
      </VoiceProvider>
    </ToastProvider>
  );
}
