import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Video, Radio, Plus, MapPin, Wifi,
    Cpu, Eye, X, Bell, User as UserIcon, Play, Square,
    Activity, ShieldCheck, AlertCircle, RefreshCw
} from 'lucide-react';
import { SURVEILLANCE_ZONES, CCTV_CAMERAS as INITIAL_CAMERAS } from '../utils/cctvService';
import { getDeviceGPS } from '../utils/geoService';
import { gaitApi } from '../services/gaitApi';
import logo from '../assets/logo.png';
import Notifications from './Notifications';
import UserProfileModal from './UserProfileModal';
import { useAuth } from '../contexts/AuthContext';
import { useGait } from '../contexts/GaitContext';
import './CctvNetwork.css';
import './History.css';

const loadInitialCameras = () => {
    const storedCustom = localStorage.getItem('argus_custom_cctv_nodes');
    let parsedCustom = [];
    if (storedCustom) {
        try {
            parsedCustom = JSON.parse(storedCustom);
        } catch (err) {
            console.error(err);
        }
    }
    return [...INITIAL_CAMERAS, ...parsedCustom];
};

const CctvNetwork = ({ isAdmin = false }) => {
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const { events, cameras: activeGaitCameras, health, startCamera, stopCamera } = useGait();

    const [showNotifications, setShowNotifications] = useState(false);
    const [showProfile, setShowProfile] = useState(false);
    const [activeZoneId, setActiveZoneId] = useState(SURVEILLANCE_ZONES[0]?.id || 'Z01');
    const [allCameras, setAllCameras] = useState(loadInitialCameras);
    const [showAddModal, setShowAddModal] = useState(false);
    const [selectedCamStream, setSelectedCamStream] = useState(null);

    // Card-level worker pending state and errors
    const [pendingActionMap, setPendingActionMap] = useState({}); // { [camId]: 'STARTING' | 'STOPPING' }
    const [cardErrorMap, setCardErrorMap] = useState({}); // { [camId]: string }
    const [previewErrorMap, setPreviewErrorMap] = useState({}); // { [camId]: boolean }

    // Form state for deploying new camera node
    const [newCam, setNewCam] = useState({
        id: `CCTV-${Math.floor(100 + Math.random() * 900)}`,
        name: '',
        lat: '',
        lng: '',
        resolution: '4K IR PTZ Stream & AI Face Recognition',
        ip: '192.168.10.' + Math.floor(20 + Math.random() * 80)
    });
    const [isDetectingGPS, setIsDetectingGPS] = useState(false);

    const activeZone = SURVEILLANCE_ZONES.find(z => z.id === activeZoneId) || SURVEILLANCE_ZONES[0];
    const currentZoneCameras = allCameras.filter(c => c.zoneId === activeZoneId || (!c.zoneId && activeZoneId === 'Z01'));
    const isEngineOnline = health?.status === 'healthy';

    // Source of Truth: resolve active worker strictly from backend GET /api/v1/cameras
    const getActiveWorkerInfo = (camId) => {
        if (!Array.isArray(activeGaitCameras)) return null;
        return activeGaitCameras.find(c => c.camera_id === camId && c.status === 'ACTIVE') || null;
    };

    const getWorkerState = (camId) => {
        if (pendingActionMap[camId] === 'STARTING') return 'SEARCHING FOR CAMERA';
        if (pendingActionMap[camId] === 'STOPPING') return 'STOPPING';
        const activeWorker = getActiveWorkerInfo(camId);
        if (activeWorker && activeWorker.status === 'ACTIVE' && activeWorker.processed_frames > 0) {
            return 'AI WORKER ACTIVE';
        }
        if (activeWorker && activeWorker.status === 'ACTIVE') {
            return 'STARTING';
        }
        if (cardErrorMap[camId]) return 'WORKER ERROR';
        return 'CONFIGURED';
    };

    // Automatic Source Resolution Start Handler
    const handleStartWorker = async (cam) => {
        const camId = cam.id;
        setCardErrorMap(prev => ({ ...prev, [camId]: null }));
        setPreviewErrorMap(prev => ({ ...prev, [camId]: false }));
        setPendingActionMap(prev => ({ ...prev, [camId]: 'STARTING' }));

        try {
            await startCamera(
                camId,
                'auto',
                `${activeZone.name} — ${cam.name}`,
                activeZone.id
            );
        } catch (err) {
            console.error(`[CctvNetwork] Start worker error for ${camId}:`, err);
            setCardErrorMap(prev => ({
                ...prev,
                [camId]: err.message || 'No free connected or registered camera source is available.'
            }));
        } finally {
            setPendingActionMap(prev => ({ ...prev, [camId]: null }));
        }
    };

    // Stop Worker Handler
    const handleStopWorker = async (camId) => {
        setCardErrorMap(prev => ({ ...prev, [camId]: null }));
        setPreviewErrorMap(prev => ({ ...prev, [camId]: false }));
        setPendingActionMap(prev => ({ ...prev, [camId]: 'STOPPING' }));

        try {
            await stopCamera(camId);
        } catch (err) {
            console.error(`[CctvNetwork] Stop worker error for ${camId}:`, err);
            setCardErrorMap(prev => ({
                ...prev,
                [camId]: err.message || 'Failed to stop worker.'
            }));
        } finally {
            setPendingActionMap(prev => ({ ...prev, [camId]: null }));
        }
    };

    const handleAutoDetectGPS = async () => {
        setIsDetectingGPS(true);
        try {
            const pos = await getDeviceGPS();
            setNewCam(prev => ({
                ...prev,
                lat: pos.lat.toFixed(6),
                lng: pos.lng.toFixed(6)
            }));
        } catch (err) {
            alert("Could not retrieve GPS coordinates: " + err.message);
        } finally {
            setIsDetectingGPS(false);
        }
    };

    const handleAddCameraSubmit = (e) => {
        e.preventDefault();
        const cameraToAdd = {
            id: newCam.id,
            zoneId: activeZoneId,
            name: newCam.name,
            lat: parseFloat(newCam.lat),
            lng: parseFloat(newCam.lng),
            status: 'ONLINE',
            resolution: newCam.resolution,
            ip: newCam.ip,
            isCustom: true
        };

        const updated = [...allCameras, cameraToAdd];
        setAllCameras(updated);

        const stored = localStorage.getItem('argus_custom_cctv_nodes');
        let parsed = [];
        if (stored) {
            try { parsed = JSON.parse(stored); } catch (err) { console.error(err); }
        }
        parsed.push(cameraToAdd);
        localStorage.setItem('argus_custom_cctv_nodes', JSON.stringify(parsed));

        setShowAddModal(false);
        setNewCam({
            id: `CCTV-${Math.floor(100 + Math.random() * 900)}`,
            name: '',
            lat: '',
            lng: '',
            resolution: '4K IR PTZ Stream & AI Face Recognition',
            ip: '192.168.10.' + Math.floor(20 + Math.random() * 80)
        });
    };

    const streamEvents = events.filter(e => selectedCamStream && e.camera_id === selectedCamStream.id);
    // Active Workers Count strictly from backend GET /api/v1/cameras with status ACTIVE
    const activeZoneWorkersCount = Array.isArray(activeGaitCameras)
        ? activeGaitCameras.filter(c => c.status === 'ACTIVE' && currentZoneCameras.some(zc => zc.id === c.camera_id)).length
        : 0;

    return (
        <div className="cctv-page-container">
            {/* Standard Global Command Header */}
            <header className="command-header">
                <div className="header-brand-group">
                    <button className="icon-btn back-btn" onClick={() => navigate(isAdmin ? '/admin/dashboard' : '/dashboard')} title="Return to Dashboard">
                        <ArrowLeft size={20} />
                    </button>
                    <img src={logo} alt="ARGUS Logo" className="header-logo" />
                    <div className="brand-titles">
                        <span className="system-code">ARGUS-V0.1 // SURVEILLANCE GRID</span>
                        <h1 className="header-title">CCTV SENTINEL NETWORK & ZONES</h1>
                    </div>
                </div>

                <div className="header-controls-group">
                    <div className="notification-wrapper">
                        <button className="icon-btn notification-btn" onClick={() => setShowNotifications(!showNotifications)}>
                            <Bell size={18} />
                        </button>
                        {showNotifications && <Notifications onClose={() => setShowNotifications(false)} />}
                    </div>

                    <div className="user-profile-widget" onClick={() => setShowProfile(true)}>
                        <div className="avatar-circle">
                            <UserIcon size={16} />
                        </div>
                        <div className="user-text-info">
                            <span className="user-name">{currentUser?.displayName || currentUser?.email || 'Operator'}</span>
                            <span className="user-role">{isAdmin ? 'ADMINISTRATOR' : 'INVESTIGATOR'}</span>
                        </div>
                    </div>
                </div>
            </header>

            {showProfile && (
                <UserProfileModal
                    user={currentUser}
                    role={isAdmin ? 'admin' : 'investigator'}
                    onClose={() => setShowProfile(false)}
                    onLogout={() => navigate('/')}
                />
            )}

            <main className="cctv-workspace">
                {/* PRESERVED: Left Zone / Sidebar Navigation */}
                <aside className="cctv-sidebar-zones">
                    <div className="zones-sidebar-header">
                        <h3>SURVEILLANCE SECTORS</h3>
                        <span>{SURVEILLANCE_ZONES.length} Active Zones</span>
                    </div>

                    <div className="zones-list-group">
                        {SURVEILLANCE_ZONES.map((zone) => {
                            const zoneCams = allCameras.filter(c => c.zoneId === zone.id || (!c.zoneId && zone.id === 'Z01'));
                            const onlineCount = zoneCams.filter(c => c.status === 'ONLINE').length;
                            const isActive = activeZoneId === zone.id;

                            return (
                                <div
                                    key={zone.id}
                                    className={`zone-item-card ${isActive ? 'active' : ''}`}
                                    onClick={() => setActiveZoneId(zone.id)}
                                >
                                    <div className="zone-card-top">
                                        <span className="zone-id-badge">{zone.id}</span>
                                        <span className="zone-status-pill">
                                            <Wifi size={12} /> {onlineCount}/{zoneCams.length} Online
                                        </span>
                                    </div>
                                    <h4 className="zone-name-title">{zone.name}</h4>
                                    <p className="zone-desc-text">{zone.description}</p>
                                </div>
                            );
                        })}
                    </div>
                </aside>

                {/* CCTV Tactical Page Content & 3-Column Node Grid */}
                <section className="cctv-main-content">
                    {/* Header Banner with Status Pills */}
                    <div className="cctv-zone-header-banner">
                        <div className="banner-left-info">
                            <h2 className="banner-main-title">CCTV Zones & Camera Workers</h2>
                            <p className="banner-subtitle">
                                Real-time OpenCV camera capture, USB webcams, RTSP/HTTP streams & gait recognition
                            </p>

                            <div className="banner-status-pills-row">
                                <span className={`status-pill ${isEngineOnline ? 'online' : 'offline'}`}>
                                    <span className={`status-pill-dot ${isEngineOnline ? 'online' : 'offline'}`} />
                                    AI Recognition Engine: {isEngineOnline ? 'ONLINE' : 'OFFLINE'}
                                </span>
                                <span className="status-pill info">
                                    Total Sentinel Nodes: <strong>{currentZoneCameras.length}</strong>
                                </span>
                                <span className="status-pill active-workers">
                                    <Activity size={13} /> Active Workers: <strong>{activeZoneWorkersCount}</strong>
                                </span>
                            </div>
                        </div>

                        {isAdmin && (
                            <button className="btn-add-cctv-node" onClick={() => setShowAddModal(true)}>
                                <Plus size={16} /> Deploy New CCTV Node
                            </button>
                        )}
                    </div>

                    {/* Section Subheader */}
                    <div className="cctv-section-subheader">
                        <h3>DEPLOYED SENTINEL CAMERA NODES — {activeZone.name.toUpperCase()} ({activeZone.id})</h3>
                        <span>Auto-Source Binding Enabled (USB / RTSP / HTTP)</span>
                    </div>

                    {/* Responsive 3-Column Node Cards Grid */}
                    <div className="cctv-grid-nodes">
                        {currentZoneCameras.map((cam) => {
                            const workerState = getWorkerState(cam.id);
                            const activeWorker = getActiveWorkerInfo(cam.id);
                            const isWorkerActive = workerState === 'AI WORKER ACTIVE' && !!activeWorker && activeWorker.processed_frames > 0;
                            const isSearching = workerState === 'SEARCHING FOR CAMERA';
                            const isStarting = workerState === 'STARTING';
                            const isStopping = workerState === 'STOPPING';
                            const cardError = cardErrorMap[cam.id];
                            const previewError = previewErrorMap[cam.id];

                            return (
                                <div key={cam.id} className={`cctv-node-card ${isWorkerActive ? 'worker-active-glow' : ''}`}>
                                    {/* Card Header */}
                                    <div className="node-card-header">
                                        <div className="node-header-left">
                                            <Video size={16} color={cam.status === 'ONLINE' ? '#00E5FF' : '#FF5252'} />
                                            <span className="node-id-tag">{cam.id}</span>
                                            {cam.isCustom && <span className="custom-badge-cctv">CUSTOM</span>}
                                        </div>

                                        <div className="node-header-badges">
                                            <span className={`worker-lifecycle-badge ${workerState.toLowerCase().replace(/\s+/g, '-')}`}>
                                                {workerState}
                                            </span>
                                            <span className={`node-status-badge ${cam.status.toLowerCase()}`}>
                                                {cam.status}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Cybernetic Scan Viewport with Live Feed */}
                                    <div className={`cybernetic-scan-viewport ${isWorkerActive && !previewError ? 'has-live-stream' : ''}`}>
                                        {isWorkerActive && !previewError ? (
                                            <div className="live-stream-feed-wrapper">
                                                <img
                                                    src={gaitApi.getCameraStreamUrl(cam.id)}
                                                    alt={`Live stream from ${cam.name}`}
                                                    className="live-video-stream-img"
                                                    onError={() => setPreviewErrorMap(prev => ({ ...prev, [cam.id]: true }))}
                                                />
                                                <div className="stream-hud-overlay">
                                                    <div className="stream-hud-top">
                                                        <span className="stream-live-tag">
                                                            <span className="red-live-dot" /> LIVE
                                                        </span>
                                                        <span className="stream-fps-tag">
                                                            FPS: {activeWorker?.fps || 0}
                                                        </span>
                                                    </div>
                                                    <div className="stream-hud-bottom">
                                                        <span>Resolved: <strong>{activeWorker?.resolved_source_label || activeWorker?.source || 'Host Camera'}</strong></span>
                                                        <span className="hud-time">{new Date().toLocaleTimeString()}</span>
                                                    </div>
                                                </div>
                                                <div className="scan-laser-line" />
                                            </div>
                                        ) : isWorkerActive && previewError ? (
                                            <div className="stream-fallback-error">
                                                <AlertCircle size={26} color="#FF5252" />
                                                <span>LIVE PREVIEW UNAVAILABLE</span>
                                                <span style={{ fontSize: '0.7rem', color: '#90A4AE' }}>Resolved: {activeWorker?.resolved_source_label || 'Host Camera'}</span>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="scan-watermark">
                                                    <span>LIVE 2D GEI SCANNER</span>
                                                    <span>ARGUS CV ENGINE</span>
                                                </div>

                                                <div className="scan-center-display">
                                                    {isSearching ? (
                                                        <div className="scan-standby-indicator">
                                                            <RefreshCw size={28} className="spin-icon" color="#00E5FF" />
                                                            <span className="scan-status-text searching">SEARCHING AVAILABLE SOURCES...</span>
                                                        </div>
                                                    ) : isStarting ? (
                                                        <div className="scan-standby-indicator">
                                                            <RefreshCw size={28} className="spin-icon" color="#00E5FF" />
                                                            <span className="scan-status-text searching">INITIALIZING LIVE PREVIEW...</span>
                                                        </div>
                                                    ) : (
                                                        <div className="scan-standby-indicator">
                                                            <ShieldCheck size={28} color="#90A4AE" />
                                                            <span className="scan-status-text standby">STANDBY — CLICK START WORKER</span>
                                                            <span className="scan-source-tag">Static IP: {cam.ip}</span>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="scan-footer-meta">
                                                    <span>MODE: 2D_GEI_BIOMETRIC</span>
                                                    <span>{new Date().toLocaleTimeString()}</span>
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    {/* Node Meta Details */}
                                    <div className="node-card-body">
                                        <h4 className="node-title">{cam.name}</h4>
                                        <div className="node-meta-row">
                                            <span><MapPin size={12} /> {cam.lat.toFixed(4)}, {cam.lng.toFixed(4)}</span>
                                            <span><Wifi size={12} /> {cam.ip}</span>
                                        </div>
                                        <div className="node-capability-tag">{cam.resolution}</div>
                                    </div>

                                    {/* Telemetry Metrics Row */}
                                    <div className="node-telemetry-metrics">
                                        <div className="metric-pill">
                                            <span className="metric-k">SOURCE</span>
                                            <span className="metric-v">
                                                {isWorkerActive ? (activeWorker?.resolved_source_label || activeWorker?.resolved_source_type?.toUpperCase() || 'ASSIGNED') : 'Not assigned'}
                                            </span>
                                        </div>
                                        <div className="metric-pill">
                                            <span className="metric-k">FRAMES</span>
                                            <span className="metric-v">{isWorkerActive ? (activeWorker?.processed_frames || 0) : 0}</span>
                                        </div>
                                        <div className="metric-pill">
                                            <span className="metric-k">FPS</span>
                                            <span className="metric-v">{isWorkerActive ? (activeWorker?.fps || 0) : 0}</span>
                                        </div>
                                    </div>

                                    {/* Card Error Alert Banner */}
                                    {cardError && (
                                        <div className="card-error-alert">
                                            <AlertCircle size={14} />
                                            <span>{cardError}</span>
                                        </div>
                                    )}

                                    {/* Card Action Buttons */}
                                    <div className="node-card-actions">
                                        <button className="btn-view-stream flex-1" onClick={() => setSelectedCamStream(cam)}>
                                            <Eye size={14} /> Stream
                                        </button>

                                        {isWorkerActive ? (
                                            <button
                                                className="btn-worker-stop flex-1"
                                                onClick={() => handleStopWorker(cam.id)}
                                                disabled={isStopping}
                                            >
                                                <Square size={13} /> {isStopping ? 'Stopping...' : 'Stop Worker'}
                                            </button>
                                        ) : (
                                            <button
                                                className="btn-worker-start flex-1"
                                                onClick={() => handleStartWorker(cam)}
                                                disabled={isSearching || isStarting}
                                            >
                                                <Play size={13} /> {isSearching ? 'Searching...' : isStarting ? 'Starting...' : 'Start Worker'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            </main>

            {/* Modal: Live Camera Stream View */}
            {selectedCamStream && (
                <div className="cctv-modal-overlay">
                    <div className="cctv-modal-card" style={{ maxWidth: '680px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
                            <h3 style={{ margin: 0, border: 'none', padding: 0 }}>
                                Live Feed Monitor: {selectedCamStream.id} — {selectedCamStream.name}
                            </h3>
                            <button onClick={() => setSelectedCamStream(null)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                                <X size={22} />
                            </button>
                        </div>

                        <div style={{ padding: '1rem 0' }}>
                            <div className="simulated-feed-box" style={{ height: '280px', marginBottom: '1rem', border: '2px solid #00E5FF', position: 'relative', overflow: 'hidden' }}>
                                {getActiveWorkerInfo(selectedCamStream.id) ? (
                                    <div className="live-stream-feed-wrapper" style={{ width: '100%', height: '100%' }}>
                                        <img
                                            src={gaitApi.getCameraStreamUrl(selectedCamStream.id)}
                                            alt={selectedCamStream.name}
                                            className="live-video-stream-img"
                                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                        />
                                        <div className="stream-hud-overlay">
                                            <div className="stream-hud-top">
                                                <span className="stream-live-tag"><span className="red-live-dot" /> LIVE ENCRYPTED STREAM</span>
                                                <span className="stream-fps-tag">FPS: {getActiveWorkerInfo(selectedCamStream.id)?.fps || 0}</span>
                                            </div>
                                            <div className="stream-hud-bottom">
                                                <span>Resolved: <strong>{getActiveWorkerInfo(selectedCamStream.id)?.resolved_source_label || selectedCamStream.ip}</strong></span>
                                                <span className="hud-time">{new Date().toLocaleTimeString()}</span>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="feed-watermark">
                                            <span style={{ color: '#FF5252' }}>🔴 LIVE ENCRYPTED PROTOCOL STREAM</span>
                                            <span>ARGUS 2D GEI BIOMETRIC RECON</span>
                                        </div>
                                        <div style={{ alignSelf: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                                            <Cpu size={36} color="#00E5FF" />
                                            <span style={{ color: '#00E5FF', fontWeight: '800', fontSize: '0.9rem' }}>
                                                ARGUS GAIT RECOGNITION WORKER STANDBY (START WORKER TO VIEW LIVE FEED)
                                            </span>
                                        </div>
                                    </>
                                )}
                            </div>

                            {streamEvents.length > 0 && (
                                <div className="rec-events-mini-list">
                                    <div className="text-xs font-bold text-gray-400 mb-2 uppercase">Live Detection Stream</div>
                                    {streamEvents.map(evt => (
                                        <div key={evt.event_id} className="rec-event-mini-row">
                                            <span className="font-semibold text-green-400">{evt.identity} ({evt.decision})</span>
                                            <span className="font-mono text-cyan-400">{(evt.confidence * 100).toFixed(1)}% Match</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div style={{ fontSize: '0.85rem', lineHeight: '1.6', color: '#90A4AE' }}>
                                <div><strong>Landmark Installation:</strong> {selectedCamStream.name}</div>
                                <div><strong>Assigned Sector:</strong> {activeZone.name}</div>
                                <div><strong>Hardware Endpoint:</strong> <code>{selectedCamStream.ip}</code></div>
                            </div>
                        </div>

                        <div className="modal-actions-cctv">
                            <button className="btn-submit-cctv" onClick={() => setSelectedCamStream(null)}>
                                Close Stream Window
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal: Deploy New Custom CCTV Node */}
            {showAddModal && (
                <div className="cctv-modal-overlay">
                    <form className="cctv-modal-card" onSubmit={handleAddCameraSubmit}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.75rem' }}>
                            <h3 style={{ margin: 0, border: 'none', padding: 0 }}>Deploy Custom CCTV Node ({activeZone.id})</h3>
                            <button type="button" onClick={() => setShowAddModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                                <X size={22} />
                            </button>
                        </div>

                        <div className="form-group-cctv">
                            <label>Node Reference Identifier</label>
                            <input type="text" value={newCam.id} disabled style={{ opacity: 0.7 }} />
                        </div>

                        <div className="form-group-cctv">
                            <label>Camera Landmark / Location Name</label>
                            <input
                                type="text"
                                placeholder="e.g. Town Hall Intersection Gate 4"
                                value={newCam.name}
                                onChange={(e) => setNewCam({...newCam, name: e.target.value})}
                                required
                            />
                        </div>

                        <div className="form-group-cctv">
                            <div className="gps-detect-row">
                                <label>GPS Installation Coordinates</label>
                                <button type="button" className="btn-auto-gps" onClick={handleAutoDetectGPS} disabled={isDetectingGPS}>
                                    <MapPin size={14} />
                                    <span>{isDetectingGPS ? 'Detecting GPS...' : 'Auto-Detect Current GPS'}</span>
                                </button>
                            </div>
                            <div className="coords-row-cctv">
                                <input
                                    type="number"
                                    step="0.000001"
                                    placeholder="Latitude (e.g. 6.9271)"
                                    value={newCam.lat}
                                    onChange={(e) => setNewCam({...newCam, lat: e.target.value})}
                                    required
                                />
                                <input
                                    type="number"
                                    step="0.000001"
                                    placeholder="Longitude (e.g. 79.8612)"
                                    value={newCam.lng}
                                    onChange={(e) => setNewCam({...newCam, lng: e.target.value})}
                                    required
                                />
                            </div>
                        </div>

                        <div className="form-group-cctv">
                            <label>Stream & Recognition Capabilities</label>
                            <select
                                value={newCam.resolution}
                                onChange={(e) => setNewCam({...newCam, resolution: e.target.value})}
                            >
                                <option value="4K IR PTZ Stream & AI Face Recognition">4K IR PTZ Stream & AI Face Recognition</option>
                                <option value="1080p LPR (License Plate) & Facial Analytics">1080p LPR (License Plate) & Facial Analytics</option>
                                <option value="Thermal Infrared & Biometric Motion Tracking">Thermal Infrared & Biometric Motion Tracking</option>
                            </select>
                        </div>

                        <div className="form-group-cctv">
                            <label>Assigned IP Endpoint</label>
                            <input
                                type="text"
                                value={newCam.ip}
                                onChange={(e) => setNewCam({...newCam, ip: e.target.value})}
                            />
                        </div>

                        <div className="modal-actions-cctv">
                            <button type="button" className="btn-cancel-cctv" onClick={() => setShowAddModal(false)}>
                                Cancel
                            </button>
                            <button type="submit" className="btn-submit-cctv">
                                Confirm Node Deployment
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default CctvNetwork;
