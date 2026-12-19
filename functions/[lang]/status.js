import { handleStatusRequest } from '../_lib/status.js';

export function onRequestGet(context) {
  return handleStatusRequest(context);
}
