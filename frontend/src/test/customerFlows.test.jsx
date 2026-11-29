import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DecisionWizard from '../components/DecisionWizard.jsx';
import BillSplitterModal from '../components/BillSplitterModal.jsx';
import ComboCustomizerModal from '../components/ComboCustomizerModal.jsx';
import DecisionRoomModal from '../components/DecisionRoomModal.jsx';
import LocationPromptModal from '../components/LocationPromptModal.jsx';
import QRCode from 'qrcode';

const HUBS = [
  { id: 1, name: 'KPHB Colony', latitude: 17.4933, longitude: 78.3914 },
  { id: 2, name: 'Madhapur', latitude: 17.4483, longitude: 78.3915 },
];

function WizardHarness({ onSubmit }) {
  const [params, setParams] = useState({
    people: 3,
    budget: 800,
    isPerPersonBudget: false,
    latitude: 17.4933,
    longitude: 78.3914,
    targetLocationName: 'KPHB Colony',
    radiusKm: 3.0,
    foodType: 'NON_VEG',
    spiceLevel: null,
    cuisines: [],
    categories: [],
    avoidItems: [],
    mode: 'BEST_OVERALL',
  });

  return (
    <DecisionWizard
      params={params}
      setParams={setParams}
      locationHubs={HUBS}
      onFetchRecommendations={() => onSubmit(params)}
      loading={false}
    />
  );
}

const SAMPLE_COMBO = {
  id: 'combo-1',
  restaurantId: 10,
  restaurantName: 'Paradise Hub',
  totalPrice: 700,
  items: [
    { id: 1, name: 'Paneer Tikka', quantity: 1, pricePerUnit: 200, foodType: 'VEG', servingCapacity: 1.0 },
    { id: 2, name: 'Chicken Biryani', quantity: 2, pricePerUnit: 250, foodType: 'NON_VEG', servingCapacity: 1.5 },
  ],
};

