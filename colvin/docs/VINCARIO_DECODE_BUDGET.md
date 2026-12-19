# Live VIN decode budget

Before enabling a live VIN provider, apply migration 010 and configure
`VIN_DECODE_TOTAL_CAP` on every API gateway replica with the same value. Keep
the decoder private to the gateway and route application lookups through the
gateway. The cap does not cover direct provider calls or the separate stolen-check service.

The cap is cumulative across restarts and replicas. Once reached, new lookups
return a temporary-unavailability message. Saved vehicle data still bypasses the
decoder. Reservations count attempts even if a request fails or the decoder
returns a local fallback. A failed budget query does not call the decoder.

Use `0` to stop new decoder calls through the gateway. The variable is optional
for compatibility with local-only deployments; it must be explicitly set for
live deployments. Set it to the total cumulative attempts you intend to allow;
to release more credits later, increase the cap by the new allocation. No
automatic reset assumes that the provider has replenished credits.
