import React, { useState } from 'react';
import { 
  X, 
  Users, 
  Vote, 
  Dices, 
  Trophy, 
  Sparkles, 
  Share2, 
  RotateCw,
  CheckCircle2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiUrl } from '../config/api.js';

export default function DecisionRoomModal({ 
  combinations, 
  votedCombos, 
  setVotedCombos, 
  onClose,
  people 
}) {
  const [roomId] = useState(() => {
    let id = sessionStorage.getItem('foodfind_room_id');
    if (!id) {
      id = 'room-' + Math.random().toString(36).substring(2, 8);
      sessionStorage.setItem('foodfind_room_id', id);
    }
    return id;
  });
  const [spinning, setSpinning] = useState(false);
  const [selectedWinner, setSelectedWinner] = useState(null);

  // Available options for group decision (either shortlisted combos or top candidate recommendations)
  const optionsToDecide = votedCombos.length > 0 
    ? votedCombos 
    : combinations.slice(0, 5);

  const handleAdjustVote = (comboId, delta) => {
    setVotedCombos(prev => {
      const existing = prev.find(c => c.id === comboId);
      if (existing) {
        return prev.map(c => c.id === comboId ? { ...c, votes: Math.max(0, (c.votes || 0) + delta) } : c);
      } else if (delta > 0) {
        const fullCombo = combinations.find(c => c.id === comboId);
        if (fullCombo) {
          return [...prev, { ...fullCombo, votes: 1 }];
        }
      }
      return prev;
    });

    if (delta > 0) {
      fetch(apiUrl('/api/decisions/vote'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: roomId,
          voterName: 'group-tap',
          optionId: comboId
        })
      }).catch(() => {});
    }
  };

  const handleSendPollToWhatsApp = () => {
    if (optionsToDecide.length === 0) return;
    const lines = optionsToDecide.map((c, idx) =>
      `${idx + 1}. ${c.restaurantName} — ₹${c.totalPrice} (${c.items.map(i => `${i.quantity}x ${i.name}`).join(', ')})`
    );
    const text = `FoodFind Group Poll — Reply with your number!\n\n${lines.join('\n')}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleSpinRoulette = () => {
    if (optionsToDecide.length === 0) return;

    setSpinning(true);
    setSelectedWinner(null);

    let count = 0;
    const maxCycles = 20;
    const interval = setInterval(() => {
      const randomIdx = Math.floor(Math.random() * optionsToDecide.length);
      setSelectedWinner(optionsToDecide[randomIdx]);
      count++;

      if (count >= maxCycles) {
        clearInterval(interval);
        setSpinning(false);
        const finalWinner = optionsToDecide[Math.floor(Math.random() * optionsToDecide.length)];
        setSelectedWinner(finalWinner);
        
        // Trigger victory confetti!
        try {
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 }
          });
        } catch (e) {}
      }
    }, 100);
  };

  return (
    <div className="modal-overlay animate-fade-in" onClick={onClose}>
      <div className="decision-room-modal-content" onClick={e => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose}>
          <X size={20} />
        </button>

        <div className="decision-room-header">
          <div className="room-icon-box">
            <Users size={24} className="text-primary" />
          </div>
          <div className="room-title-group">
            <h2>Group Vote</h2>
          </div>
        </div>

        {/* Quick WhatsApp Poll Action */}
        <div className="voter-identity-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
            Tap +1 for hands raised, or send this poll to your WhatsApp group:
          </span>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={handleSendPollToWhatsApp}
            disabled={optionsToDecide.length === 0}
          >
            <Share2 size={14} />
            <span>Send Poll to WhatsApp</span>
          </button>
        </div>

        {/* Decision Tools Split: Voting vs Spin Wheel */}
        <div className="decision-tools-grid">
          {/* Column 1: Vote Leaderboard */}
          <div className="decision-col voting-col">
            <div className="col-header">
              <Vote size={18} className="text-primary" />
              <h3>Poll</h3>
            </div>

            <div className="decision-options-list">
              {optionsToDecide.map((combo) => {
                const votes = combo.votes || 0;
                return (
                  <div key={combo.id} className="decision-option-card">
                    <div className="option-info">
                      <div className="option-rest-title">
                        <strong>{combo.restaurantName}</strong>
                        <span className="option-price">₹{combo.totalPrice}</span>
                      </div>
                      <p className="option-items-summary">
                        {combo.items.map(i => `${i.quantity}x ${i.name}`).join(' + ')}
                      </p>
                      <div className="option-tags">
                        <span className="pill-mini">★ {combo.restaurantRating}</span>
                        <span className="pill-mini">{combo.distanceKm} km</span>
                        <span className="pill-mini green">Saves ₹{combo.budgetRemaining}</span>
                      </div>
                    </div>

                    <div className="option-vote-action">
                      <div className="vote-tally">
                        <span className="vote-num">{votes}</span>
                        <span className="vote-label">Votes</span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleAdjustVote(combo.id, -1)}
                          disabled={votes <= 0}
                          aria-label={`Remove vote for ${combo.restaurantName}`}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          className="btn-vote-submit"
                          onClick={() => handleAdjustVote(combo.id, 1)}
                        >
                          Vote +1
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Column 2: Spin the Wheel / Roll Dice */}
          <div className="decision-col roulette-col">
            <div className="col-header">
              <Dices size={18} className="text-primary" />
              <h3>Spin Wheel</h3>
            </div>

            <div className="wheel-action-box">
              <div className={`roulette-display-card ${spinning ? 'spinning' : ''} ${selectedWinner ? 'winner' : ''}`}>
                {selectedWinner ? (
                  <div className="winner-content animate-fade-in">
                    <div className="winner-trophy-badge">
                      <Trophy size={20} className="text-primary" />
                      <span>Tonight's Food Winner!</span>
                    </div>
                    <h4>{selectedWinner.restaurantName}</h4>
                    <p className="winner-items">
                      {selectedWinner.items.map(i => `${i.quantity}x ${i.name}`).join(' + ')}
                    </p>
                    <div className="winner-price-row">
                      <span>Total: ₹{selectedWinner.totalPrice}</span>
                      <span className="winner-savings">Save ₹{selectedWinner.budgetRemaining}</span>
                    </div>
                  </div>
                ) : (
                  <div className="roulette-idle-state">
                    <Dices size={44} className="text-slate-300 idle-dice" />
                    <p>Spin to randomly pick the ultimate group combination among top contenders!</p>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-primary btn-lg btn-spin-roulette"
                onClick={handleSpinRoulette}
                disabled={spinning || optionsToDecide.length === 0}
              >
                <RotateCw size={18} className={spinning ? 'spin-animation' : ''} />
                <span>{spinning ? "Selecting Your Feast..." : "Roll The Food Dice / Spin Wheel 🎲"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
