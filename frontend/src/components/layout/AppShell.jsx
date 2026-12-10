import { useState } from "react";
import Navbar from "./Navbar";
import Sidebar from "./Sidebar";

export default function AppShell({ eyebrow, title, subtitle, action, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  return (
    <div className="app-layout">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="main-area">
        <Navbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="nx-page">
          <div className="nx-head-row">
            <div>
              {eyebrow ? <div className="nx-eyebrow">{eyebrow}</div> : null}
              <h1 className="nx-title">{title}</h1>
              {subtitle ? <p className="nx-subtitle">{subtitle}</p> : null}
            </div>
            {action || null}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
