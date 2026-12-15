import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { UiProvider } from './context/UiContext';
import { PageSkeleton } from './components/Skeletons';
import DashboardLayout from './layouts/DashboardLayout';

const Login = lazy(() => import('./pages/Login/Login'));
const Register = lazy(() => import('./pages/Login/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard/Dashboard'));
const Templates = lazy(() => import('./pages/Templates/Templates'));
const Recipients = lazy(() => import('./pages/Recipients/Recipients'));
const Campaigns = lazy(() => import('./pages/Campaigns/Campaigns'));
const History = lazy(() => import('./pages/History/History'));
const Settings = lazy(() => import('./pages/Settings/Settings'));

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 max-w-6xl mx-auto">
        <PageSkeleton />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

const RouteFallback = () => (
  <div className="p-4 sm:p-8 max-w-7xl mx-auto">
    <PageSkeleton />
  </div>
);

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <UiProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />

                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <DashboardLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/dashboard" replace />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="templates" element={<Templates />} />
                  <Route path="recipients" element={<Recipients />} />
                  <Route path="campaigns" element={<Campaigns />} />
                  <Route path="history" element={<History />} />
                  <Route path="settings" element={<Settings />} />
                </Route>

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </UiProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
