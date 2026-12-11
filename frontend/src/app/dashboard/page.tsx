'use client';

import React, { useEffect, useState } from 'react';
import { JobAnalysisDashboard } from '@/components/JobAnalysisDashboard';
import { useRouter } from 'next/navigation';
import { getApplicationResult, saveApplicationResult } from '@/lib/application-result';
import { getLatestJobAnalysisApi } from '@/lib/api';
import { JobAgentResponse } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Loader2 } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const { token, isAuthenticated, isLoading } = useAuth();
  const [data, setData] = useState<JobAgentResponse | null>(null);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      setIsFetchingData(true);

      // Check session storage first for instant rendering
      const sessionResult = getApplicationResult();
      if (sessionResult) {
        setData(sessionResult);
        setIsFetchingData(false);
      }

      // Guests only have this tab's result; signed-in users also get their latest saved analysis.
      if (!isAuthenticated) {
        setIsFetchingData(false);
        return;
      }
      try {
        const latestFromDb = await getLatestJobAnalysisApi(token || undefined);
        if (latestFromDb) {
          setData(latestFromDb);
          saveApplicationResult(latestFromDb);
        } else if (!sessionResult) {
          setData(null);
        }
      } catch (err) {
        console.warn('Failed to load user dashboard from API:', err);
      } finally {
        setIsFetchingData(false);
      }
    };

    if (!isLoading) {
      loadDashboardData();
    }
  }, [isAuthenticated, isLoading, token]);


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
    <JobAnalysisDashboard
      data={data}
      onReset={() => router.push('/analyze')}
      onTailorResume={() => router.push('/tailored-resume')}
      onGenerateCoverLetter={() => router.push('/cover-letter')}
    />
  );
}
