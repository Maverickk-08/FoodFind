import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminPage from '../components/AdminPage.jsx';
import MenuScannerModal from '../components/MenuScannerModal.jsx';

const MOCK_RESTAURANTS = [
  {
    id: 1,
    name: 'Spice Villa',
    cuisine: 'Biryani, Andhra',
    address: 'Road 1, KPHB',
    area: 'KPHB Colony',
    latitude: 17.4933,
    longitude: 78.3914,
    rating: 4.4,
    reviewCount: 250,
    priceRange: '₹₹',
    isTrending: true,
    isHiddenGem: false,
    menuItems: [
      {
        id: 101,
        name: 'Chicken Dum Biryani',
        description: 'Aromatic rice',
        price: 260,
        foodType: 'NON_VEG',
        category: 'MAIN',
        spiceLevel: 'SPICY',
        servingCapacity: 1.5,
        isPopular: true,
        isSignature: true,
        tags: 'Biryani',
        imageUrl: ''
      }
    ]
  }
];

function createFetchMock(overrides = {}) {
  return vi.fn(async (url, options = {}) => {
    const path = String(url);
    if (overrides[path]) {
      return overrides[path](url, options);
    }
    if (path.endsWith('/api/admin/verify')) {
      return { ok: true, json: async () => ({ valid: true }) };
    }
    if (path.endsWith('/api/admin/restaurants') && (!options.method || options.method === 'GET')) {
      return { ok: true, json: async () => MOCK_RESTAURANTS };
    }
    if (path.endsWith('/api/admin/analytics/stats')) {
      return {
        ok: true,
        json: async () => ({
          totalPageViews: 12,
          totalUniqueSessions: 5,
          totalSearches: 8,
          totalComboTweaks: 2,
          totalBillSplits: 1,
          topAreas: [],
          recentActivity: []
        })
      };
    }
    return { ok: true, json: async () => ({ success: true }) };
  });
}

