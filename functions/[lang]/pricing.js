import { handlePricingRequest } from '../_lib/pricing.js';

export function onRequestGet(context) {
  return handlePricingRequest(context);
}
