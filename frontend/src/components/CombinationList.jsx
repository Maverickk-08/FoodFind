import React from 'react';
import ComboCard from './ComboCard.jsx';
import { 
  Utensils, 
  RefreshCw, 
  MapPinOff, 
  Navigation, 
  Compass, 
  MapPin
} from 'lucide-react';

export default function CombinationList({
  combinations,
  budget,
  people,
  loading,
  nearbyStats,
  targetLocationName,
  radiusKm = 3.0,
  onExpandRadius,
  onSwitchToCityHub,
  onOpenLocationPrompt,
  onViewRestaurant,
  onVoteCombo,
  onCustomizeCombo,
  onSplitBill,
  onShareCombo,
  onToggleFavorite,
  favorites = [],
  votedCombos = [],
  foodType = null,
  onTryBudget,
  onClearDiet,
  onResetFilters,
  apiError = false,
  onRetry
}) {
  if (loading) {
    return (
      <div className="combo-list-state loading-state">
        <div className="spinner-food-box">
          <RefreshCw size={32} className="spin-animation text-primary" />
        </div>
        <h3>Computing Food Combinations...</h3>
        <p>Analyzing nearby restaurant menus, matching portions for {people} {people === 1 ? 'friend' : 'friends'} within ₹{budget}.</p>
      </div>
    );
  }

  if (apiError) {
    return (
      <div className="combo-list-state empty-state animate-fade-in">
        <div className="empty-icon-box">
          <RefreshCw size={34} className="text-primary" />
        </div>
        <h3>Could Not Reach Server</h3>
        <p>The backend may be waking up or your connection dropped. Please try again.</p>
        <div className="empty-action-row">
          <button type="button" className="btn-primary" onClick={onRetry}>
            <RefreshCw size={15} />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  // 1. Specific Message: Location is OUT OF SERVICE AREA (we don't serve at their location yet)
  if (nearbyStats?.isUnservedLocation) {
    return (
      <div className="combo-list-state empty-state unserved-state animate-fade-in">
        <div className="empty-icon-box unserved-icon-box">
          <MapPinOff size={38} className="text-primary" />
        </div>
        <div className="unserved-badge-pill">Service Area Notice</div>
        <h3>We're not serving in {targetLocationName || "this location"} yet!</h3>
        <p className="unserved-explanation">
          FoodFind is currently active in <strong>Hyderabad</strong> (Gowlidoddi, Gachibowli, Hitec City, Madhapur, KPHB). We are expanding to new neighborhoods soon.
        </p>

        <div className="unserved-city-picker" style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary unserved-action-btn"
            onClick={onOpenLocationPrompt}
          >
            <MapPin size={17} />
            <span>Choose Area</span>
          </button>
          {nearbyStats?.nearestRestaurant && (
            <button
              type="button"
              className="btn-secondary unserved-action-btn"
              onClick={() => onSwitchToCityHub && onSwitchToCityHub()}
            >
              <Navigation size={15} />
              <span>Jump to Nearest Area</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // 2. Specific Message: Served area, but NO RESTAURANTS within user's chosen radius
  if (nearbyStats?.checked && nearbyStats?.restaurantsInRadius === 0 && nearbyStats?.nearestRestaurant) {
    const nearest = nearbyStats.nearestRestaurant;
    const distanceKm = nearest.distanceKm ? nearest.distanceKm.toFixed(1) : '?';
    const suggestedRadius = Math.min(10, Math.ceil((nearest.distanceKm || 3) + 1));
    const canExpand = nearest.distanceKm && nearest.distanceKm <= 10;

    return (
      <div className="combo-list-state empty-state radius-empty-state animate-fade-in">
        <div className="empty-icon-box">
          <MapPinOff size={34} className="text-primary" />
        </div>
        <h3>No restaurants near {targetLocationName} yet</h3>
        <p>
          Closest spot is <strong>{nearest.name}</strong> ({distanceKm} km away in {nearest.area}).
        </p>

        <div className="radius-action-row">
          <button
            type="button"
            className="btn-primary"
            onClick={onOpenLocationPrompt}
          >
            <MapPin size={15} />
            <span>Choose Another Area</span>
          </button>
          {canExpand && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onExpandRadius && onExpandRadius(suggestedRadius)}
            >
              <RefreshCw size={15} />
              <span>Search {suggestedRadius} km</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // 3. Fallback: Restaurants exist in radius, but NO COMBOS match budget / dietary constraints
  if (!combinations || combinations.length === 0) {
    return (
      <div className="combo-list-state empty-state animate-fade-in">
        <div className="empty-icon-box">
          <Utensils size={36} className="text-slate-400" />
        </div>
        <h3>No combinations match within ₹{budget}</h3>
        <p>
          We found restaurants nearby, but couldn't assemble a balanced meal fulfilling group hunger for {people} people within ₹{budget}.
        </p>
        <div className="empty-suggestions-box">
          <span>💡 Quick Suggestions:</span>
          <ul>
            <li>Increase budget slightly (e.g. ₹100 - ₹200).</li>
            <li>Expand radius to {Math.min(15, radiusKm + 2)} km.</li>
            <li>Try "All Cravings" to discover more menu options.</li>
          </ul>
        </div>
        <div className="empty-action-row">
          {onTryBudget && (
            <button type="button" className="btn-primary" onClick={() => onTryBudget(budget + 200)}>
              Try ₹{budget + 200}
            </button>
          )}
          {foodType && onClearDiet && (
            <button type="button" className="btn-secondary" onClick={onClearDiet}>
              Include All Diets
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onResetFilters}>
            Reset Constraints
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenLocationPrompt}>
            Change Location
          </button>
        </div>
      </div>
    );
  }

  const isFavorite = (comboId) => {
    return favorites.some(f => f.comboId === comboId || f.id === comboId);
  };

  return (
    <div id="results-section" className="combination-results-section">
      <div className="results-status-bar">
        <div className="status-title-group">
          <h2>
            <span className="highlight-count">{combinations.length}</span> {combinations.length === 1 ? 'Combo' : 'Combos'}
          </h2>
          <p className="status-subtitle">
            {people} {people === 1 ? 'friend' : 'friends'} · ₹{budget} · {targetLocationName}
          </p>
        </div>
      </div>

      <div className="combination-cards-grid">
        {combinations.map((combo) => (
          <ComboCard
            key={combo.id}
            combo={combo}
            budget={budget}
            people={people}
            onViewRestaurant={onViewRestaurant}
            onVoteCombo={onVoteCombo}
            onCustomizeCombo={onCustomizeCombo}
            onSplitBill={onSplitBill}
            onShareCombo={onShareCombo}
            onToggleFavorite={onToggleFavorite}
            isFavorite={isFavorite(combo.id)}
            isInPoll={votedCombos.some(v => v.id === combo.id)}
          />
        ))}
      </div>
    </div>
  );
}