describe('AdminPage & MenuScannerModal input behavior', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('foodfind_admin_token', 'test-token-123');
    global.fetch = createFetchMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows clearing dish price and typing a new price without sticking at 0', async () => {
    const user = userEvent.setup();
    const postCalls = [];
    global.fetch = createFetchMock({
      '/api/admin/restaurants/1/menu': async (_url, opts) => {
        postCalls.push(JSON.parse(opts.body));
        return { ok: true, json: async () => ({ id: 999 }) };
      }
    });

    render(<AdminPage onExitToCustomerApp={vi.fn()} onDataChanged={vi.fn()} />);

    const menuTab = await screen.findByRole('button', { name: /Menu Dishes/i });
    await user.click(menuTab);

    await user.click(screen.getByRole('button', { name: /Add New Dish/i }));

    const nameInput = screen.getByLabelText(/Dish Name/i);
    const priceInput = screen.getByLabelText(/Price \(₹\)/i);
    const servingInput = screen.getByLabelText(/Serving Capacity/i);

    await user.type(nameInput, 'Mutton Fry');

    // Clear price completely — must stay empty, not revert to 0
    await user.clear(priceInput);
    expect(priceInput).toHaveValue(null);

    // Type 345 — must equal 345, not 0345
    await user.type(priceInput, '345');
    expect(priceInput).toHaveValue(345);

    // Clear serving capacity and type 0.5
    await user.clear(servingInput);
    expect(servingInput).toHaveValue(null);
    await user.type(servingInput, '0.5');
    expect(servingInput).toHaveValue(0.5);

    await user.click(screen.getByRole('button', { name: /^Add Dish$/i }));

    await waitFor(() => {
      expect(postCalls).toHaveLength(1);
    });
    expect(postCalls[0].name).toBe('Mutton Fry');
    expect(postCalls[0].price).toBe(345);
    expect(postCalls[0].servingCapacity).toBe(0.5);
  });

  it('rejects dish submission when price is cleared or less than 1', async () => {
    const user = userEvent.setup();
    render(<AdminPage onExitToCustomerApp={vi.fn()} onDataChanged={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: /Menu Dishes/i }));
    await user.click(screen.getByRole('button', { name: /Add New Dish/i }));

    await user.type(screen.getByLabelText(/Dish Name/i), 'Free Dish');
    const priceInput = screen.getByLabelText(/Price \(₹\)/i);
    await user.clear(priceInput);
    await user.type(priceInput, '0');

    await user.click(screen.getByRole('button', { name: /^Add Dish$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/at least ₹1/i);
  });

  it('allows clearing and re-typing restaurant latitude, longitude, and rating cleanly', async () => {
    const user = userEvent.setup();
    const createdRestaurants = [];
    global.fetch = createFetchMock({
      '/api/admin/restaurants': async (_url, opts) => {
        if (opts.method === 'POST') {
          const body = JSON.parse(opts.body);
          createdRestaurants.push(body);
          return { ok: true, json: async () => ({ id: 2, ...body }) };
        }
        return { ok: true, json: async () => MOCK_RESTAURANTS };
      }
    });

    render(<AdminPage onExitToCustomerApp={vi.fn()} onDataChanged={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: /Restaurants \(1\)/i }));
    await user.click(screen.getByRole('button', { name: /Add New Restaurant/i }));

    await user.type(screen.getByPlaceholderText(/e\.g\. Mandi 36/i), 'Biryani House');
    await user.type(screen.getByPlaceholderText(/e\.g\. Arabian, Mandi/i), 'Hyderabadi, Biryani');
    await user.type(screen.getByPlaceholderText(/e\.g\. Metro Pillar 12/i), 'Main Road, Gowlidoddi');

    const latInput = screen.getByLabelText(/Latitude \(GPS\)/i);
    const lngInput = screen.getByLabelText(/Longitude \(GPS\)/i);
    const ratingInput = screen.getByLabelText(/Rating \(1\.0 - 5\.0\)/i);

    await user.clear(latInput);
    expect(latInput).toHaveValue(null);
    await user.type(latInput, '17.4483');
    expect(latInput).toHaveValue(17.4483);

    await user.clear(lngInput);
    expect(lngInput).toHaveValue(null);
    await user.type(lngInput, '78.3915');
    expect(lngInput).toHaveValue(78.3915);

    await user.clear(ratingInput);
    expect(ratingInput).toHaveValue(null);
    await user.type(ratingInput, '4.7');
    expect(ratingInput).toHaveValue(4.7);

    await user.click(screen.getByRole('button', { name: /Create Restaurant/i }));

    await waitFor(() => {
      expect(createdRestaurants).toHaveLength(1);
    });
    expect(createdRestaurants[0]).toMatchObject({
      name: 'Biryani House',
      latitude: 17.4483,
      longitude: 78.3915,
      rating: 4.7
    });
  });

  it('fixes MenuScannerModal staging price editing, EGGETARIAN type, and AdminPage post-import refresh', async () => {
    const user = userEvent.setup();
    const bulkPayloads = [];

    global.fetch = createFetchMock({
      '/api/admin/importer/smart-paste': async () => ({
        ok: true,
        json: async () => ({
          success: true,
          items: [
            {
              name: 'Egg Fried Rice',
              price: 160,
              foodType: 'EGG',
              category: 'MAIN',
              servingCapacity: 1.0,
              spiceLevel: 'MEDIUM'
            }
          ]
        })
      }),
      '/api/admin/restaurants/1/menu-items/bulk': async (_url, opts) => {
        bulkPayloads.push(JSON.parse(opts.body));
        return { ok: true, json: async () => ({ success: true, count: 1 }) };
      }
    });

    const onDataChanged = vi.fn();
    render(<AdminPage onExitToCustomerApp={vi.fn()} onDataChanged={onDataChanged} />);

    await user.click(await screen.findByRole('button', { name: /Menu Dishes/i }));
    await user.click(screen.getByRole('button', { name: /Smart Menu Onboarder/i }));

    await user.click(screen.getByRole('button', { name: /Smart Text Paste/i }));
    await user.type(screen.getByPlaceholderText(/Paste full menu text/i), 'Egg Fried Rice - 160');
    await user.click(screen.getByRole('button', { name: /Parse Dishes & Prices/i }));

    const priceInput = await screen.findByLabelText(/Price for Egg Fried Rice/i);
    await user.clear(priceInput);
    expect(priceInput).toHaveValue(null);
    await user.type(priceInput, '195');
    expect(priceInput).toHaveValue(195);

    await user.click(screen.getByRole('button', { name: /Confirm & Bulk Import/i }));

    await waitFor(() => {
      expect(bulkPayloads).toHaveLength(1);
    });
    expect(bulkPayloads[0][0].price).toBe(195);
    expect(bulkPayloads[0][0].foodType).toBe('EGGETARIAN');

    // Verify AdminPage refreshes cleanly (previously crashed calling fetchDashboardData)
    await waitFor(() => {
      expect(onDataChanged).toHaveBeenCalled();
    }, { timeout: 2500 });
  });

  it('MenuScannerModal inline new-restaurant form includes editable latitude and longitude', async () => {
    const user = userEvent.setup();
    const createdRestPayloads = [];
    const bulkPayloads = [];

    global.fetch = vi.fn(async (url, opts) => {
      if (String(url).endsWith('/api/admin/importer/smart-paste')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            items: [{ name: 'Chicken Biryani', price: 240, foodType: 'NON_VEG', category: 'MAIN', servingCapacity: 1.5, spiceLevel: 'SPICY' }]
          })
        };
      }
      if (String(url).endsWith('/api/admin/restaurants')) {
        const body = JSON.parse(opts.body);
        createdRestPayloads.push(body);
        return { ok: true, json: async () => ({ id: 42, ...body }) };
      }
      if (String(url).endsWith('/api/admin/restaurants/42/menu-items/bulk')) {
        bulkPayloads.push(JSON.parse(opts.body));
        return { ok: true, json: async () => ({ success: true, count: 1 }) };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(
      <MenuScannerModal
        restaurants={MOCK_RESTAURANTS}
        selectedRestaurantId={1}
        onClose={vi.fn()}
        onMenuImported={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: /Smart Text Paste/i }));
    await user.type(screen.getByPlaceholderText(/Paste full menu text/i), 'Chicken Biryani - 240');
    await user.click(screen.getByRole('button', { name: /Parse Dishes & Prices/i }));
    await screen.findByDisplayValue('Chicken Biryani');

    const targetSelect = document.querySelector('.staging-rest-select');
    await user.selectOptions(targetSelect, 'NEW');

    await user.type(screen.getByPlaceholderText(/e\.g\. Raju Gaari Dhaba/i), 'Coastal Kitchen');

    const newRestCard = screen.getByPlaceholderText(/e\.g\. Raju Gaari Dhaba/i).closest('.new-rest-inline-card');
    const numberInputs = within(newRestCard).getAllByRole('spinbutton');
    const latInput = numberInputs[0];
    const lngInput = numberInputs[1];

    await user.clear(latInput);
    await user.type(latInput, '17.7126');
    await user.clear(lngInput);
    await user.type(lngInput, '83.3006');

    await user.click(screen.getByRole('button', { name: /Confirm & Bulk Import/i }));

    await waitFor(() => {
      expect(createdRestPayloads).toHaveLength(1);
    });
    expect(createdRestPayloads[0].latitude).toBe(17.7126);
    expect(createdRestPayloads[0].longitude).toBe(83.3006);
    expect(bulkPayloads).toHaveLength(1);
  });
});
