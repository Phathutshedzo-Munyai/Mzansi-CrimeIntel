import { createContext, useContext, type ReactNode } from 'react';
import { fetchModelInfo, fetchStationList } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import type { ResearchModelInfo, ResearchStation } from '@/types/research';

interface ResearchData {
  stations: ResearchStation[] | null;
  model: ResearchModelInfo | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

const ResearchDataContext = createContext<ResearchData | null>(null);

// The station list and model summary back every page, so they load once here
// rather than once per route.
export function ResearchDataProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useAsync(() => Promise.all([fetchStationList(), fetchModelInfo()]), []);
  return (
    <ResearchDataContext.Provider
      value={{ stations: data?.[0] ?? null, model: data?.[1] ?? null, error, loading, reload }}
    >
      {children}
    </ResearchDataContext.Provider>
  );
}

export function useResearchData(): ResearchData {
  const ctx = useContext(ResearchDataContext);
  if (!ctx) throw new Error('useResearchData must be used within a ResearchDataProvider.');
  return ctx;
}
