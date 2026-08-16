import React, { useState } from 'react';
import { useGait } from '../contexts/GaitContext';
import './RecognitionEvents.css';

export const RecognitionEvents = () => {
  const { events } = useGait();
  const [filter, setFilter] = useState('ALL');

  const filteredEvents = events.filter((evt) => {
    if (filter === 'ALL') return true;
    return evt.decision === filter;
  });

  const getDecisionBadge = (decision) => {
    const dec = (decision || 'UNKNOWN').toUpperCase();
    if (dec === 'KNOWN') {
      return <span className="rec-decision-badge known">KNOWN</span>;
    }
    if (dec === 'UNCERTAIN') {
      return <span className="rec-decision-badge uncertain">UNCERTAIN</span>;
    }
    return <span className="rec-decision-badge unknown">UNKNOWN</span>;
  };

  return (
    <div className="rec-events-card">
      <div className="rec-events-header">
        <div className="rec-title-group">
          <h3>
            <span>📡 Real-Time Recognition Stream</span>
            <span className="rec-events-count-badge">{events.length} Events</span>
          </h3>
        </div>

        <div className="rec-filter-pills">
          {['ALL', 'KNOWN', 'UNCERTAIN', 'UNKNOWN'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rec-filter-btn ${filter === f ? 'active' : ''}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="rec-events-empty">No recognition events received.</div>
      ) : (
        <div className="rec-events-list">
          {filteredEvents.map((evt) => (
            <div key={evt.event_id || `${evt.camera_id}-${evt.timestamp}`} className="rec-event-item">
              <div className="rec-event-left">
                {getDecisionBadge(evt.decision)}
                <div className="rec-event-details">
                  <div className="rec-event-identity">{evt.identity || 'UNKNOWN'}</div>
                  <div className="rec-event-meta">
                    Cam: <code>{evt.camera_id}</code> | Track: #{evt.track_id ?? 1} | Branch: {evt.recognition_branch || '2D_GEI'}
                  </div>
                </div>
              </div>

              <div className="rec-event-right">
                <div className="rec-event-confidence">
                  {((evt.confidence || 0) * 100).toFixed(1)}% Conf
                </div>
                <div className="rec-event-time">
                  {evt.timestamp ? new Date(evt.timestamp).toLocaleTimeString() : 'Just now'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RecognitionEvents;
