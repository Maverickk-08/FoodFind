# FoodFind — Complete Functional & Input Validation Test Cases

This guide documents **both**:
1. **Manual QA Test Cases** you can follow step-by-step on your live deployed website (or local build) to verify every feature and input field.
2. **Automated Test Suites** included in the codebase to verify inputs and API rules programmatically.

---

## 1. Automated Test Suites in Code

### Frontend Automated Tests (`frontend/src/test/`)
- **`frontend/src/test/adminInputs.test.jsx`** — Verifies all Admin Portal & Menu Scanner numeric/form inputs:
  - Dish Price & Serving Capacity can be cleared completely without snapping back to `0` or `1`, accept decimals (`0.5`), and reject `< ₹1`.
  - Restaurant Latitude, Longitude, and Rating can be cleared and re-typed cleanly (`17.4483`, `78.3915`, `4.7`).
  - Menu Scanner staging table inline Price & Serves inputs edit cleanly without `0`-locking, map `EGG` → `EGGETARIAN`, include editable Latitude/Longitude when creating a new restaurant, and refresh the Admin dashboard cleanly after bulk import.
- **`frontend/src/test/customerFlows.test.jsx`** — Verifies all customer-facing inputs & interactive flows:
  - `DecisionWizard`: Clearing and re-typing Budget, Total vs Per-Person calculation, Group Size stepper boundaries (`1`–`12`), adding/removing Avoid-dish tags.
  - `BillSplitterModal`: Equal & Veg/Non-Veg math and live UPI ID updates to the QR URI.
  - `ComboCustomizerModal`: Live total/savings recalculation when adding/updating dishes.
  - `DecisionRoomModal`: Voter name required check and 1-vote-per-person enforcement.
  - `LocationPromptModal`: Neighborhood search filtering and hub selection.

**Run frontend tests:**
```bash
cd frontend
npm test        # (on Windows PowerShell if npm.ps1 is blocked, use: npm.cmd test)
```

### Backend Automated Tests (`backend/src/test/java/com/foodfind/`)
- **`AdminServiceTest.java`**: Admin login/BCrypt verification/8-hour token & logout, saving restaurant latitude/longitude, single & bulk menu item persistence (`EGGETARIAN`), and Smart Text Paste parsing.
- **`ControllerValidationTest.java`**: `401 Unauthorized` without valid `X-Admin-Token`, authenticated restaurant/dish `POST` payloads, and `400 Bad Request` on invalid recommendation inputs (`budget < 50` or `people < 1`).
- **`FoodCombinationEngineTest.java`**, **`QueryParserServiceTest.java`**, **`HaversineUtilTest.java`**: Existing core algorithm, NLP, and distance math tests.

**Run backend tests (requires JDK 21 & Maven):**
```bash
cd backend
mvn test
```

---

## 2. Manual Functional Test Cases (End-to-End Checklist)

### A. Admin Authentication & Dashboard
| ID | Scenario | Steps & Input | Expected Result |
|---|---|---|---|
| **ADM-01** | Wrong admin credentials | Open `/admin` → Enter wrong password → Click **Sign In** | Stays on login screen; shows `"Invalid username or password."` |
| **ADM-02** | Valid admin login & persistence | Enter valid admin username & password → **Sign In** → Refresh page (`F5`) | Dashboard opens (`Overview & Analytics` visible); remains signed in after refresh |
| **ADM-03** | Analytics & Backend status | View KPI cards + click top-right **Refresh** icon | Counts load cleanly without console/network errors; sidebar shows **Backend Live** |
| **ADM-04** | Sign out | Click **Sign Out** (top-right red button) → Refresh page | Returns to login screen; old session token is invalidated |

### B. Admin Restaurant Management (Coordinates & Validation)
| ID | Scenario | Steps & Input | Expected Result |
|---|---|---|---|
| **REST-01** | Add restaurant with Google Maps coordinates | **Restaurants → Add New Restaurant** → Enter Name, Cuisine, Address → Clear **Latitude** (`""`) and type `17.4483` → Clear **Longitude** (`""`) and type `78.3915` → **Create Restaurant** | Input boxes stay empty while cleared (no stuck `0`); restaurant saves and keeps `17.4483, 78.3915` after page refresh |
| **REST-02** | Area Hub auto-fill | Select `Siripuram` or `KPHB Colony` in **Area Hub** dropdown | Latitude & Longitude automatically update to that hub's coordinates |
| **REST-03** | Invalid coordinates / rating rejected | Clear Latitude or enter `120` (outside `-90..90`) or Rating `7` → Submit | Form blocks submission with a clear validation message |
| **REST-04** | Edit & Delete restaurant | Click Edit icon → change Name/Rating → Save; later click Trash icon → Confirm | Changes persist across refresh; deleted restaurant and its dishes are removed |

