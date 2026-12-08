import React, { useState } from 'react';
import { 
  X, 
  Share2, 
  Copy, 
  Check, 
  Send, 
  MessageSquare, 
  Sparkles,
  MapPin
} from 'lucide-react';

export default function ShareModal({ combo, people, budget, onClose }) {
  const [copied, setCopied] = useState(false);

  const itemsFormatted = combo.items
    ?.map(i => `• ${i.quantity}x ${i.name} (₹${i.subtotal})`)
    .join('\n');

  const shareText = `FoodFind — ${combo.restaurantName} (${combo.area || 'Hyderabad'})
${combo.restaurantRating}★ • ${combo.distanceKm} km away

Items:
${itemsFormatted}

Total: ₹${combo.totalPrice} (₹${combo.pricePerPerson}/head for ${people})
${typeof window !== "undefined" ? window.location.origin : ""}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsApp = () => {
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`, '_blank');
  };

  return (
    <div className="modal-overlay animate-fade-in" onClick={onClose}>
      <div className="share-modal-content" onClick={e => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose}>
          <X size={20} />
        </button>

        <div className="share-header">
          <div className="share-icon-box">
            <Share2 size={24} className="text-primary" />
          </div>
          <div>
            <h2>Share Plan</h2>
          </div>
        </div>

        {/* WhatsApp Message Preview Bubble */}
        <div className="whatsapp-preview-bubble">
          <div className="bubble-header">
            <MessageSquare size={14} className="text-emerald" />
            <span>WhatsApp Message Preview</span>
          </div>
          <pre className="bubble-content">{shareText}</pre>
        </div>

        {/* Share Action Buttons */}
        <div className="share-actions-row">
          <button
            type="button"
            className="btn-primary btn-lg btn-whatsapp"
            onClick={handleWhatsApp}
          >
            <Send size={18} />
            <span>Share on WhatsApp</span>
          </button>

          <button
            type="button"
            className="btn-secondary btn-lg"
            onClick={handleCopy}
          >
            {copied ? <Check size={18} className="text-success" /> : <Copy size={18} />}
            <span>{copied ? "Copied!" : "Copy Text"}</span>
          </button>
        </div>

        <button
          type="button"
          className="btn-secondary modal-back-btn"
          onClick={onClose}
          style={{ width: '100%', marginTop: '0.75rem', justifyContent: 'center' }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
