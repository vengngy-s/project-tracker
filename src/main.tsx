import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Alert, Button, FeedbackProvider, Loading } from './components/ui';
import './index.css';
import { configured } from './lib/api';
import { AuthProvider, DataProvider, useAuth } from './lib/data';
import Activities from './pages/Activities';
import { Forgot, Frame, Register, Reset, SignIn, TurnedOff } from './pages/AuthPages';
import { ProjectDetail, Projects } from './pages/Projects';
import Settings from './pages/Settings';
import Team from './pages/Team';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Bau = lazy(() => import('./pages/Bau'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Learning = lazy(() => import('./pages/Learning'));
const Member = lazy(() => import('./pages/Member'));
const Reports = lazy(() => import('./pages/Reports'));
const Import = lazy(() => import('./pages/Import'));

function App() {
  const { profile, ready, error, reload } = useAuth();
  if (!ready) return <Loading />;
  if (error) return <Frame title="Something is not working"><Alert>{error}</Alert><Button className="mt-4" onClick={reload}>Try again</Button></Frame>;
  if (!profile) return (
    <Routes><Route path="/register" element={<Register />} /><Route path="/forgot" element={<Forgot />} /><Route path="/reset" element={<Reset />} /><Route path="*" element={<SignIn />} /></Routes>
  );
  if (!profile.active) return <TurnedOff />;
  const staff = profile.role !== 'member', adds = staff || !!profile.lead;
  return (
    <DataProvider key={profile.$id}>
      <Suspense fallback={<Loading />}>
        <Routes><Route element={<Layout />}>
          <Route index element={<Dashboard />} /><Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="activities" element={<Activities />} /><Route path="settings" element={<Settings />} />
          <Route path="bau" element={<Bau />} /><Route path="calendar" element={<Calendar />} /><Route path="learning" element={<Learning />} /><Route path="team/:id" element={<Member />} />
          <Route path="reports" element={<Reports />} />
          {adds && <Route path="import" element={<Import />} />}{staff && <Route path="team" element={<Team />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route></Routes>
      </Suspense>
    </DataProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter basename={import.meta.env.BASE_URL}><FeedbackProvider>
    {configured ? <AuthProvider><App /></AuthProvider> : <Frame title="Connect Appwrite"><p>Copy .env.example to .env and fill in your Appwrite details. The steps are in README.md.</p></Frame>}
  </FeedbackProvider></BrowserRouter></StrictMode>,
);
