import { useEffect, useMemo, useRef, useState } from "react"; // I use React tools for memory, loading, camera control, and tidy filtering.
import "./App.css"; // I load the design file so the app looks like a proper dashboard.

const API_URL = "http://localhost:5000/api"; // I keep the backend base link in one place.

function App() {
  const [theme, setTheme] = useState("standard"); // I store the selected theme.
  const [mode, setMode] = useState("kiosk"); // I store the current screen.
  const [message, setMessage] = useState("System ready."); // I show clear feedback to the user.
  const [token, setToken] = useState(localStorage.getItem("smartKioskToken") || ""); // I keep the login token.
  const [user, setUser] = useState(JSON.parse(localStorage.getItem("smartKioskUser") || "null")); // I keep logged-in user data.
  const [loginForm, setLoginForm] = useState({ email: "admin@test.com", password: "123456" }); // I keep the demo admin login ready.
  const [players, setPlayers] = useState([]); // I store all protected player records.
  const [auditLogs, setAuditLogs] = useState([]); // I store admin audit logs.
  const [selectedPlayerId, setSelectedPlayerId] = useState(""); // I store selected player.
  const [qrInput, setQrInput] = useState(""); // I store QR input.
  const [nfcInput, setNfcInput] = useState("NFC_001"); // I store NFC input.
  const [sessionName, setSessionName] = useState("Monday Training"); // I store the session name for attendance.
  const [cameraOn, setCameraOn] = useState(false); // I track camera state.
  const [editForm, setEditForm] = useState(null); // I store the player currently being edited.
  const [newPlayer, setNewPlayer] = useState({
    fullName: "",
    dateOfBirth: "",
    phoneNumber: "",
    parentName: "",
    parentPhone: "",
    emergencyContact: "",
    nfcId: "",
    balance: 0,
    dataConsent: false,
    nfcConsent: false,
    faceConsent: false,
  }); // I store admin form data.

  const videoRef = useRef(null); // I control the camera video box.

  const selectedPlayer = useMemo(
    () => players.find((player) => player._id === selectedPlayerId),
    [players, selectedPlayerId]
  ); // I find the selected player cleanly.

  const canUseStaff = user?.role === "staff" || user?.role === "admin"; // I check staff access.
  const canUseAdmin = user?.role === "admin"; // I check admin access.

  const stats = useMemo(() => {
    const checkedInToday = players.filter((player) => {
      const today = new Date().toDateString(); // I get today as a readable date.
      return player.attendanceHistory?.some((entry) => new Date(entry.checkInTime).toDateString() === today);
    }).length; // I count players checked in today from their history.

    return {
      totalPlayers: players.length,
      checkedInToday,
      atRisk: players.filter((player) => player.engagementStatus === "At Risk").length,
      consentBlocked: players.filter((player) => !player.nfcConsent || !player.faceConsent).length,
    }; // I build dashboard stats from player data.
  }, [players]);

  function getFreshToken() {
    return localStorage.getItem("smartKioskToken") || token; // I grab the newest token because saved storage can be more reliable.
  }

  function buildEditForm(player) {
    return {
      _id: player._id,
      fullName: player.fullName || "",
      dateOfBirth: player.dateOfBirth || "",
      phoneNumber: player.phoneNumber || "",
      parentName: player.parentName || "",
      parentPhone: player.parentPhone || "",
      emergencyContact: player.emergencyContact || "",
      nfcId: player.nfcId || "",
      balance: player.balance || 0,
      dataConsent: Boolean(player.dataConsent),
      nfcConsent: Boolean(player.nfcConsent),
      faceConsent: Boolean(player.faceConsent),
      safeguardingFlag: Boolean(player.safeguardingFlag),
      safeguardingNotes: player.safeguardingNotes || "",
    }; // I convert a player record into editable form data.
  }

  async function login(event) {
    event.preventDefault(); // I stop the page from refreshing.

    const response = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(loginForm),
    }); // I send login details to the backend.

    const data = await response.json(); // I read the backend response.

    if (!response.ok) {
      setMessage(data.message || "Login failed."); // I show why login failed.
      return; // I stop if login did not work.
    }

    localStorage.setItem("smartKioskToken", data.token); // I save the token.
    localStorage.setItem("smartKioskUser", JSON.stringify(data.user)); // I save the user.
    setToken(data.token); // I update token state.
    setUser(data.user); // I update user state.
    setMessage(`Logged in as ${data.user.name}.`); // I confirm login.
  }

  function logout() {
    localStorage.removeItem("smartKioskToken"); // I remove the saved token.
    localStorage.removeItem("smartKioskUser"); // I remove the saved user.
    setToken(""); // I clear token state.
    setUser(null); // I clear user state.
    setPlayers([]); // I hide player data.
    setAuditLogs([]); // I hide audit logs.
    setEditForm(null); // I close edit mode.
    setMode("kiosk"); // I return to public kiosk mode.
    setMessage("Dashboard locked."); // I confirm logout.
  }

  async function loadPlayers() {
    const freshToken = getFreshToken(); // I get the newest token.
    if (!freshToken) return; // I stop if nobody is logged in.

    const response = await fetch(`${API_URL}/players`, {
      headers: { Authorization: `Bearer ${freshToken}` },
    }); // I request protected player records.

    const data = await response.json(); // I read the response.

    if (Array.isArray(data)) {
      setPlayers(data); // I save players if the backend sent a list.
      if (data[0] && !selectedPlayerId) setSelectedPlayerId(data[0]._id); // I auto-select the first player.
    } else {
      setMessage(data.message || "Could not load players."); // I show backend issues.
    }
  }

  async function loadAuditLogs() {
    const freshToken = getFreshToken(); // I get the newest token.
    if (!freshToken || !canUseAdmin) return; // I only let admin load logs.

    const response = await fetch(`${API_URL}/players/audit/logs`, {
      headers: { Authorization: `Bearer ${freshToken}` },
    }); // I request audit logs.

    const data = await response.json(); // I read logs.

    if (Array.isArray(data)) {
      setAuditLogs(data); // I save logs.
    } else {
      setMessage(data.message || "Could not load audit logs."); // I show loading issues.
    }
  }

  async function refreshDashboard() {
    await loadPlayers(); // I reload player data.
    await loadAuditLogs(); // I reload audit logs if admin is logged in.
  }

  useEffect(() => {
    refreshDashboard(); // I load protected data after login.
  }, [token, user?.role]); // I run this when login changes.

  async function qrCheckIn(qrCodeId) {
    if (!qrCodeId) return setMessage("Enter or select a QR code first."); // I block empty QR.

    const response = await fetch(`${API_URL}/players/check-in/qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrCodeId }),
    }); // I send QR check-in.

    const data = await response.json(); // I read response.
    setMessage(response.ok ? `QR check-in successful: ${data.player?.fullName || "player confirmed"}.` : data.message || "QR failed."); // I show result.
    await refreshDashboard(); // I refresh dashboard.
  }

  async function nfcCheckIn(nfcId) {
    if (!nfcId) return setMessage("Enter or scan an NFC ID first."); // I block empty NFC.
    if (!sessionName) return setMessage("Enter a session name first."); // I block empty session.

    const response = await fetch(`${API_URL}/attendance/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nfcId, session: sessionName }),
    }); // I send the NFC scan to the stronger attendance route.

    const data = await response.json(); // I read the backend response.

    if (response.status === 409) {
      setMessage(data.message || "This player is already checked in for this session."); // I show duplicate scan clearly.
    } else if (response.ok) {
      setMessage(data.message || "NFC check-in successful."); // I show successful check-in.
    } else {
      setMessage(data.message || "NFC failed."); // I show normal errors.
    }

    await refreshDashboard(); // I refresh the dashboard after the scan.
  }

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true }); // I ask for camera permission.
      videoRef.current.srcObject = stream; // I show camera feed.
      setCameraOn(true); // I mark camera open.
      setMessage("Camera ready. Staff/admin must confirm identity."); // I guide user.
    } catch {
      setMessage("Camera could not open. Check browser permission."); // I show permission issue.
    }
  }

  function stopCamera() {
    const stream = videoRef.current?.srcObject; // I get active camera stream.
    stream?.getTracks().forEach((track) => track.stop()); // I stop camera tracks.
    if (videoRef.current) videoRef.current.srcObject = null; // I clear preview.
    setCameraOn(false); // I mark camera closed.
  }

  async function faceCheckIn() {
    if (!selectedPlayerId) return setMessage("Select a player before Face ID confirmation."); // I require confirmed player.

    const response = await fetch(`${API_URL}/players/check-in/face`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: selectedPlayerId }),
    }); // I send Face ID check-in.

    const data = await response.json(); // I read response.
    setMessage(response.ok ? `Face ID check-in successful: ${data.player?.fullName || "player confirmed"}.` : data.message || "Face failed."); // I show result.
    if (response.ok) stopCamera(); // I close camera after success.
    await refreshDashboard(); // I refresh dashboard.
  }

  async function createPlayer(event) {
    event.preventDefault(); // I stop refresh.
    const freshToken = getFreshToken(); // I get newest token.
    if (!freshToken) return setMessage("Admin login required."); // I block no token.

    const response = await fetch(`${API_URL}/players`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freshToken}`,
      },
      body: JSON.stringify({ ...newPlayer, balance: Number(newPlayer.balance) || 0 }),
    }); // I create player through protected route.

    const data = await response.json(); // I read response.

    if (response.ok) {
      setMessage(`Player created: ${data.fullName}.`); // I confirm creation.
      setQrInput(data.qrCodeId || ""); // I make QR testing easier.
      setNfcInput(data.nfcId || ""); // I make NFC testing easier.
      setNewPlayer({
        fullName: "",
        dateOfBirth: "",
        phoneNumber: "",
        parentName: "",
        parentPhone: "",
        emergencyContact: "",
        nfcId: "",
        balance: 0,
        dataConsent: false,
        nfcConsent: false,
        faceConsent: false,
      }); // I clear the form.
      await refreshDashboard(); // I refresh everything.
    } else {
      setMessage(data.message || "Could not create player."); // I show backend reason.
    }
  }

  async function updatePlayer(event) {
    event.preventDefault(); // I stop refresh.
    const freshToken = getFreshToken(); // I get newest token.
    if (!editForm?._id) return setMessage("Choose a player to edit first."); // I block empty edit.
    if (!freshToken) return setMessage("Admin login required."); // I block no token.

    const response = await fetch(`${API_URL}/players/${editForm._id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freshToken}`,
      },
      body: JSON.stringify({
        fullName: editForm.fullName,
        dateOfBirth: editForm.dateOfBirth,
        phoneNumber: editForm.phoneNumber,
        parentName: editForm.parentName,
        parentPhone: editForm.parentPhone,
        emergencyContact: editForm.emergencyContact,
        nfcId: editForm.nfcId,
        balance: Number(editForm.balance) || 0,
        dataConsent: editForm.dataConsent,
        nfcConsent: editForm.nfcConsent,
        faceConsent: editForm.faceConsent,
        safeguardingFlag: editForm.safeguardingFlag,
        safeguardingNotes: editForm.safeguardingNotes,
      }),
    }); // I send updated player details to the backend.

    const data = await response.json(); // I read response.

    if (response.ok) {
      setMessage(`Player updated: ${data.player?.fullName || editForm.fullName}.`); // I confirm update.
      setEditForm(null); // I close edit form.
      await refreshDashboard(); // I refresh records and logs.
    } else {
      setMessage(data.message || "Could not update player."); // I show error.
    }
  }

  async function deletePlayer(player) {
    const freshToken = getFreshToken(); // I get newest token.
    if (!freshToken) return setMessage("Admin login required."); // I block no token.

    const confirmed = window.confirm(`Delete ${player.fullName}? This removes the player profile.`); // I make deletion intentional.
    if (!confirmed) return; // I stop if admin cancels.

    const response = await fetch(`${API_URL}/players/${player._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${freshToken}` },
    }); // I send delete request.

    const data = await response.json(); // I read response.

    if (response.ok) {
      setMessage(`Deleted player: ${player.fullName}.`); // I confirm deletion.
      if (selectedPlayerId === player._id) setSelectedPlayerId(""); // I clear selected player if deleted.
      if (editForm?._id === player._id) setEditForm(null); // I close edit form if deleted.
      await refreshDashboard(); // I refresh records and logs.
    } else {
      setMessage(data.message || "Could not delete player."); // I show error.
    }
  }

  function chooseMode(nextMode) {
    if (nextMode === "staff" && !canUseStaff) return setMessage("Staff login required."); // I block staff mode.
    if (nextMode === "admin" && !canUseAdmin) return setMessage("Admin login required."); // I block admin mode.
    setMode(nextMode); // I switch mode.
  }

  return (
    <main className={`app theme-${theme}`}>
      <header className="top-bar">
        <div>
          <p className="mini-label">The best club technology</p>
          <h1>Smart Sports Kiosk</h1>
        </div>

        <nav className="mode-tabs" aria-label="Main system modes">
          <button className={mode === "kiosk" ? "tab active" : "tab"} onClick={() => chooseMode("kiosk")}>Kiosk</button>
          <button className={mode === "staff" ? "tab active" : "tab"} onClick={() => chooseMode("staff")}>Staff</button>
          <button className={mode === "admin" ? "tab active" : "tab"} onClick={() => chooseMode("admin")}>Admin</button>
          <select className="theme-select" value={theme} onChange={(event) => setTheme(event.target.value)} aria-label="Choose accessibility colour mode">
            <option value="standard">Standard</option>
            <option value="contrast">High contrast</option>
            <option value="lowlight">Low light</option>
          </select>
        </nav>
      </header>

      <section className="notice" role="status" aria-live="polite">
        <span>{message}</span>
        {user ? <button className="small-button" onClick={logout}>Lock dashboard</button> : <span className="login-status">Public kiosk mode</span>}
      </section>

      {!user && (
        <section className="login-strip">
          <form className="login-card" onSubmit={login}>
            <label>Email<input value={loginForm.email} onChange={(event) => setLoginForm({ ...loginForm, email: event.target.value })} /></label>
            <label>Password<input type="password" value={loginForm.password} onChange={(event) => setLoginForm({ ...loginForm, password: event.target.value })} /></label>
            <button type="submit">Login</button>
          </form>
        </section>
      )}

      {mode === "kiosk" && (
        <section className="screen-grid kiosk-grid">
          <div className="panel hero-checkin">
            <h2>Quick check-in</h2>
            <p className="section-note">Public kiosk actions stay simple. Private records stay protected.</p>

            <div className="session-box">
              <label>Session name
                <input value={sessionName} onChange={(event) => setSessionName(event.target.value)} placeholder="Example: Monday Training" />
              </label>
            </div>

            <div className="method-grid">
              <form className="method-card" onSubmit={(event) => { event.preventDefault(); qrCheckIn(qrInput); }}>
                <h3>QR</h3>
                <input value={qrInput} onChange={(event) => setQrInput(event.target.value)} placeholder="Scan or enter QR ID" />
                <button type="submit">Check in by QR</button>
              </form>

              <form className="method-card nfc-card" onSubmit={(event) => { event.preventDefault(); nfcCheckIn(nfcInput); }}>
                <h3>NFC</h3>
                <input value={nfcInput} onChange={(event) => setNfcInput(event.target.value)} placeholder="Tap or enter NFC ID" />
                <button type="submit">Scan NFC card</button>
                <button type="button" className="outline" onClick={() => nfcCheckIn(nfcInput)}>Test scan</button>
              </form>

              <div className="method-card face-card">
                <h3>Face ID</h3>
                <p>Camera-assisted confirmation with consent checks.</p>
                <button onClick={startCamera}>Open camera</button>
              </div>
            </div>
          </div>

          <div className="panel camera-panel">
            <h2>Assisted camera check</h2>
            <video ref={videoRef} autoPlay playsInline aria-label="Camera preview for assisted Face ID"></video>
            {canUseStaff && (
              <label>Select confirmed player
                <select value={selectedPlayerId} onChange={(event) => setSelectedPlayerId(event.target.value)}>
                  <option value="">Select player...</option>
                  {players.map((player) => <option key={player._id} value={player._id}>{player.fullName}</option>)}
                </select>
              </label>
            )}
            <div className="row-actions">
              {cameraOn && <button onClick={faceCheckIn}>Confirm Face ID check-in</button>}
              {cameraOn && <button className="outline" onClick={stopCamera}>Close camera</button>}
            </div>
          </div>
        </section>
      )}

      {mode === "staff" && (
        <section className="screen-grid staff-grid">
          <div className="stat-row">
            <div className="stat-card"><strong>{stats.totalPlayers}</strong><span>Total players</span></div>
            <div className="stat-card"><strong>{stats.checkedInToday}</strong><span>Checked in today</span></div>
            <div className="stat-card"><strong>{stats.atRisk}</strong><span>At risk</span></div>
            <div className="stat-card"><strong>{stats.consentBlocked}</strong><span>Consent restrictions</span></div>
          </div>

          <div className="panel">
            <h2>Session control</h2>
            <label>Select player
              <select value={selectedPlayerId} onChange={(event) => setSelectedPlayerId(event.target.value)}>
                <option value="">Select player...</option>
                {players.map((player) => <option key={player._id} value={player._id}>{player.fullName}</option>)}
              </select>
            </label>

            {selectedPlayer && (
              <div className="profile-card">
                <p><b>Name:</b> {selectedPlayer.fullName}</p>
                <p><b>DOB:</b> {selectedPlayer.dateOfBirth}</p>
                <p><b>Balance:</b> £{selectedPlayer.balance}</p>
                <p><b>Engagement:</b> {selectedPlayer.engagementStatus} ({selectedPlayer.engagementScore}/100)</p>
                <p><b>Consent:</b> NFC {selectedPlayer.nfcConsent ? "allowed" : "blocked"} · Face {selectedPlayer.faceConsent ? "allowed" : "blocked"}</p>
              </div>
            )}
          </div>

          <div className="panel">
            <h2>Smart alerts</h2>
            {selectedPlayer?.smartAlerts?.map((alert, index) => (
              <div className="alert-card" key={`${alert.message}-${index}`}>
                <b>{alert.level} · {alert.type}</b>
                <span>{alert.message}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {mode === "admin" && (
        <section className="screen-grid admin-grid">
          <form className="panel admin-form" onSubmit={createPlayer}>
            <h2>Create player profile</h2>
            <div className="form-grid">
              <label>Full name<input value={newPlayer.fullName} onChange={(event) => setNewPlayer({ ...newPlayer, fullName: event.target.value })} required /></label>
              <label>Date of birth<input type="date" value={newPlayer.dateOfBirth} onChange={(event) => setNewPlayer({ ...newPlayer, dateOfBirth: event.target.value })} required /></label>
              <label>Family phone<input value={newPlayer.phoneNumber} onChange={(event) => setNewPlayer({ ...newPlayer, phoneNumber: event.target.value })} /></label>
              <label>Parent name<input value={newPlayer.parentName} onChange={(event) => setNewPlayer({ ...newPlayer, parentName: event.target.value })} /></label>
              <label>Parent phone<input value={newPlayer.parentPhone} onChange={(event) => setNewPlayer({ ...newPlayer, parentPhone: event.target.value })} /></label>
              <label>Emergency contact<input value={newPlayer.emergencyContact} onChange={(event) => setNewPlayer({ ...newPlayer, emergencyContact: event.target.value })} /></label>
              <label>NFC ID<input value={newPlayer.nfcId} onChange={(event) => setNewPlayer({ ...newPlayer, nfcId: event.target.value })} placeholder="NFC_001" /></label>
              <label>Starting balance<input type="number" value={newPlayer.balance} onChange={(event) => setNewPlayer({ ...newPlayer, balance: event.target.value })} /></label>
            </div>

            <div className="consent-box">
              <label><input type="checkbox" checked={newPlayer.dataConsent} onChange={(event) => setNewPlayer({ ...newPlayer, dataConsent: event.target.checked })} /> Parent data consent recorded</label>
              <label><input type="checkbox" checked={newPlayer.nfcConsent} onChange={(event) => setNewPlayer({ ...newPlayer, nfcConsent: event.target.checked })} /> NFC consent recorded</label>
              <label><input type="checkbox" checked={newPlayer.faceConsent} onChange={(event) => setNewPlayer({ ...newPlayer, faceConsent: event.target.checked })} /> Face ID prototype consent recorded</label>
            </div>

            <button type="submit">Create player</button>
          </form>

          <div className="panel records-panel">
            <div className="panel-heading">
              <h2>Player records</h2>
              <button className="small-button" onClick={loadPlayers}>Refresh</button>
            </div>
            <div className="record-list">
              {players.map((player) => (
                <div className="record-card" key={player._id}>
                  <b>{player.fullName}</b>
                  <span>NFC: {player.nfcId || "not assigned"}</span>
                  <span>QR: {player.qrCodeId || "not generated"}</span>
                  <span>Consent: data {player.dataConsent ? "yes" : "no"} · NFC {player.nfcConsent ? "yes" : "no"} · face {player.faceConsent ? "yes" : "no"}</span>
                  <div className="row-actions">
                    <button type="button" onClick={() => setEditForm(buildEditForm(player))}>Edit</button>
                    <button type="button" className="danger" onClick={() => deletePlayer(player)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {editForm && (
            <form className="panel edit-panel" onSubmit={updatePlayer}>
              <div className="panel-heading">
                <h2>Edit player / parent</h2>
                <button type="button" className="small-button" onClick={() => setEditForm(null)}>Cancel</button>
              </div>

              <div className="form-grid">
                <label>Full name<input value={editForm.fullName} onChange={(event) => setEditForm({ ...editForm, fullName: event.target.value })} required /></label>
                <label>Date of birth<input type="date" value={editForm.dateOfBirth} onChange={(event) => setEditForm({ ...editForm, dateOfBirth: event.target.value })} required /></label>
                <label>Family phone<input value={editForm.phoneNumber} onChange={(event) => setEditForm({ ...editForm, phoneNumber: event.target.value })} /></label>
                <label>Parent name<input value={editForm.parentName} onChange={(event) => setEditForm({ ...editForm, parentName: event.target.value })} /></label>
                <label>Parent phone<input value={editForm.parentPhone} onChange={(event) => setEditForm({ ...editForm, parentPhone: event.target.value })} /></label>
                <label>Emergency contact<input value={editForm.emergencyContact} onChange={(event) => setEditForm({ ...editForm, emergencyContact: event.target.value })} /></label>
                <label>NFC ID<input value={editForm.nfcId} onChange={(event) => setEditForm({ ...editForm, nfcId: event.target.value })} /></label>
                <label>Balance<input type="number" value={editForm.balance} onChange={(event) => setEditForm({ ...editForm, balance: event.target.value })} /></label>
              </div>

              <div className="consent-box">
                <label><input type="checkbox" checked={editForm.dataConsent} onChange={(event) => setEditForm({ ...editForm, dataConsent: event.target.checked })} /> Data consent</label>
                <label><input type="checkbox" checked={editForm.nfcConsent} onChange={(event) => setEditForm({ ...editForm, nfcConsent: event.target.checked })} /> NFC consent</label>
                <label><input type="checkbox" checked={editForm.faceConsent} onChange={(event) => setEditForm({ ...editForm, faceConsent: event.target.checked })} /> Face ID consent</label>
                <label><input type="checkbox" checked={editForm.safeguardingFlag} onChange={(event) => setEditForm({ ...editForm, safeguardingFlag: event.target.checked })} /> Safeguarding flag</label>
              </div>

              <label>Safeguarding notes<textarea value={editForm.safeguardingNotes} onChange={(event) => setEditForm({ ...editForm, safeguardingNotes: event.target.value })} /></label>

              <button type="submit">Save changes</button>
            </form>
          )}

          <div className="panel audit-panel">
            <div className="panel-heading">
              <h2>Audit logs</h2>
              <button className="small-button" onClick={loadAuditLogs}>Refresh logs</button>
            </div>
            <div className="audit-list">
              {auditLogs.map((log) => (
                <div className={`audit-card ${log.outcome?.toLowerCase()}`} key={log._id}>
                  <b>{log.action}</b>
                  <span>{log.outcome} · {log.actorName} ({log.actorRole})</span>
                  <small>{log.message}</small>
                  <small>{new Date(log.createdAt).toLocaleString()}</small>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

export default App;