### C. Admin Menu Item Inputs (Manual + Bulk Scanner)
| ID | Scenario | Steps & Input | Expected Result |
|---|---|---|---|
| **MENU-01** | Dish Price clear & re-type (regression check) | **Manage Menu → Add New Dish** → Clear **Price (₹)** completely → Type `280` | Box clears cleanly (does **not** snap back to `0` or produce `0280`); saves `₹280` |
| **MENU-02** | Serving Capacity decimal input | Clear **Serving Capacity** → Type `0.5` (or `1.5`) → Save | Accepts decimals cleanly without snapping back to `1`; displays `Feeds ~0.5 people` |
| **MENU-03** | Invalid dish price (`0` or empty) | Clear Price or enter `0` → Submit | Blocked with `"Price must be at least ₹1"` (or browser min validation) |
| **MENU-04** | Smart Text Paste bulk menu import | **Scan Menu / URL → Smart Text Paste** → Paste:<br>`Chicken Dum Biryani - 280`<br>`Egg Fried Rice - 160`<br>`Irani Chai - 30` → Click **Parse** | Extracts all 3 items; `Egg Fried Rice` defaults to `EGGETARIAN` |
| **MENU-05** | Staging table inline price/serves edit | In staging table, clear Price of an item → type `195` → Click **Confirm & Bulk Import** | Price edits cleanly without `0`-locking; saves all items; Admin dish list auto-refreshes immediately |
| **MENU-06** | Inline new restaurant in Scanner | In Scanner dropdown choose **+ Create New Restaurant** | Shows Name, Cuisine, Area, **Latitude**, and **Longitude** fields; validates & saves coordinates |

### D. Customer Discovery, Location & Filters
| ID | Scenario | Steps & Input | Expected Result |
|---|---|---|---|
| **CUST-01** | Location selection & search | Click location pill → Search `"Gowlidoddy"` → Select hub | Location updates to `Gowlidoddy`; recommendations reload for nearby restaurants |
| **CUST-02** | Live GPS reverse-geocoding | Click **Use Live GPS** (grant browser permission) | Detects coordinates and resolves nearest neighborhood/area |
| **CUST-03** | Budget clear & Per-Person toggle | Clear **Budget** (`""`) → Type `1200` → Toggle **Total / Per Person** | Displays `₹400/head` for 3 people in Total mode, or `Total ₹3600` in Per-Person mode |
| **CUST-04** | Submit with blank budget | Clear **Budget** (`""`) and immediately click **Find Food Combos** | Safely clamps budget to `₹50` minimum instead of sending invalid empty budget |
| **CUST-05** | Group size & radius limits | Click `-` down to `1`, `+` up to `12`; drag **Radius** slider from `1` to `10` km | `-` disables at `1`, `+` disables at `12`; expanding radius reveals newly added distant restaurants |
| **CUST-06** | Dietary, Spice & Avoid filters | Select `Veg`, `Hot`, add Exclude Dish `Biryani` | Results contain only Veg items, prefer spicy dishes, and exclude any dish containing `"biryani"` |
| **CUST-07** | Verify Admin-added restaurant appears | Set location near your newly added restaurant, set matching budget & diet → **Find Food Combos** | Newly added restaurant appears with accurate distance in km, its menu items, and a working Google Maps link |

### E. Interactive Group Tools (Customizer, Splitter, Voting, Favorites)
| ID | Scenario | Steps & Input | Expected Result |
|---|---|---|---|
| **INT-01** | Combo Customizer live math | Click **Tweak** on a combo → Increment/decrement quantities or add a dish → **Save Custom Combo** | Total Bill, Savings/Over-budget indicator, and Serving adequacy update live; saved custom combo appears at top of list |
| **INT-02** | Bill Splitter & UPI QR | Click **Split Bill** → Check Equal split → Switch to **Veg vs Non-Veg** → Change **Receiver UPI ID** to `name@okaxis` | Veg and Non-Veg per-person totals calculate accurately; QR code and WhatsApp/Copy UPI link update with `pa=name%40okaxis` |
| **INT-03** | Group Decision Room 1-vote rule | Open **Group Room** → Click `+1 Vote` with blank name → Enter `Rahul` and vote → Try voting again as `rahul` | Blank name prompts for name; first vote increments count; duplicate vote by `rahul` is blocked with notice |
| **INT-04** | Roulette Tie-Breaker Wheel | Click **Spin Wheel** in Group Room | Spins and highlights a winning combo |
| **INT-05** | Favorites persistence | Heart/save a combo → Open **Saved** drawer → Refresh page | Saved combo remains in drawer; removing it deletes it from saved list |
