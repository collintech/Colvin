# Import saved Vincario summaries into staging

In a local editor, create one JSON array containing the four summaries. Copy the six fields from
each offline replay summary and add the matching full `vin` from its original response. Use
`null` or omit unavailable fields. Make and model are required. Model year must be a number if
present; engine displacement must be a string as printed by the replay tool.

Keep the manifest local until pasting it into your private Railway SSH session. Paste the array
without blank lines inside it, then press Enter on a blank line to submit it. Do not include the
full API response, API credentials, or signed URLs.

1. In a fresh Railway SSH session on **staging → api-gateway**:

   ```bash
   cd /app/apps/api-gateway
   node scripts/import-staging-vincario.mjs
   ```

   Paste the manifest and submit it. Review the masked VIN suffixes, proposed changes, and
   conflicts. A conflict skips the whole vehicle; omitted data leaves existing values in place.
   The preview does not write to PostgreSQL or Redis.

2. To apply the preview, copy the printed preview token and run:

   ```bash
   node scripts/import-staging-vincario.mjs --apply PASTE_PREVIEW_TOKEN_HERE
   ```

   Paste the same manifest again. If it changed or an applicable saved value changed, the
   command refuses to commit. For a subset, remove the other entries locally and preview again.

3. Check the `changed` and `cacheFailures` counts and open the reports in staging. If
   `cacheFailures` is nonzero, the database changes have already committed; preview again before
   retrying cache cleanup. No history records are edited and no provider calls are made.
