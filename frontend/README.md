# Mira frontend

Arabic/English invitation studio built with React, TypeScript, Vite, React Router,
and Tailwind. The existing NestJS API integrations remain in `src/services`.

## Local development

Run from `frontend` (use `npm.cmd` in PowerShell if script execution is restricted):

```sh
npm run dev
npm test
npm run lint
npm run build
npm run preview
```

The API client uses `VITE_API_URL`, defaulting to
`http://localhost:3000/api/v1`. See `.env.example` for the existing configuration
contract. Auth and language preferences retain their existing storage keys.

## Organization

- `App.tsx` keeps the landing page eager and loads the other routes on demand.
  Admin routes retain their existing role guard.
- `components` contains shared navigation, buttons, headings, the video showcase,
  route focus handling, and the page recovery boundary.
- `hooks/useDialog.ts` handles focus trapping, Escape, focus restoration, and
  scroll locking for the public journey dialogs. Workspace dialogs use native
  `<dialog>` behavior.
- `styles/globals.css` owns brand tokens and shared primitives. `hero.css` owns
  the landing composition; `refinements.css` owns shared interaction states and
  public section treatments.
- `styles/journeys.css` and `journeys-base.css` load with login, templates,
  invitations, and checkout. `workspace.css` and `admin-data.css` load with host
  and administration routes. Unused starter and legacy dashboard styles were
  removed.
- `config/brand.ts` provides the shared public WhatsApp destination.
- Countdown components own their timers so editing forms does not trigger a
  page render every second. The landing preview only updates once per minute.

Motion respects `prefers-reduced-motion`. The showcase video downloads near the
viewport, pauses offscreen, has a visible pause/play control, and does not
autoplay under reduced-motion or data-saving preferences.

## Validation

`npm test` runs 12 source-rendering regression checks using the existing Vite,
React, and Node test tools. It checks both locales, public sections and links,
gallery controls, form label targets, empty phone inputs, checkout semantics,
linked-button attributes, admin authorization, navigation, and 404 recovery.
These checks do not execute browser effects or make API requests.

Production TypeScript/build and lint pass. Lint retains the two existing
Fast Refresh warnings for provider files that also export hooks.

Browser automation could not identify the active Chrome URL confidently, so
visual viewport checks and interactive end-to-end checks were not completed.
Before release, verify 320, 375, 768, 1024, 1440, and 1920px in both directions:

- Public navigation, repeat section links, keyboard focus, and reduced motion.
- Template search/filters, preview scrolling, Escape, and returned focus.
- Phone/OTP sign-in with a staging API, including host/admin redirects.
- Host edit/add dialogs, guest lists, downloads, check-in, and long content.
- Admin mobile drawer, receipts, approval/rejection, and message moderation.
- Invitation opening, music, RSVP, guest wishes, and clipboard feedback.
- Every checkout step with successful and failed staging API responses.

## Existing launch configuration to resolve

Footer email/Instagram links and legal destinations still contain placeholders;
replace these with approved business destinations and policies. Login also
retains its existing demo-account disclosure.

The existing checkout code substitutes demonstration orders/uploads after some
API failures, and invitation loading can substitute demo data after a 404. Those
business behaviors were preserved during this UI change and need a separate
production-readiness decision. Core Web Vitals need browser measurement against
the deployed application; smaller build assets alone do not establish LCP, INP,
or CLS results.
