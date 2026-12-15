import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ResearchDataProvider } from '@/context/ResearchData';
import { AppShell } from '@/components/layout/AppShell';
import { AdminRoute } from '@/components/layout/AdminRoute';
import { LandingPage } from '@/routes/LandingPage';
import { DashboardPage } from '@/routes/DashboardPage';
import { ProvincesPage } from '@/routes/ProvincesPage';
import { StationsPage } from '@/routes/StationsPage';
import { StationPage } from '@/routes/StationPage';
import { ForecastingPage } from '@/routes/ForecastingPage';
import { AboutDataPage } from '@/routes/AboutDataPage';
import { LoginPage } from '@/routes/LoginPage';
import { AdminPage } from '@/routes/admin/AdminPage';
import { NotFoundPage } from '@/routes/NotFoundPage';
import '@/routes/pages.css';

// The analytical pages read the FastAPI /research/* service directly (see
// src/lib/researchApi.ts) and are public. Sign-in only gates administration,
// and stays closed until a Supabase project is configured (src/lib/supabase.ts).
export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ResearchDataProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AppShell />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/provinces" element={<ProvincesPage />} />
              <Route path="/stations" element={<StationsPage />} />
              <Route path="/stations/:station" element={<StationPage />} />
              <Route path="/forecasting" element={<ForecastingPage />} />
              <Route path="/about-data" element={<AboutDataPage />} />
              <Route element={<AdminRoute />}>
                <Route path="/admin" element={<AdminPage />} />
              </Route>
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </ResearchDataProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
