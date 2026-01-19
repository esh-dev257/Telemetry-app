import { useEffect, useMemo, useState } from "react";
import {
  Play,
  Square,
  Activity,
  Cpu,
  Wifi,
  Zap,
  Thermometer,
} from "lucide-react";

const API = "http://localhost:8080";
const cols = [
  "Id",
  "Timestamp",
  "Temperature",
  "Position",
  "Pressure",
  "Humidity",
  "Velocity",
  "Status",
  "BatteryLevel",
];

export default function App() {
  const [rowsById, setRowsById] = useState({});
  const [isStreaming, setIsStreaming] = useState(false);

  // Convert map to sorted array
  const rows = useMemo(
    () =>
      Object.values(rowsById).sort((a, b) =>
        String(a.Id).localeCompare(String(b.Id)),
      ),
    [rowsById],
  );

  useEffect(() => {
    // 1. Initial Load
    fetch(`${API}/api/telemetry`)
      .then((r) => r.json())
      .then((data) => {
        const map = {};
        data.forEach((x) => (map[String(x.Id)] = x));
        setRowsById(map);
      })
      .catch((err) => console.error("Initial fetch failed", err));

    // 2. Realtime SSE
    const es = new EventSource(`${API}/api/events`);

    es.addEventListener("telemetry", (msg) => {
      const payload = JSON.parse(msg.data);
      const id = String(payload.Id);
      setRowsById((prev) => ({ ...prev, [id]: payload }));
    });

    es.onerror = () => {
      // Optional: Handle connection loss visuals here
      // setIsStreaming(false);
    };

    return () => es.close();
  }, []);

  const handleStart = () => {
    setIsStreaming(true);
    fetch(`${API}/api/start`, { method: "POST" }).catch((e) =>
      console.error(e),
    );
  };

  const handleStop = () => {
    setIsStreaming(false);
    fetch(`${API}/api/stop`, { method: "POST" }).catch((e) => console.error(e));
  };

  return (
    <div className="telemetry-container">
      {/* --- PURE CSS STYLES --- */}
      <style>{`
        :root {
          --bg-dark: #050509;
          --bg-panel: #0a0a12;
          --bg-header: rgba(10, 10, 18, 0.95);
          --primary: #00f0ff;
          --primary-dim: rgba(0, 240, 255, 0.1);
          --success: #00ff9d;
          --danger: #ff0055;
          --warning: #ffcc00;
          --text-main: #e0e6ed;
          --text-muted: #6b7280;
          --border: #1f2937;
          --font-display: system-ui, -apple-system, sans-serif;
          --font-mono: 'SF Mono', 'Fira Code', Consolas, monospace;
        }

        * { box-sizing: border-box; }

        .telemetry-container {
          background-color: var(--bg-dark);
          color: var(--text-main);
          min-height: 100vh;
          font-family: var(--font-display);
          padding: 24px;
          position: relative;
          overflow: hidden;
        }

        .telemetry-container::before {
          content: "";
          position: absolute;
          top: 0; left: 0; right: 0; bottom: 0;
          background-image: 
            linear-gradient(rgba(31, 41, 55, 0.2) 1px, transparent 1px),
            linear-gradient(90deg, rgba(31, 41, 55, 0.2) 1px, transparent 1px);
          background-size: 40px 40px;
          z-index: 0;
          pointer-events: none;
        }

        .dashboard-wrapper {
          position: relative;
          z-index: 1;
          max-width: 1600px;
          margin: 0 auto;
        }

        /* HEADER */
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
          padding-bottom: 20px;
          border-bottom: 1px solid var(--border);
        }

        .title-group h2 {
          margin: 0;
          font-size: 28px;
          font-weight: 800;
          text-transform: uppercase;
          background: linear-gradient(90deg, #fff, var(--text-muted));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .subtitle {
          font-family: var(--font-mono);
          font-size: 12px;
          color: var(--primary);
          opacity: 0.8;
          margin-top: 4px;
          letter-spacing: 1px;
        }

        /* CONTROLS */
        .controls {
          display: flex;
          gap: 16px;
          align-items: center;
          background: var(--bg-panel);
          padding: 8px 16px;
          border: 1px solid var(--border);
          border-radius: 8px;
          box-shadow: 0 4px 20px rgba(0,0,0,0.4);
        }

        .status-indicator {
          display: flex;
          align-items: center;
          gap: 8px;
          padding-right: 16px;
          border-right: 1px solid var(--border);
          font-family: var(--font-mono);
          font-size: 11px;
          font-weight: 600;
        }

        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background-color: var(--danger);
          box-shadow: 0 0 8px var(--danger);
          transition: 0.3s ease;
        }

        .dot.active {
          background-color: var(--success);
          box-shadow: 0 0 8px var(--success);
          animation: pulse 1.5s infinite;
        }

        .btn {
          background: transparent;
          border: 1px solid var(--border);
          color: var(--text-main);
          padding: 8px 16px;
          font-family: var(--font-mono);
          font-size: 12px;
          text-transform: uppercase;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 8px;
          transition: all 0.2s;
          border-radius: 4px;
        }

        .btn:hover:not(:disabled) {
          background: rgba(255,255,255,0.05);
        }

        .btn-primary {
          border-color: var(--primary);
          color: var(--primary);
          background: var(--primary-dim);
        }
        
        .btn-primary:hover:not(:disabled) {
          background: rgba(0, 240, 255, 0.2);
          box-shadow: 0 0 15px rgba(0, 240, 255, 0.3);
        }

        .btn-stop {
          border-color: var(--danger);
          color: var(--danger);
        }
        
        .btn-stop:hover:not(:disabled) {
           background: rgba(255, 0, 85, 0.1);
        }

        .btn:disabled {
          opacity: 0.3;
          cursor: not-allowed;
          filter: grayscale(1);
        }

        /* TABLE */
        .table-window {
          background: var(--bg-panel);
          border: 1px solid var(--border);
          border-radius: 8px;
          box-shadow: 0 0 0 1px rgba(0,0,0,0.5), 0 10px 30px rgba(0,0,0,0.5);
          display: flex;
          flex-direction: column;
          height: 70vh;
        }

        .table-header-info {
          display: flex;
          justify-content: space-between;
          padding: 12px 20px;
          background: rgba(255,255,255,0.02);
          border-bottom: 1px solid var(--border);
          font-family: var(--font-mono);
          font-size: 11px;
          color: var(--text-muted);
        }

        .table-scroll {
          overflow: auto;
          flex: 1;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
        }

        thead {
          position: sticky;
          top: 0;
          z-index: 10;
          background: var(--bg-header);
          backdrop-filter: blur(8px);
        }

        th {
          padding: 14px 16px;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: var(--text-muted);
          font-weight: 600;
          border-bottom: 1px solid var(--border);
        }

        td {
          padding: 10px 16px;
          border-bottom: 1px solid rgba(255,255,255,0.03);
          font-family: var(--font-mono);
          font-size: 13px;
          color: var(--text-main);
          white-space: nowrap;
          transition: background 0.1s;
        }

        tr:hover td {
          background: rgba(0, 240, 255, 0.03);
          color: #fff;
        }

        /* Specific Column Styles */
        td:nth-child(1) { color: var(--primary); font-weight: bold; } /* Id */
        td:nth-child(2) { color: var(--text-muted); font-size: 11px; } /* Time */
        td:last-child { font-weight: bold; } /* Battery */

        /* Scrollbar */
        .table-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
        .table-scroll::-webkit-scrollbar-track { background: var(--bg-dark); }
        .table-scroll::-webkit-scrollbar-thumb { background: #333; border-radius: 5px; border: 2px solid var(--bg-dark); }
        .table-scroll::-webkit-scrollbar-thumb:hover { background: #555; }

        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(0, 255, 157, 0.4); }
          70% { box-shadow: 0 0 0 6px rgba(0, 255, 157, 0); }
          100% { box-shadow: 0 0 0 0 rgba(0, 255, 157, 0); }
        }
      `}</style>

      <div className="dashboard-wrapper">
        <header className="header">
          <div className="title-group">
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <Cpu color="var(--primary)" size={28} />
              <h2>
                Telemetry{" "}
                <span style={{ color: "var(--primary)" }}>Dashboard</span>
              </h2>
            </div>
          </div>

          <div className="controls">
            <div className="status-indicator">
              <span className={`dot ${isStreaming ? "active" : ""}`}></span>
              <span
                style={{
                  color: isStreaming ? "var(--success)" : "var(--text-muted)",
                }}
              >
                {isStreaming ? "RECEIVING DATA" : "OFFLINE"}
              </span>
            </div>

            <button
              className="btn btn-primary"
              onClick={handleStart}
              disabled={isStreaming}
            >
              <Play size={14} fill={isStreaming ? "none" : "currentColor"} />{" "}
              Start
            </button>

            <button
              className="btn btn-stop"
              onClick={handleStop}
              disabled={!isStreaming}
            >
              <Square size={14} fill={!isStreaming ? "none" : "currentColor"} />{" "}
              Stop
            </button>
          </div>
        </header>

        <div className="table-window">
          <div className="table-header-info">
            <div style={{ display: "flex", gap: "24px" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Activity size={12} color="var(--primary)" /> NODES:{" "}
                {rows.length}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Wifi size={12} color="var(--success)" /> CONNECTION: OK
              </span>
            </div>
            <div>STATUS: {isStreaming ? "RUNNING" : "IDLE"}</div>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={cols.length}
                      style={{
                        textAlign: "center",
                        padding: "60px",
                        color: "var(--text-muted)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <Zap size={32} opacity={0.2} />
                        NO TELEMETRY DATA
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.Id || i}>
                      {cols.map((c) => {
                        const val = r[c] ?? "";

                        // Optional: Add simple color logic for status or battery
                        let style = {};
                        if (c === "BatteryLevel") {
                          const num = parseInt(val, 10);
                          if (num < 20) style = { color: "var(--danger)" };
                          else if (num < 50)
                            style = { color: "var(--warning)" };
                          else style = { color: "var(--success)" };
                        }
                        if (c === "Status" && val === "ERROR")
                          style = { color: "var(--danger)" };

                        return (
                          <td key={c} style={style}>
                            {String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
