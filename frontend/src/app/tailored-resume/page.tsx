'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TailoredResumeView } from '@/components/TailoredResumeView';
import { getApplicationResult } from '@/lib/application-result';
import { JobAgentResponse } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Loader2 } from 'lucide-react';

export default function TailoredResumePage() {
  const router = useRouter();
  const { isLoading } = useAuth();
  const [data] = useState<JobAgentResponse | null>(() => getApplicationResult());

  // Wait for auth to settle so the first client render matches the server render.
  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <div className="flex items-center space-x-3 text-muted text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading…</span>
        </div>
      </div>
    );
  }

  return (
    <TailoredResumeView
      data={data}
      onBackToDashboard={() => router.push('/dashboard')}
      onGoToCoverLetter={() => router.push('/cover-letter')}
    />
  );
}
