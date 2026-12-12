import React, { useState } from 'react';
import { X, Compass, Search, Loader2, CheckCircle2, MapPin, Star } from 'lucide-react';
import { apiUrl } from '../config/api.js';

export default function DiscoverAreaModal({ onClose, onImported, onUnauthorized }) {
  const [area, setArea] = useState('Gowlidoddi');
  const [radiusKm, setRadiusKm] = useState(3);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [places, setPlaces] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const token = localStorage.getItem('foodfind_admin_token') || '';

  const handleDiscover = async (e) => {
    e.preventDefault();
    if (!area.trim()) return;
    setSearching(true);
    setError('');
    setStatus('');
    setPlaces([]);
    setSelected(new Set());

    try {
      const res = await fetch(apiUrl('/api/admin/discover'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify({ area: area.trim(), radiusKm: Number(radiusKm) })
      });
      if (res.status === 401) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to discover restaurants.');
      }

      const list = data.places || [];
      setPlaces(list);
      setSource(data.source || '');
      const initialSelected = new Set();
      list.forEach((p, idx) => {
        if (!p.alreadyExists) initialSelected.add(idx);
      });
      setSelected(initialSelected);
      setStatus(`Found ${list.length} places via ${data.source === 'GOOGLE_PLACES' ? 'Google Places' : 'OpenStreetMap'}.`);
    } catch (err) {
      setError(err.message || 'Discovery failed.');
    } finally {
      setSearching(false);
    }
  };

  const toggleIndex = (idx) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleImportSelected = async () => {
    const toImport = places.filter((p, idx) => selected.has(idx) && !p.alreadyExists);
    if (toImport.length === 0) return;

    setImporting(true);
    setError('');
    try {
      const res = await fetch(apiUrl('/api/admin/restaurants/bulk'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token
        },
        body: JSON.stringify(toImport)
      });
      if (res.status === 401) {
        if (onUnauthorized) onUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to import selected restaurants.');
      }
      if (onImported) onImported(data.count);
      onClose();
    } catch (err) {
      setError(err.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const newCount = places.filter((p, idx) => selected.has(idx) && !p.alreadyExists).length;

  return (
    <div className="modal-overlay animate-fade-in" onClick={onClose}>
      <div className="scanner-modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '760px' }}>
        <div className="scanner-header">
          <div className="scanner-header-left">
            <div className="scanner-icon-box">
              <Compass size={22} className="text-primary" />
            </div>
            <div>
              <h3>Discover Area Restaurants</h3>
              <p>Fetch real restaurants in an area, review them, and import selected spots.</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleDiscover} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          <input
            type="text"
            value={area}
            onChange={e => setArea(e.target.value)}
            placeholder="Area name (e.g. Gowlidoddi, Madhapur)"
            className="form-input"
            style={{ flex: '1 1 220px' }}
          />
          <select
            value={radiusKm}
            onChange={e => setRadiusKm(Number(e.target.value))}
            className="form-input"
            style={{ width: '120px' }}
          >
            <option value={1}>1 km</option>
            <option value={2}>2 km</option>
            <option value={3}>3 km</option>
            <option value={5}>5 km</option>
          </select>
          <button type="submit" className="btn-primary scanner-action-btn" disabled={searching}>
            {searching ? <Loader2 size={16} className="spin-icon" /> : <Search size={16} />}
            <span>{searching ? 'Searching...' : 'Search Area'}</span>
          </button>
        </form>

        {error && <div className="admin-error-banner" style={{ marginBottom: '0.75rem' }}>{error}</div>}
        {status && (
          <div style={{ color: '#cbd5e1', fontSize: '0.84rem', marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{status}</span>
            {source && <span className="cuisine-badge">{source === 'GOOGLE_PLACES' ? 'Google Places' : 'OpenStreetMap'}</span>}
          </div>
        )}

        {places.length > 0 && (
          <>
            <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
              {places.map((p, idx) => {
                const isChecked = selected.has(idx);
                return (
                  <label
                    key={`${p.name}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.7rem 0.85rem',
                      background: p.alreadyExists ? 'rgba(255,255,255,0.03)' : '#1b1d2c',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      opacity: p.alreadyExists ? 0.6 : 1,
                      cursor: p.alreadyExists ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!p.alreadyExists && isChecked}
                      disabled={p.alreadyExists}
                      onChange={() => toggleIndex(idx)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#f8fafc', fontSize: '0.92rem' }}>{p.name}</strong>
                        <span style={{ color: '#fbbf24', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                          <Star size={12} /> {p.rating}
                        </span>
                        <span className="cuisine-badge">{p.cuisine}</span>
                      </div>
                      <div style={{ color: '#94a3b8', fontSize: '0.78rem', marginTop: '0.2rem' }}>
                        <MapPin size={11} style={{ display: 'inline', marginRight: '0.25rem' }} />
                        {p.address}
                      </div>
                    </div>
                    {p.alreadyExists && (
                      <span style={{ color: '#34d399', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <CheckCircle2 size={14} /> Already Added
                      </span>
                    )}
                  </label>
                );
              })}
            </div>

            <div className="scanner-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              <button
                type="button"
                className="btn-primary scanner-action-btn"
                disabled={importing || newCount === 0}
                onClick={handleImportSelected}
              >
                {importing ? 'Importing...' : `Import Selected (${newCount})`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
