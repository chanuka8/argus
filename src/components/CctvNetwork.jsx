import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Video, Radio, Plus, MapPin, Wifi,
    Cpu, Eye, X, AlertTriangle, CheckCircle, Bell, User as UserIcon, Play, Square, Loader, RefreshCw, Search
} from 'lucide-react';
import { SURVEILLANCE_ZONES, CCTV_CAMERAS as INITIAL_CAMERAS, triggerSimulatedDetection } from '../utils/cctvService';
import { getDeviceGPS } from '../utils/geoService';
import { db } from '../firebaseConfig';
import { collection, getDocs } from 'firebase/firestore';
import logo from '../assets/logo.png';
import Notifications from './Notifications';
import UserProfileModal from './UserProfileModal';
import { useAuth } from '../contexts/AuthContext';
import { useGait } from '../contexts/GaitContext';
import './CctvNetwork.css';
import './History.css';

const CctvNetwork = ({ isAdmin = false }) => {
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const {
        events,
        cameras: activeGaitCameras,
        cameraSources,
        discoverSources,
        probeCamera,
        startCamera,
        stopCamera,
        getStreamUrl
    } = useGait();

    const [showNotifications, setShowNotifications] = useState(false);
    const [showProfile, setShowProfile] = useState(false);
    const [activeZoneId, setActiveZoneId] = useState(SURVEILLANCE_ZONES[0]?.id || 'Z01');
    const [allCameras, setAllCameras] = useState([]);
    const [casesList, setCasesList] = useState([]);
    const [showAddModal, setShowAddModal] = useState(false);
    const [selectedCamStream, setSelectedCamStream] = useState(null);
    const [isDetectingGPS, setIsDetectingGPS] = useState(false);
    const [actionLoading, setActionLoading] = useState({});
    const [actionFeedback, setActionFeedback] = useState(null);

    // Source & Worker Binding Controls
    const [selectedSourceType, setSelectedSourceType] = useState('usb');
    const [usbDeviceIndex, setUsbDeviceIndex] = useState(0);
    const [networkUrl, setNetworkUrl] = useState('rtsp://admin:pass@192.168.1.100:554/live');
    const [captureBackend, setCaptureBackend] = useState('dshow');
    const [targetWidth, setTargetWidth] = useState(640);
    const [targetHeight, setTargetHeight] = useState(480);
    const [targetFps, setTargetFps] = useState(30);

    const [probing, setProbing] = useState(false);
    const [probeResult, setProbeResult] = useState(null);
    const [discovering, setDiscovering] = useState(false);

    const [newCam, setNewCam] = useState({
        id: `CCTV-${Math.floor(100 + Math.random() * 900)}`,
        name: '',
        lat: '',
        lng: '',
        resolution: '4K IR PTZ Stream & AI Face Recognition',
        ip: `192.168.${Math.floor(10 + Math.random() * 80)}.${Math.floor(10 + Math.random() * 240)}`,
        status: 'ONLINE'
    });

    useEffect(() => {
        const storedCustom = localStorage.getItem('argus_custom_cctv_nodes');
        let parsedCustom = [];
        if (storedCustom) {
            try {
                parsedCustom = JSON.parse(storedCustom);
            } catch (e) {
                console.error("Error parsing custom CCTV nodes:", e);
            }
        }
        setAllCameras([...INITIAL_CAMERAS, ...parsedCustom]);
    }, []);

    useEffect(() => {
        const fetchCases = async () => {
            try {
                const snapshot = await getDocs(collection(db, 'victims'));
                const list = [];
                snapshot.forEach(doc => {
                    list.push({ id: doc.id, ...doc.data() });
                });
                setCasesList(list);
            } catch (error) {
                console.error("Error loading target cases:", error);
            }
        };
        fetchCases();
    }, []);

    const activeZone = SURVEILLANCE_ZONES.find(z => z.id === activeZoneId) || SURVEILLANCE_ZONES[0];
    const activeZoneCameras = allCameras.filter(cam => cam.zoneId === activeZoneId || (!cam.zoneId && activeZoneId === 'Z01'));

    // Check if worker is active for zone
    const activeZoneWorker = activeGaitCameras.find(c => c.zone_id === activeZoneId);

    const handleDiscoverSources = async () => {
        setDiscovering(true);
        setActionFeedback(null);
        try {
            const sources = await discoverSources();
            setActionFeedback({
                type: 'success',
                message: `✅ Discovered ${sources.length} available camera source(s).`
            });
        } catch (err) {
            setActionFeedback({ type: 'error', message: `Discovery failed: ${err.message}` });
        } finally {
            setDiscovering(false);
        }
    };

    const handleProbeCamera = async () => {
        setProbing(true);
        setProbeResult(null);
        setActionFeedback(null);
        try {
            const sourceVal = selectedSourceType === 'usb' ? parseInt(usbDeviceIndex, 10) : networkUrl;
            const res = await probeCamera(sourceVal, selectedSourceType, captureBackend);
            setProbeResult(res);
            if (res.available) {
                setActionFeedback({
                    type: 'success',
                    message: `✅ Source probed successfully: ${res.display_name} (${res.actual_width}x${res.actual_height} @ ${res.actual_fps}fps)`
                });
            } else {
                setActionFeedback({ type: 'error', message: `Probe Warning: ${res.error || 'Source unavailable'}` });
            }
        } catch (err) {
            setActionFeedback({ type: 'error', message: `Probe Failed: ${err.message}` });
        } finally {
            setProbing(false);
        }
    };

    const handleStartZoneWorker = async () => {
        const camId = `cam_${activeZoneId.toLowerCase()}`;
        const sourceVal = selectedSourceType === 'usb' ? parseInt(usbDeviceIndex, 10) : networkUrl;

        setActionLoading(prev => ({ ...prev, [activeZoneId]: true }));
        setActionFeedback(null);

        try {
            const res = await startCamera(
                camId,
                activeZoneId,
                sourceVal,
                selectedSourceType,
                captureBackend,
                activeZone.name,
                targetWidth,
                targetHeight,
                targetFps
            );
            setActionFeedback({
                type: 'success',
                message: `🚀 Real Camera Worker ACTIVE in Zone [${activeZoneId}] (${res.source_type.toUpperCase()} Source)`
            });
        } catch (err) {
            setActionFeedback({ type: 'error', message: `Worker Launch Failed: ${err.message}` });
        } finally {
            setActionLoading(prev => ({ ...prev, [activeZoneId]: false }));
        }
    };

    const handleStopZoneWorker = async (camId) => {
        setActionLoading(prev => ({ ...prev, [activeZoneId]: true }));
        setActionFeedback(null);
        try {
            await stopCamera(camId);
            setActionFeedback({ type: 'success', message: `Camera Worker [${camId}] stopped and zone released.` });
        } catch (err) {
            setActionFeedback({ type: 'error', message: `Stop Worker Failed: ${err.message}` });
        } finally {
            setActionLoading(prev => ({ ...prev, [activeZoneId]: false }));
        }
    };

    const handleSimulateAlert = async (cam) => {
        try {
            const targetSubject = casesList.length > 0
                ? casesList[Math.floor(Math.random() * casesList.length)]
                : { id: 'DEMO-TARGET', name: 'Simulated Target Subject (Demo)' };

            await triggerSimulatedDetection(cam, targetSubject);
            setActionFeedback({
                type: 'success',
                message: `🚨 AI SURVEILLANCE ALARM TRIGGERED!\nNode [${cam.id}] ${cam.name} matched target ${targetSubject.name || 'Subject'}`
            });
        } catch (err) {
            setActionFeedback({ type: 'error', message: "Simulation Failed: " + err.message });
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
            alert("Unable to acquire GPS coordinates: " + err.message);
        } finally {
            setIsDetectingGPS(false);
        }
    };

    const handleAddCameraSubmit = (e) => {
        e.preventDefault();
        if (!newCam.name || !newCam.lat || !newCam.lng) {
            alert("Please fill in camera landmark name and GPS coordinates.");
            return;
        }

        const newCamObj = {
            ...newCam,
            lat: parseFloat(newCam.lat),
            lng: parseFloat(newCam.lng),
            zoneId: activeZoneId,
            isCustom: true
        };

        const updatedAll = [...allCameras, newCamObj];
        setAllCameras(updatedAll);

        const customOnly = updatedAll.filter(c => !INITIAL_CAMERAS.some(ic => ic.id === c.id));
        localStorage.setItem('argus_custom_cctv_nodes', JSON.stringify(customOnly));

        setShowAddModal(false);
        setNewCam({
            id: `CCTV-${Math.floor(100 + Math.random() * 900)}`,
            name: '',
            lat: '',
            lng: '',
            resolution: '4K IR PTZ Stream & AI Face Recognition',
            ip: `192.168.${Math.floor(10 + Math.random() * 80)}.${Math.floor(10 + Math.random() * 240)}`,
            status: 'ONLINE'
        });
        setActionFeedback({ type: 'success', message: `Node ${newCamObj.id} deployed to ${activeZone.name}` });
    };

    const streamEvents = selectedCamStream
        ? events.filter(e => e.camera_id === selectedCamStream.id || e.camera_id === 'upload-image')
        : [];

    return (
        <div className="cctv-network-container">
            <Notifications isOpen={showNotifications} onClose={() => setShowNotifications(false)} />
            <UserProfileModal isOpen={showProfile} onClose={() => setShowProfile(false)} />

            <header className="history-header">
                <div className="history-header-left">
                    <button className="history-back-btn" onClick={() => navigate(isAdmin ? '/admin/dashboard' : '/dashboard')}>
                        <ArrowLeft size={24} />
                    </button>
                    <img src={logo} alt="Argus Logo" className="history-logo" />
                    <span className="history-title-text">ARGUS</span>
                </div>
                <div className="history-header-right">
                    <div className="user-profile" onClick={() => setShowProfile(true)} style={{ cursor: 'pointer' }}>
                        <UserIcon size={22} fill="#d6e4ea" color="#d6e4ea" />
                        <span>{currentUser?.displayName || currentUser?.email || 'Operator'}</span>
                    </div>
                    <Bell
                        size={22}
                        className="notification-bell"
                        fill="#5ce1e6"
                        color="#5ce1e6"
                        onClick={() => setShowNotifications(true)}
                        style={{ cursor: 'pointer' }}
                    />
                </div>
            </header>

            <main className="cctv-body">
                {/* Navigation Header */}
                <div className="cctv-nav-header">
                    <div>
                        <h1 style={{ margin: 0, fontSize: '1.8rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <Video size={28} color="#00E5FF" />
                            <span>CCTV Zones & Auto-Source Binding</span>
                        </h1>
                        <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', color: 'rgba(255,255,255,0.6)' }}>
                            Automatic USB, RTSP, and HTTP camera source discovery and zone-worker orchestration
                        </p>
                    </div>
                    <div className="nav-stats-pills" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                        <div className="status-pill active">
                            <span className="status-dot"></span>
                            <span>AI Recognition Engine: ONLINE</span>
                        </div>
                        <div className="status-pill">
                            <Wifi size={14} color="#00E5FF" />
                            <span>Discovered Sources: {cameraSources.length}</span>
                        </div>
                        <div className="status-pill">
                            <Radio size={14} color="#5CE1E6" />
                            <span>Active Workers: {activeGaitCameras.length}</span>
                        </div>
                    </div>
                </div>

                {actionFeedback && (
                    <div
                        style={{
                            margin: '0 0 1rem 0',
                            padding: '0.85rem 1.25rem',
                            borderRadius: '8px',
                            fontSize: '0.9rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: actionFeedback.type === 'success' ? 'rgba(6, 214, 160, 0.15)' : 'rgba(255, 107, 107, 0.15)',
                            border: actionFeedback.type === 'success' ? '1px solid #06D6A0' : '1px solid #FF6B6B',
                            color: actionFeedback.type === 'success' ? '#06D6A0' : '#FF6B6B',
                        }}
                    >
                        <span>{actionFeedback.message}</span>
                        <button onClick={() => setActionFeedback(null)} style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer' }}>
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* Camera Source Discovery Bar */}
                <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(0, 229, 255, 0.3)', borderRadius: '12px', padding: '1rem 1.25rem', marginBottom: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Search size={18} color="#00E5FF" />
                            <span style={{ fontWeight: 700, fontSize: '1rem', color: '#00E5FF' }}>Discovered Camera Sources</span>
                        </div>
                        <button
                            className="btn-auto-gps"
                            style={{ background: 'rgba(0, 229, 255, 0.15)', borderColor: '#00E5FF', color: '#00E5FF' }}
                            onClick={handleDiscoverSources}
                            disabled={discovering}
                        >
                            {discovering ? <Loader size={14} className="activity-spin" /> : <RefreshCw size={14} />}
                            <span>{discovering ? 'Probing Devices...' : 'Refresh Source Discovery'}</span>
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {cameraSources.length === 0 ? (
                            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem' }}>
                                No USB webcams detected in probe range (0-5). Click "Refresh Source Discovery" or select RTSP/HTTP manual input below.
                            </span>
                        ) : (
                            cameraSources.map(src => (
                                <div
                                    key={src.source_id}
                                    style={{
                                        background: 'rgba(255,255,255,0.05)',
                                        border: src.available ? '1px solid #06D6A0' : '1px solid rgba(255,255,255,0.1)',
                                        borderRadius: '8px',
                                        padding: '0.5rem 0.85rem',
                                        fontSize: '0.82rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px'
                                    }}
                                >
                                    <span style={{ background: '#00E5FF', color: '#000', padding: '2px 6px', borderRadius: '4px', fontWeight: 800, fontSize: '0.7rem' }}>
                                        {src.source_type.toUpperCase()}
                                    </span>
                                    <span style={{ color: '#FFF', fontWeight: 600 }}>{src.display_name}</span>
                                    <span style={{ color: src.available ? '#06D6A0' : '#FF6B6B', fontSize: '0.75rem' }}>
                                        [{src.available ? 'AVAILABLE' : 'OFFLINE/LOCKED'}]
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* Zone Sector Tabs */}
                <div className="zone-tabs-section">
                    <div className="tabs-list">
                        {SURVEILLANCE_ZONES.map((z) => {
                            const isSelected = z.id === activeZoneId;
                            const worker = activeGaitCameras.find(c => c.zone_id === z.id);
                            return (
                                <button
                                    key={z.id}
                                    type="button"
                                    className={`zone-tab-btn ${isSelected ? 'selected' : ''}`}
                                    onClick={() => setActiveZoneId(z.id)}
                                >
                                    <Radio size={16} color={worker ? '#06D6A0' : isSelected ? '#00E5FF' : '#888'} />
                                    <span>{z.id}: {z.name.split('(')[0].trim()} {worker ? '🟢' : ''}</span>
                                </button>
                            );
                        })}
                    </div>
                    <button className="deploy-cam-btn" onClick={() => setShowAddModal(true)}>
                        <Plus size={18} />
                        <span>Deploy CCTV Node in {activeZone.id}</span>
                    </button>
                </div>

                {/* Active Zone & Worker Binding Panel */}
                <div className="zone-summary-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <h2 style={{ margin: 0 }}>{activeZone.name}</h2>
                            <p style={{ margin: '4px 0 0 0', color: 'rgba(255,255,255,0.7)', fontSize: '0.88rem' }}>
                                Source-to-Zone Worker Assignment & Real-Time Performance Monitor
                            </p>
                        </div>

                        {activeZoneWorker ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span className="status-pill active" style={{ background: 'rgba(6, 214, 160, 0.2)', border: '1px solid #06D6A0', color: '#06D6A0' }}>
                                    <span className="status-dot" style={{ background: '#06D6A0' }}></span>
                                    WORKER ACTIVE [{activeZoneWorker.source_type.toUpperCase()}]
                                </span>
                                <button
                                    className="btn-auto-gps"
                                    style={{ background: 'rgba(255, 107, 107, 0.2)', borderColor: '#FF6B6B', color: '#FF6B6B' }}
                                    onClick={() => handleStopZoneWorker(activeZoneWorker.camera_id)}
                                    disabled={actionLoading[activeZoneId]}
                                >
                                    <Square size={14} />
                                    <span>Stop Zone Worker</span>
                                </button>
                            </div>
                        ) : (
                            <span className="status-pill" style={{ background: 'rgba(255, 255, 255, 0.05)', color: '#AAA' }}>
                                ⚪ ZONE UNBOUND (STANDBY)
                            </span>
                        )}
                    </div>

                    {/* Camera Worker Setup Form for Zone */}
                    {!activeZoneWorker && (
                        <div style={{ background: 'rgba(0, 0, 0, 0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', padding: '1rem 1.25rem' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#00E5FF', marginBottom: '0.85rem' }}>
                                ⚡ Assign Camera Source & Launch Real Worker in {activeZone.id}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Source Type</label>
                                    <select
                                        value={selectedSourceType}
                                        onChange={(e) => setSelectedSourceType(e.target.value)}
                                        style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                    >
                                        <option value="usb">USB / Laptop Webcam</option>
                                        <option value="rtsp">RTSP CCTV Stream</option>
                                        <option value="http">HTTP / HTTPS Camera Feed</option>
                                        <option value="auto">Auto-Detect Scheme</option>
                                    </select>
                                </div>

                                {selectedSourceType === 'usb' ? (
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>USB Device Index</label>
                                        <input
                                            type="number"
                                            min="0"
                                            max="5"
                                            value={usbDeviceIndex}
                                            onChange={(e) => setUsbDeviceIndex(e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                        />
                                    </div>
                                ) : (
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Network Camera Stream URL</label>
                                        <input
                                            type="text"
                                            value={networkUrl}
                                            onChange={(e) => setNetworkUrl(e.target.value)}
                                            placeholder="rtsp://admin:pass@192.168.1.100:554/live"
                                            style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                        />
                                    </div>
                                )}

                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Capture Backend</label>
                                    <select
                                        value={captureBackend}
                                        onChange={(e) => setCaptureBackend(e.target.value)}
                                        style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                    >
                                        <option value="dshow">DirectShow (Windows dshow)</option>
                                        <option value="msmf">MSMF (Media Foundation)</option>
                                        <option value="v4l2">V4L2 (Linux)</option>
                                        <option value="auto">Auto Selection</option>
                                    </select>
                                </div>

                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Width</label>
                                        <input
                                            type="number"
                                            value={targetWidth}
                                            onChange={(e) => setTargetWidth(e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                        />
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Height</label>
                                        <input
                                            type="number"
                                            value={targetHeight}
                                            onChange={(e) => setTargetHeight(e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                        />
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <label style={{ display: 'block', fontSize: '0.78rem', color: '#CCC', marginBottom: '4px' }}>Target FPS</label>
                                        <input
                                            type="number"
                                            value={targetFps}
                                            onChange={(e) => setTargetFps(e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', background: '#0f172a', border: '1px solid #334155', borderRadius: '6px', color: '#FFF' }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {probeResult && (
                                <div style={{ margin: '0 0 0.85rem 0', padding: '0.5rem 0.85rem', background: 'rgba(6, 214, 160, 0.1)', border: '1px solid #06D6A0', borderRadius: '6px', fontSize: '0.8rem', color: '#06D6A0' }}>
                                    <strong>Probed Spec:</strong> {probeResult.display_name} | Actual: {probeResult.actual_width}x{probeResult.actual_height} @ {probeResult.actual_fps}fps | Backend: {probeResult.capture_backend_used}
                                </div>
                            )}

                            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                                <button
                                    type="button"
                                    className="btn-auto-gps"
                                    style={{ background: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.2)', color: '#FFF' }}
                                    onClick={handleProbeCamera}
                                    disabled={probing}
                                >
                                    {probing ? <Loader size={14} className="activity-spin" /> : <Eye size={14} />}
                                    <span>{probing ? 'Probing...' : 'Probe Source Availability'}</span>
                                </button>

                                <button
                                    type="button"
                                    className="btn-submit-cctv"
                                    style={{ padding: '0.55rem 1.25rem', fontSize: '0.9rem' }}
                                    onClick={handleStartZoneWorker}
                                    disabled={actionLoading[activeZoneId]}
                                >
                                    {actionLoading[activeZoneId] ? <Loader size={14} className="activity-spin" /> : <Play size={14} />}
                                    <span>{actionLoading[activeZoneId] ? 'Launching Worker...' : `Start Real Worker in ${activeZone.id}`}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Active Worker Live Telemetry Grid */}
                    {activeZoneWorker && (
                        <div style={{ background: 'rgba(0, 0, 0, 0.4)', border: '1px solid #06D6A0', borderRadius: '10px', padding: '1rem 1.25rem' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1.25rem', alignItems: 'center' }}>
                                <div>
                                    <div style={{ fontSize: '0.78rem', color: '#AAA', textTransform: 'uppercase', marginBottom: '4px' }}>
                                        Live Stream Preview [{activeZoneWorker.camera_id}]
                                    </div>
                                    <div style={{ border: '2px solid #06D6A0', borderRadius: '8px', overflow: 'hidden', height: '200px', background: '#000' }}>
                                        <img
                                            src={getStreamUrl(activeZoneWorker.camera_id)}
                                            alt="Live Camera Stream"
                                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                            onError={(e) => {
                                                e.target.style.display = 'none';
                                            }}
                                        />
                                    </div>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.85rem' }}>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Capture FPS</span>
                                        <span className="metric-value" style={{ color: '#00E5FF' }}>{activeZoneWorker.capture_fps || activeZoneWorker.fps || 30} FPS</span>
                                    </div>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Processing FPS</span>
                                        <span className="metric-value" style={{ color: '#06D6A0' }}>{activeZoneWorker.processing_fps || 15} FPS</span>
                                    </div>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Captured Frames</span>
                                        <span className="metric-value">{activeZoneWorker.captured_frames || 0}</span>
                                    </div>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Processed Frames</span>
                                        <span className="metric-value">{activeZoneWorker.processed_frames || 0}</span>
                                    </div>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Dropped Frames</span>
                                        <span className="metric-value" style={{ color: '#FFD166' }}>{activeZoneWorker.dropped_frames || 0}</span>
                                    </div>
                                    <div className="zone-metric-box">
                                        <span className="metric-label">Latency / Tracks</span>
                                        <span className="metric-value" style={{ fontSize: '0.95rem' }}>
                                            {activeZoneWorker.processing_latency_ms || 12}ms | {activeZoneWorker.active_tracks || 0} tracks
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* CCTV Cameras Grid */}
                <section className="cctv-grid-section">
                    <div className="cctv-grid-header">
                        <h3>Deployed Camera Nodes in {activeZone.name.split('(')[0]} ({activeZoneCameras.length})</h3>
                    </div>

                    <div className="cameras-grid">
                        {activeZoneCameras.length === 0 ? (
                            <div style={{ color: '#888', padding: '2rem 0' }}>
                                No surveillance nodes currently deployed in this sector. Use "Deploy CCTV Node" to add hardware references.
                            </div>
                        ) : (
                            activeZoneCameras.map((cam) => {
                                const isWorkerActive = activeZoneWorker && activeZoneWorker.status === 'ACTIVE';

                                return (
                                    <div key={cam.id} className="cctv-camera-card">
                                        <div className="cam-card-header">
                                            <span className="cam-id-tag">{cam.id}</span>
                                            <span className="cam-status-indicator" style={{ color: isWorkerActive ? '#06D6A0' : '#4CAF50' }}>
                                                <span className="status-dot" style={{ background: isWorkerActive ? '#06D6A0' : '#4CAF50' }}></span>
                                                {isWorkerActive ? 'GAIT WORKER ACTIVE' : (cam.status || 'CONFIGURED NODE')}
                                            </span>
                                        </div>

                                        <div className="cam-card-body">
                                            <h4>{cam.name}</h4>

                                            <div className="simulated-feed-box">
                                                <div className="feed-watermark">
                                                    <span>REC ⬤ [{isWorkerActive ? 'LIVE GAIT WORKER' : 'CONFIGURED NODE'}]</span>
                                                    <span>{new Date().toLocaleTimeString()}</span>
                                                </div>

                                                <div className="radar-target-box" style={{ borderColor: isWorkerActive ? '#06D6A0' : '#00E5FF', color: isWorkerActive ? '#00E5FF' : '#00E5FF' }}>
                                                    <span>{isWorkerActive ? '⚡ LIVE GAIT EMBEDDING MATCHING...' : '⚡ SCANNING FOR BIOMETRIC MATCHES...'}</span>
                                                </div>

                                                <div className="feed-telemetry">
                                                    IP: {cam.ip || '192.168.1.100'} | FPS: {isWorkerActive ? activeZoneWorker.processing_fps : 30} | ByGaitLight + UNet
                                                </div>
                                            </div>

                                            <div className="cam-specs-list">
                                                <div className="spec-row">
                                                    <span>Resolution / Stream</span>
                                                    <span className="spec-val">{cam.resolution}</span>
                                                </div>
                                                <div className="spec-row">
                                                    <span>Coordinates</span>
                                                    <span className="spec-val" style={{ fontFamily: 'monospace' }}>
                                                        {cam.lat ? cam.lat.toFixed(4) : '0.0000'}°, {cam.lng ? cam.lng.toFixed(4) : '0.0000'}°
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="cam-card-actions">
                                                <button className="trigger-alarm-btn" onClick={() => handleSimulateAlert(cam)}>
                                                    <AlertTriangle size={16} />
                                                    <span>Simulate Pursuit Alert</span>
                                                </button>

                                                <button
                                                    className="stream-details-btn"
                                                    style={{ width: '100%' }}
                                                    onClick={() => setSelectedCamStream(cam)}
                                                >
                                                    Live Stream Details & Telemetry
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </section>
            </main>

            {/* Modal: Live Camera Stream Overlay */}
            {selectedCamStream && (
                <div className="cctv-modal-overlay">
                    <div className="cctv-modal-card" style={{ maxWidth: '640px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
                            <h3 style={{ margin: 0 }}>Sentinel Stream: {selectedCamStream.id}</h3>
                            <button onClick={() => setSelectedCamStream(null)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                                <X size={24} />
                            </button>
                        </div>

                        <div style={{ padding: '1rem 0' }}>
                            <div className="simulated-feed-box" style={{ height: '260px', marginBottom: '1rem', border: '2px solid #00E5FF' }}>
                                <div className="feed-watermark">
                                    <span style={{ color: '#FF5252' }}>⬤ LIVE ENCRYPTED PROTOCOL STREAM</span>
                                    <span>ARGUS 2D GEI BIOMETRIC RECON</span>
                                </div>
                                <div style={{ alignSelf: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                                    <Cpu size={36} color="#00E5FF" />
                                    <span style={{ color: '#00E5FF', fontWeight: '800', fontSize: '0.9rem' }}>
                                        GAIT RECOGNITION WORKER {activeZoneWorker ? 'ONLINE & RUNNING' : 'STANDBY'}
                                    </span>
                                    <span style={{ color: '#CCC', fontSize: '0.78rem' }}>
                                        Continuous ByGaitLight & UNet matching against gallery
                                    </span>
                                </div>
                            </div>

                            {streamEvents.length > 0 && (
                                <div style={{ background: 'rgba(0,0,0,0.4)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', marginBottom: '1rem', maxHeight: '140px', overflowY: 'auto' }}>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--sky)', marginBottom: '0.4rem', textTransform: 'uppercase' }}>
                                        Live Recognition Telemetry Stream
                                    </div>
                                    {streamEvents.map(evt => (
                                        <div key={evt.event_id} style={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <span style={{ color: evt.decision === 'KNOWN' ? '#06D6A0' : evt.decision === 'UNCERTAIN' ? '#FFD166' : '#FF6B6B', fontWeight: 700 }}>
                                                {evt.identity} ({evt.decision})
                                            </span>
                                            <span style={{ fontFamily: 'monospace', color: '#A0E4E8' }}>{(evt.confidence * 100).toFixed(1)}% Match</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div style={{ fontSize: '0.9rem', lineHeight: '1.6', color: 'var(--text-secondary)' }}>
                                <div><strong>Landmark Installation:</strong> {selectedCamStream.name}</div>
                                <div><strong>Assigned Sector:</strong> {activeZone.name}</div>
                                <div><strong>Hardware IP Endpoint:</strong> <code>{selectedCamStream.ip}</code></div>
                                <div><strong>Backend Worker State:</strong> <code>{activeZoneWorker ? 'ACTIVE' : 'INACTIVE'}</code></div>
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
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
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
                                🚀 Confirm Node Deployment
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default CctvNetwork;
