import React from 'react';
import { useGait } from '../contexts/GaitContext';
import './GaitSystemStatus.css';

export const GaitSystemStatus = () => {
  const { health, status, metrics, isConnected, loading, error } = useGait();

  if (loading && !health) {
    return (
      <div className="gait-status-loading-banner">
        <span>Initializing ARGUS Gait Engine Telemetry...</span>
        <span className="gait-conn-badge polling">POLLING</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="gait-status-offline-banner">
        <span>⚠️ Gait Engine Offline: {error}</span>
        <span className="gait-health-badge degraded">OFFLINE</span>
      </div>
    );
  }

  const isHealthy = health?.status === 'healthy';

  return (
    <div className="gait-status-card">
      <div className="gait-status-header">
        <div className="gait-title-group">
          <span className={`gait-led ${isHealthy ? 'healthy' : 'degraded'}`} />
          <h3>ARGUS Gait Engine</h3>
        </div>
        <div className="gait-status-badges">
          <span className={`gait-conn-badge ${isConnected ? 'ws' : 'polling'}`}>
            {isConnected ? '⚡ WS Live' : 'Polling'}
          </span>
          <span className={`gait-health-badge ${isHealthy ? 'healthy' : 'degraded'}`}>
            {isHealthy ? 'HEALTHY' : 'DEGRADED'}
          </span>
        </div>
      </div>

      <div className="gait-metrics-grid">
        <div className="gait-metric-box">
          <div className="gait-metric-label">Device</div>
          <div className="gait-metric-value device">{status?.device?.toUpperCase() || 'CUDA'}</div>
        </div>

        <div className="gait-metric-box">
          <div className="gait-metric-label">Identities</div>
          <div className="gait-metric-value identities">{metrics?.people || 0}</div>
        </div>

        <div className="gait-metric-box">
          <div className="gait-metric-label">Embeddings</div>
          <div className="gait-metric-value embeddings">{metrics?.embeddings || 0}</div>
        </div>

        <div className="gait-metric-box">
          <div className="gait-metric-label">Active Cameras</div>
          <div className="gait-metric-value cameras">{status?.active_cameras || 0}</div>
        </div>
      </div>
    </div>
  );
};

export default GaitSystemStatus;