describe('Customer-facing inputs and interactive workflows', () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = vi.fn(async (url) => {
      if (String(url).includes('/api/restaurants/10')) {
        return {
          ok: true,
          json: async () => ({
            id: 10,
            menuItems: [
              { id: 1, name: 'Paneer Tikka', price: 200, foodType: 'VEG', category: 'STARTER', servingCapacity: 1.0 },
              { id: 2, name: 'Chicken Biryani', price: 250, foodType: 'NON_VEG', category: 'MAIN', servingCapacity: 1.5 },
              { id: 3, name: 'Irani Chai', price: 30, foodType: 'VEG', category: 'BEVERAGE', servingCapacity: 0.25 },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true }) };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('DecisionWizard allows clearing budget, toggling per-person, adjusting people, and adding/removing avoid tags', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<WizardHarness onSubmit={onSubmit} />);

    const budgetInput = document.getElementById('budget-input-field');
    await user.clear(budgetInput);
    expect(budgetInput).toHaveValue(null);

    await user.type(budgetInput, '1200');
    expect(budgetInput).toHaveValue(1200);
    expect(screen.getByText('₹400/head')).toBeInTheDocument();

    // Toggle to Per Person
    await user.click(screen.getByRole('button', { name: /Total/i }));
    expect(screen.getByText('Total ₹3600')).toBeInTheDocument();

    // Increase group size from 3 to 4
    await user.click(screen.getByRole('button', { name: '+' }));
    expect(screen.getByText('4 People')).toBeInTheDocument();
    expect(screen.getByText('Total ₹4800')).toBeInTheDocument();

    // Open advanced options and add an avoid tag
    await user.click(screen.getByRole('button', { name: /Cuisines & Exclusions/i }));
    const avoidInput = document.getElementById('avoid-item-input');
    await user.type(avoidInput, 'Biryani{enter}');
    expect(screen.getByText('No biryani')).toBeInTheDocument();

    // Remove avoid tag
    await user.click(screen.getByRole('button', { name: '×' }));
    expect(screen.queryByText('No biryani')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Find Food Combos/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      people: 4,
      budget: 1200,
      isPerPersonBudget: true,
    }));
  });

  it('BillSplitterModal calculates equal & dietary splits and updates UPI QR URI from receiver input', async () => {
    const user = userEvent.setup();
    render(<BillSplitterModal combo={SAMPLE_COMBO} people={3} onClose={vi.fn()} />);

    // Equal split: 700 / 3 = 233
    expect(screen.getByText('233')).toBeInTheDocument();

    // Switch to Veg vs Non-Veg split
    await user.click(screen.getByRole('button', { name: /Veg vs Non-Veg/i }));
    // 1 Veg + 2 Non-Veg: Veg pays 200/3 = 67, Non-Veg pays 67 + 500/2 = 317
    expect(screen.getByText('₹67')).toBeInTheDocument();
    expect(screen.getByText('₹317')).toBeInTheDocument();

    // Update UPI ID input
    const upiInput = screen.getByLabelText(/Receiver UPI ID/i);
    await user.clear(upiInput);
    await user.type(upiInput, 'rahul@okaxis');

    await waitFor(() => {
      const lastCall = QRCode.toCanvas.mock.calls.at(-1);
      expect(lastCall[1]).toContain('pa=rahul%40okaxis');
    });
  });

  it('ComboCustomizerModal updates total bill, savings, and adds menu items live', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <ComboCustomizerModal
        combo={SAMPLE_COMBO}
        budget={800}
        people={3}
        onClose={vi.fn()}
        onSaveCustomCombo={onSave}
        onVoteCombo={vi.fn()}
      />
    );

    expect(screen.getByText((_, el) => el.tagName === 'SPAN' && el.textContent === '₹700')).toBeInTheDocument();
    expect(screen.getByText('₹100 Saved')).toBeInTheDocument();

    // Wait for menu fetch and add Irani Chai (+₹30)
    const addButtons = await screen.findAllByRole('button', { name: /Add/i });
    const chaiAddBtn = addButtons.find(btn => btn.closest('.available-dish-card')?.textContent.includes('Irani Chai'));
    await user.click(chaiAddBtn);

    expect(screen.getByText((_, el) => el.tagName === 'SPAN' && el.textContent === '₹730')).toBeInTheDocument();
    expect(screen.getByText('₹70 Saved')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Apply Combo/i }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      totalPrice: 730,
      budgetRemaining: 70,
      matchTag: 'Custom Tweak',
    }));
  });

  it('DecisionRoomModal enforces entering voter name and 1 vote per person', async () => {
    const user = userEvent.setup();
    function RoomHarness() {
      const [voted, setVoted] = useState([]);
      return (
        <DecisionRoomModal
          combinations={[SAMPLE_COMBO]}
          votedCombos={voted}
          setVotedCombos={setVoted}
          onClose={vi.fn()}
          people={3}
        />
      );
    }

    render(<RoomHarness />);

    const voteBtn = screen.getByRole('button', { name: /Vote \+1/i });
    // Vote button is disabled until voter enters a name
    expect(voteBtn).toBeDisabled();

    // Enter name and cast vote
    const voterInput = screen.getByLabelText(/Who is voting right now/i);
    await user.type(voterInput, 'Rahul');
    expect(voteBtn).toBeEnabled();
    await user.click(voteBtn);
    expect(document.querySelector('.vote-num').textContent).toBe('1');

    // Same user cannot vote twice (even with different case)
    await user.clear(voterInput);
    await user.type(voterInput, 'rahul');
    expect(screen.getByText(/already voted/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Vote \+1/i }));
    expect(document.querySelector('.vote-num').textContent).toBe('1');
  });

  it('LocationPromptModal filters neighborhood hubs by search input and selects location', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <LocationPromptModal
        currentLocationName="KPHB Colony"
        onSelectLocation={onSelect}
        onClose={onClose}
      />
    );

    const searchInput = screen.getByPlaceholderText(/Search neighborhood/i);
    await user.type(searchInput, 'Gowlidoddy');

    expect(screen.getByText('Gowlidoddy')).toBeInTheDocument();
    expect(screen.queryByText('Jubilee Hills')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Gowlidoddy/i }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Gowlidoddy',
      latitude: 17.4292,
      longitude: 78.3378,
    }));
    expect(onClose).toHaveBeenCalled();
  });
});
