import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/routes/OverviewPage';
import { ProvincesPage } from '@/routes/ProvincesPage';
import { StationsPage } from '@/routes/StationsPage';
import { ComparePage } from '@/routes/ComparePage';
import { NotFoundPage } from '@/routes/NotFoundPage';

// This presentation build reads directly from the FastAPI /research/*
// service (see src/lib/researchApi.ts) rather than Supabase -- no project
// is configured in this environment, and the dashboard is public
// (no sign-in) for the demo. AuthProvider/ProtectedRoute/LoginPage still
// exist (src/context/AuthContext.tsx, src/components/layout/ProtectedRoute.tsx,
// src/routes/LoginPage.tsx) for when a real deployment adds auth back in,
// but are intentionally not wired into the active route tree here.

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/provinces" element={<ProvincesPage />} />
          <Route path="/stations" element={<StationsPage />} />
          <Route path="/compare" element={<ComparePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
