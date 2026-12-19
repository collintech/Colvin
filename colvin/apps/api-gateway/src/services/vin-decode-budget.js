import { AppError } from '../errors/AppError.js';

export function withDecodeBudget(decode, query, cap) {
  if (cap === undefined) return decode;

  return async (vin) => {
    let reservation;
    try {
      reservation = await query(
        'UPDATE vin_decode_budget SET attempts = attempts + 1 WHERE singleton AND attempts < $1 RETURNING attempts',
        [cap],
      );
    } catch {
      throw new AppError(
        503,
        'VIN_LIVE_DECODE_UNAVAILABLE',
        'Live VIN decoding is temporarily unavailable.',
      );
    }
    if (reservation.rowCount !== 1) {
      throw new AppError(
        503,
        'VIN_LIVE_DECODE_UNAVAILABLE',
        'Live VIN decoding is temporarily unavailable.',
      );
    }

    return decode(vin);
  };
}
