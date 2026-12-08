import React from 'react';
import { 
  Star, 
  MapPin, 
  Vote, 
  ExternalLink, 
  Sliders,
  Split,
  Share2,
  Heart,
  Navigation
} from 'lucide-react';

export default function ComboCard({ 
  combo, 
  budget, 
  people, 
  onViewRestaurant, 
  onVoteCombo,
  onCustomizeCombo,
  onSplitBill,
  onShareCombo,
  onToggleFavorite,
  isFavorite,
  isInPoll = false
}) {
  const savings = Math.max(0, budget - combo.totalPrice);
  const totalItemCount = combo.items.reduce((acc, curr) => acc + curr.quantity, 0);

  return (
    <div className="combo-card compact-card animate-fade-in">
      {/* 1. Header: Restaurant Info & Score */}
      <div className="combo-card-header compact-header">
        <div className="restaurant-meta-group">
          <div className="restaurant-title-row">
            <h3 className="restaurant-name" onClick={() => onViewRestaurant(combo.restaurantId)}>
              {combo.restaurantName}
            </h3>
            {combo.matchTag && <span className="match-tag-badge">{combo.matchTag}</span>}
          </div>

          <div className="restaurant-submeta">
            <span className="rating-pill">
              <Star size={12} className="star-icon fill-gold" />
              <strong>{combo.restaurantRating}</strong>
            </span>
            <span className="cuisine-text">{combo.cuisine}</span>
            <span className="distance-pill">
              <MapPin size={11} />
              {combo.distanceKm} km ({combo.area})
            </span>
          </div>
        </div>

        <div className="combo-header-right">
          <button
            type="button"
            className={`btn-fav-icon ${isFavorite ? 'active' : ''}`}
            onClick={() => onToggleFavorite(combo)}
            title={isFavorite ? "Remove from favorites" : "Save this combo"}
          >
            <Heart size={18} className={isFavorite ? "fill-coral text-coral" : "text-slate-400"} />
          </button>

          <div className="compact-score-badge" title="Recommendation Match Score">
            <span className="score-value">{combo.score}</span>
            <span className="score-label">MATCH</span>
          </div>
        </div>
      </div>

      {/* 2. Sleek Price & Split Bar */}
      <div className="combo-price-strip">
        <div className="price-left">
          <span className="price-main">₹{combo.totalPrice}</span>
          <span className="price-per-head">₹{combo.pricePerPerson}/head</span>
        </div>

        <div className="price-tags-right">
          {savings > 0 && (
            <span className="savings-pill">Save ₹{savings.toFixed(0)}</span>
          )}
          <span className="capacity-pill">~{combo.totalServingsEstimated} Servings</span>
        </div>
      </div>

      {/* 3. Always-Visible Items List */}
      <div className="combo-items-compact-section">
        <div className="items-section-heading">
          <strong>{totalItemCount} {totalItemCount === 1 ? 'Item' : 'Items'} Included</strong>
        </div>
        <div className="expanded-items-list">
          {combo.items.map((item, idx) => (
            <div key={idx} className="expanded-item-row">
              <span className="item-diet-dot">
                {item.foodType === 'VEG' ? '🟢' : item.foodType === 'EGGETARIAN' ? '🟡' : '🔴'}
              </span>
              <span className="expanded-item-qty">{item.quantity}×</span>
              <span className="expanded-item-name">{item.name}</span>
              <span className="expanded-item-price">₹{item.subtotal}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Streamlined Card Action Bar */}
      <div className="compact-actions-row">
        <div className="compact-primary-actions">
          <button
            type="button"
            className="btn-card-primary"
            onClick={() => onSplitBill(combo)}
            title="Split Bill & UPI QR"
          >
            <Split size={15} />
            <span>Split Bill</span>
          </button>

          <button
            type="button"
            className="btn-card-secondary"
            onClick={() => onViewRestaurant(combo.restaurantId)}
            title="View Full Menu"
          >
            <ExternalLink size={15} />
            <span>Menu</span>
          </button>
        </div>

        <div className="compact-icon-actions">
          <button
            type="button"
            className="btn-card-icon"
            onClick={() => onCustomizeCombo(combo)}
            title="Tweak Combo"
          >
            <Sliders size={15} />
            <span>Tweak</span>
          </button>

          <button
            type="button"
            className="btn-card-icon"
            onClick={() => onShareCombo(combo)}
            title="Share via WhatsApp"
          >
            <Share2 size={15} />
            <span>Share</span>
          </button>

          <button
            type="button"
            className={`btn-card-icon ${isInPoll ? 'in-poll' : ''}`}
            onClick={() => onVoteCombo(combo)}
            title={isInPoll ? "Remove from Group Vote poll" : "Add to Group Vote poll"}
          >
            <Vote size={15} />
            <span>{isInPoll ? 'In Poll ✓' : 'Shortlist'}</span>
          </button>

          <a
            className="btn-card-icon"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${combo.restaurantName}, ${combo.area || 'Hyderabad'}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Directions in Google Maps"
          >
            <Navigation size={15} />
            <span>Maps</span>
          </a>
        </div>
      </div>
    </div>
  );
}
