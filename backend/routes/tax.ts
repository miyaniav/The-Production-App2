import { Router } from 'express';
import {
  lookupJurisdictionalTaxByZip,
  normalizeZipInput,
  TaxJurisdictionResult,
} from '../../src/utils/jurisdictionalTax.ts';
import { requireAuth } from '../middleware/auth.ts';

export const taxRouter = Router();

taxRouter.use(requireAuth);

taxRouter.get('/lookup', async (req, res) => {
  try {
    const rawZip = String(req.query.zip || '');
    const zip = normalizeZipInput(rawZip);

    if (!/^\d{5}$/.test(zip)) {
      return res.status(400).json({
        error: 'Enter a valid 5-digit US ZIP code (e.g. 94103).',
      });
    }

    const baseline = lookupJurisdictionalTaxByZip(zip);
    if (!baseline) {
      return res.status(404).json({
        error: `No tax jurisdiction found for ZIP code ${zip}.`,
      });
    }

    let enriched: TaxJurisdictionResult = baseline;

    // Optional live city/state verification via Zippopotam public USPS directory (with strict 1.2s timeout)
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1200);
      const resp = await fetch(`https://api.zippopotam.us/us/${zip}`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (resp.ok) {
        const data: any = await resp.json();
        const place = Array.isArray(data?.places) ? data.places[0] : null;
        if (place) {
          const placeCity = String(place['place name'] || '').trim();
          const placeState = String(place['state abbreviation'] || '').trim();
          if (placeCity && placeState && baseline.source !== 'exact-venue-zip') {
            enriched = {
              ...baseline,
              city: placeCity,
              stateCode: placeState,
              stateName: String(place.state || baseline.stateName),
            };
          }
        }
      }
    } catch {
      // Deterministic baseline remains authoritative if external USPS lookup times out or is unreachable
    }

    return res.json({ jurisdiction: enriched });
  } catch (err: any) {
    console.error('Jurisdictional tax lookup error:', err?.message || err);
    return res.status(500).json({
      error: 'Unable to calculate jurisdictional sales tax rate.',
    });
  }
});
