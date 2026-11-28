import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { InitialPinSetup, PinVerification } from "./auth/AuthScreens";
import { useAuth } from "./auth/AuthContext";
import { useInactivityLock } from "./auth/useInactivityLock";
import { CustomerAccountPage } from "./pages/CustomerAccountPage";
import { DashboardPage } from "./pages/DashboardPage";
import { VoiceEntryPage } from "./pages/VoiceEntryPage";

export default function App() {
  const { state } = useAuth();
  useInactivityLock();

  if (state === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background text-text-secondary">
        Loading BolKhaata…
      </main>
    );
  }
  if (state === "setup_required") return <InitialPinSetup />;
  if (state === "locked") return <PinVerification />;

  return (
    <AppLayout>
      <Routes>
        <Route element={<DashboardPage />} path="/" />
        <Route element={<CustomerAccountPage />} path="/customers/:customerId" />
        <Route element={<VoiceEntryPage />} path="/voice" />
        <Route element={<Navigate replace to="/" />} path="*" />
      </Routes>
    </AppLayout>
  );
}
