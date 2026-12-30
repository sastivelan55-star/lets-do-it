# Orbit event workspace

## Using the workspace

Open an event to see Overview, Submissions, Team, Event kit and Outcome. The event menu opens the full editor. Direct links include the event ID and section. The recipient still needs access to the same account. The project name opens Projects.

Start a round under Submissions or review suggested requirements from the capture fields. Save each form before changing sections. Attach documents to requirements or pick private Vault records. A replacement appends a version. Restoring or marking a version final selects it for the next submission. Use the separate confirmation form to save the receipt details before recording a manual submission. This records the currently saved details and file references only. External portals are never submitted automatically.

Use Event kit to select versions for offline access. Device storage may be cleared or evicted by the browser. ZIP downloads are ordinary unencrypted files. Protect them like other copies of private documents.

## Storage and configuration

- The existing public.orbit_events row stores the workspace as nested JSON. Existing rows load lazily. No new migration, bucket, scheduled job or secret is required. The application limits a serialized event to 680,000 bytes before the database limit of 750,000 bytes. The local event index is still constrained by localStorage quota.
- The existing VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY enable authentication and Vault. The media-vault bucket is private, with a 50 MiB per-file limit. Uploads use the existing TUS endpoint with retry and cancellation. A disconnected transfer may require a retry. Automatic resume across browser restarts is not verified.
- Snapshot metadata stores identifiers, hashes, submission details, links and version references. Renaming the linked project and replacing the current file do not change a recorded snapshot. Permanently deleting the underlying Vault object can still make a snapshot file unavailable.
- Guest files and downloaded copies use account and event scoped IndexedDB keys with AES-GCM and a browser-held, non-exportable key. Guest storage belongs to the browser profile. Event metadata and form drafts use local storage. Use separate device profiles on shared computers.
- The event editor checks the prior revision. Cloud event updates require a matching timestamp. If the revision has changed the local row is retained and the user sees a warning. No automatic merge of concurrent edits.
- Optional Nova drafts use the existing server-side provider configuration. Local checklist queries use the current workspace. No provider is required for ordinary event management.
- PPTX inspection reads the presentation manifest and embedded thumbnail via @zip.js/zip.js. PDF.js provides paginated viewing for PDF previews. Legacy PowerPoint and unsupported document renderers retain download access. No private documents are sent to an external conversion service.

## Verification

Use npm run verify and npm audit --include=dev --audit-level=high. Run the Chrome suites in e2e/events.mjs, e2e/capture.mjs and e2e/workspace.mjs with EVENTS_TEST_URL pointing to a test instance at /events. They use isolated guest contexts. The workspace suite includes deterministic presentation package fixtures, generated PDF, browser-recorded WebM, network disconnection and an edit to a guest project. It does not use a real signed-in session. The database round trip and two-owner isolation tests use PGlite and the deployed schema migration.

[Control inventory](EVENT_CONTROLS.md) lists the source locations. Regenerate with node scripts/event-inventory.mjs after changing the UI.
