import AppRoutes from "./routes/AppRoutes";
import BottomNav from "./components/layout/BottomNav";
import RealtimeProvider from "./realtime/RealtimeProvider";

function App() {
  return (
    <RealtimeProvider>
      <AppRoutes />
      <BottomNav />
    </RealtimeProvider>
  );
}

export default App;
