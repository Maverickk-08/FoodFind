/**
 * Shared helpers for controlled numeric inputs and form validation.
 * Keeps raw user input editable while typing (allowing empty strings and
 * partial decimals like "0.") and converts/validates cleanly on blur or submit.
 */

/**
 * Parses a numeric input value into a finite number, or null if empty/invalid.
 * @param {string|number|null|undefined} value
 * @returns {number|null}
 */
export function parseNumericValue(value) {
  if (value === '' || value === null || value === undefined) return null;
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizes a numeric input on blur when a fallback or clamp is desired.
 * Leaves empty strings untouched unless `fallback` is provided.
 * @param {string|number} value
 * @param {{ min?: number, max?: number, fallback?: number|string }} [options]
 * @returns {number|string}
 */
export function normalizeNumericOnBlur(value, { min, max, fallback = '' } = {}) {
  const num = parseNumericValue(value);
  if (num === null) return fallback;
  let clamped = num;
  if (min !== undefined && clamped < min) clamped = min;
  if (max !== undefined && clamped > max) clamped = max;
  return clamped;
}

/**
 * Validates and converts restaurant form fields before submission.
 * @param {object} form
 * @returns {{ valid: boolean, error?: string, payload?: object }}
 */
export function validateRestaurantForm(form) {
  const name = (form.name || '').trim();
  const cuisine = (form.cuisine || '').trim();
  const address = (form.address || '').trim();
  if (!name) return { valid: false, error: 'Restaurant name is required.' };
  if (!cuisine) return { valid: false, error: 'Cuisine is required.' };
  if (!address) return { valid: false, error: 'Street address is required.' };

  const latitude = parseNumericValue(form.latitude);
  const longitude = parseNumericValue(form.longitude);
  const rating = parseNumericValue(form.rating);

  if (latitude === null || latitude < -90 || latitude > 90) {
    return { valid: false, error: 'Latitude must be a valid number between -90 and 90.' };
  }
  if (longitude === null || longitude < -180 || longitude > 180) {
    return { valid: false, error: 'Longitude must be a valid number between -180 and 180.' };
  }
  if (rating === null || rating < 1 || rating > 5) {
    return { valid: false, error: 'Rating must be between 1.0 and 5.0.' };
  }

  return {
    valid: true,
    payload: {
      ...form,
      name,
      cuisine,
      address,
      latitude,
      longitude,
      rating,
    },
  };
}

/**
 * Validates and converts dish form fields before submission.
 * @param {object} form
 * @returns {{ valid: boolean, error?: string, payload?: object }}
 */
export function validateDishForm(form) {
  const name = (form.name || '').trim();
  if (!name) return { valid: false, error: 'Dish name is required.' };

  const price = parseNumericValue(form.price);
  if (price === null || price < 1) {
    return { valid: false, error: 'Price must be at least ₹1.' };
  }

  const servingCapacity = parseNumericValue(form.servingCapacity);
  if (servingCapacity === null || servingCapacity < 0.1 || servingCapacity > 10) {
    return { valid: false, error: 'Serving capacity must be between 0.1 and 10.0 people.' };
  }

  const foodType = form.foodType === 'EGG' ? 'EGGETARIAN' : (form.foodType || 'NON_VEG');

  return {
    valid: true,
    payload: {
      ...form,
      name,
      price,
      servingCapacity,
      foodType,
    },
  };
}
