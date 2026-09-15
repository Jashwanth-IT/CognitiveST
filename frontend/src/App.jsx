import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PatientsPage from './pages/PatientsPage';
import AlertsPage from './pages/AlertsPage';
import AIAnalysisPage from './pages/AIAnalysisPage';
import CognitiveReportPage from './pages/CognitiveReportPage';
import Screening from './pages/Screening';

const ProtectedRoute = ({ children }) => {
  const token = useAuthStore((s) => s.token);
  return token ? children : <Navigate to="/login" replace />;
};

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Standalone full-screen routes (no Layout sidebar) */}
      <Route
        path="/screening"
        element={
          <ProtectedRoute>
            <Screening />
          </ProtectedRoute>
        }
      />

      {/* Layout-wrapped routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="dashboard" element={<Navigate to="/" replace />} />
        <Route path="patients" element={<PatientsPage />} />
        <Route path="alerts" element={<AlertsPage />} />

        {/* Legacy AI Analysis (Sepsis/Drug) — kept so old links don't break */}
        <Route path="ai" element={<AIAnalysisPage />} />

        {/* Cognitive XAI Report — primary destination from Screening */}
        <Route path="reports" element={<CognitiveReportPage />} />
        <Route path="ai-analysis" element={<CognitiveReportPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
