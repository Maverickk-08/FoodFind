import React, { useState, useEffect } from 'react';
import { 
  X, 
  Heart, 
  Trash2, 
  ExternalLink, 
  Users, 
  IndianRupee, 
  Star, 
  UtensilsCrossed,
  Clock
} from 'lucide-react';

export default function FavoritesDrawer({
  isOpen,
  onClose,
  favorites,
  onRemoveFavorite,
  onSelectFavorite
}) {
  const [activeTab, setActiveTab] = useState('SAVED'); // 'SAVED' | 'HISTORY'
  const [visitHistory, setVisitHistory] = useState([]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const saved = localStorage.getItem('foodfind_visit_history');
      setVisitHistory(saved ? JSON.parse(saved) : []);
    } catch (e) {
      setVisitHistory([]);
    }
  }, [isOpen]);

  const handleRemoveVisit = (id) => {
    const updated = visitHistory.filter(v => v.id !== id);
    setVisitHistory(updated);
    localStorage.setItem('foodfind_visit_history', JSON.stringify(updated));
  };

  if (!isOpen) return null;

  return (
    <div className="drawer-overlay animate-fade-in" onClick={onClose}>
      <div className="drawer-panel" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title-group">
            {activeTab === 'SAVED' ? (
              <Heart size={20} className="text-coral fill-coral" />
            ) : (
              <Clock size={20} className="text-primary" />
            )}
            <h2>{activeTab === 'SAVED' ? `Saved (${favorites.length})` : `History (${visitHistory.length})`}</h2>
          </div>
          <button className="drawer-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="drawer-tabs-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.85rem' }}>
          <button
            type="button"
            className={`split-tab-btn ${activeTab === 'SAVED' ? 'active' : ''}`}
            onClick={() => setActiveTab('SAVED')}
          >
            Saved ({favorites.length})
          </button>
          <button
            type="button"
            className={`split-tab-btn ${activeTab === 'HISTORY' ? 'active' : ''}`}
            onClick={() => setActiveTab('HISTORY')}
          >
            History ({visitHistory.length})
          </button>
        </div>

        {activeTab === 'HISTORY' ? (
          visitHistory.length === 0 ? (
            <div className="drawer-empty-state">
              <Clock size={40} className="text-slate-300" />
              <h3>No Visit History</h3>
              <p>Use "Save Visit" in Split Bill to record what your group ordered and paid.</p>
            </div>
          ) : (
            <div className="drawer-favorites-list">
              {visitHistory.map((visit) => (
                <div key={visit.id} className="drawer-fav-card">
                  <div className="fav-card-header">
                    <div className="fav-title-group">
                      <strong className="fav-rest-name">{visit.restaurantName}</strong>
                      <span className="fav-rating-pill">{visit.date}</span>
                    </div>
                    <button
                      type="button"
                      className="btn-delete-fav"
                      onClick={() => handleRemoveVisit(visit.id)}
                      title="Remove visit"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <p className="fav-items-summary">{visit.itemsSummary}</p>
                  <div className="fav-card-footer">
                    <span className="fav-meta-badge">
                      <Users size={12} /> {visit.people}
                    </span>
                    <span className="fav-meta-badge price">
                      <IndianRupee size={12} /> Paid ₹{visit.totalBill}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : favorites.length === 0 ? (
          <div className="drawer-empty-state">
            <UtensilsCrossed size={40} className="text-slate-300" />
            <h3>No Saved Combos</h3>
            <p>Tap ❤️ on any combo card to save it on this device.</p>
          </div>
        ) : (
          <div className="drawer-favorites-list">
            {favorites.map((fav) => (
              <div key={fav.id || fav.comboId} className="drawer-fav-card">
                <div className="fav-card-header">
                  <div className="fav-title-group">
                    <strong className="fav-rest-name">{fav.restaurantName}</strong>
                    <span className="fav-rating-pill">
                      <Star size={12} className="star-icon fill-gold" /> {fav.restaurantRating}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-delete-fav"
                    onClick={() => onRemoveFavorite(fav.comboId || fav.id)}
                    title="Remove from favorites"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <p className="fav-items-summary">
                  {fav.itemsSummary || (fav.items ? fav.items.map(i => `${i.quantity}x ${i.name}`).join(' + ') : 'Custom Combo')}
                </p>

                <div className="fav-card-footer">
                  <span className="fav-price-tag">₹{fav.totalPrice}</span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      onSelectFavorite(fav);
                      onClose();
                    }}
                  >
                    <span>View Details →</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
