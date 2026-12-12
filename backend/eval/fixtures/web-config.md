# Web front end configuration

## Environment variables

The front-end build relies on a small set of environment variables that are injected at compile time.  
All variables that begin with **NEXT_PUBLIC_** are exposed to the browser and therefore must be set correctly before the application is built.  Changing any of these values after a build will not affect the running site – a new build is required for the changes to take effect.

| Variable | Example value | What breaks if it is wrong |
|----------|---------------|---------------------------|
| **NEXT_PUBLIC_API_URL** | `https://api.harborlight.example/v2` | The booking widget will fail to reach the API, causing all reservation attempts to error out. |
| **NEXT_PUBLIC_MAP_TILES_URL** | `https://tiles.harborlight.example/maps/` | Map tiles will not load, leaving the tour map blank and confusing customers. |
| **NEXT_PUBLIC_SUPPORT_EMAIL** | `support@harborlight.example` | Contact links will point to an invalid address, preventing users from reaching out for help. |
| **IMAGE_CACHE_SECONDS** | `86400` | Images will be cached for an incorrect duration, either causing stale content or excessive network traffic. |
| **FEATURE_GIFT_CARDS** | `off` | The gift-card purchase flow will be unavailable, leading to lost sales opportunities. |

Because the NEXT_PUBLIC variables are baked into the JavaScript bundle, any change to them requires a full rebuild of the front end.  Forgetting to rebuild after updating an API URL or map tiles URL will leave the site pointing at the old endpoint, resulting in broken functionality.

## Local development

When working locally, the same environment variables are loaded from a `.env.local` file.  This file should mirror the production values but can point to staging services.  The local development server reads these variables at start-up, so a change to `.env.local` takes effect immediately without a rebuild.

Typical local settings:

- `NEXT_PUBLIC_API_URL` → `https://staging-api.harborlight.example/v2`
- `NEXT_PUBLIC_MAP_TILES_URL` → `https://staging-tiles.harborlight.example/maps/`
- `NEXT_PUBLIC_SUPPORT_EMAIL` → `dev-support@harborlight.example`
- `IMAGE_CACHE_SECONDS` → `3600`
- `FEATURE_GIFT_CARDS` → `off`

If any of these are omitted or misspelled, the development server will log a warning and the affected feature will default to a fallback or fail silently.  For example, an incorrect `NEXT_PUBLIC_API_URL` will cause the booking form to display a generic error message instead of a detailed failure reason.

## Build and deployment

The build process is a single command that compiles the React application and injects the environment variables into the bundle.  The command is:

```
npm run build
```

During the build, the Next.js compiler replaces every reference to `process.env.NEXT_PUBLIC_*` with the literal value from the environment.  This means that the resulting JavaScript files contain the exact URLs and flags that were present at build time.

After the build completes, the static assets are deployed to the hosting platform (e.g., Vercel, Netlify, or an internal CDN).  The deployment pipeline should include a step that verifies the presence of all required environment variables.  If a variable is missing, the pipeline should fail fast and notify the DevOps team.

Because the front-end is static, the deployment is fast and can be triggered automatically by a Git push to the main branch.  However, any change to a NEXT_PUBLIC variable requires a new build and redeploy; otherwise the site will continue to use the old value.

## Feature flags

Feature flags allow us to enable or disable experimental functionality without redeploying the entire application.  The only flag used in the current codebase is:

- **FEATURE_GIFT_CARDS** – defaults to `off`.  When set to `on`, the gift-card purchase page becomes available and the checkout flow includes a gift-card option.

The flag is read at runtime from the environment variable.  Because it is a NEXT_PUBLIC variable, it is baked into the bundle, so toggling it requires a rebuild.  In the future, we may migrate to a runtime flag service to avoid this limitation.

When a flag is mis-configured (e.g., set to an unexpected value like `true` instead of `on`), the application will treat it as `off` and the feature will remain hidden.  This is safer than accidentally exposing unfinished code.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Booking form shows “Unable to connect” | `NEXT_PUBLIC_API_URL` points to the wrong domain or path | Update the variable in `.env.local` or the production environment and rebuild |
| Map tiles are missing | `NEXT_PUBLIC_MAP_TILES_URL` is incorrect or the tile server is down | Verify the URL and ensure the tile server is reachable; rebuild if the URL changes |
| Support email link is broken | `NEXT_PUBLIC_SUPPORT_EMAIL` contains a typo | Correct the email address in the environment file and rebuild |
| Images appear stale or load slowly | `IMAGE_CACHE_SECONDS` set too high or too low | Adjust the cache duration to a reasonable value (e.g., 86400) and rebuild |
| Gift-card checkout page is missing | `FEATURE_GIFT_CARDS` set to `off` or mis-typed | Set to `on` in the environment file and rebuild |
| Unexpected console warnings about missing environment variables | `.env.local` missing required variables | Add the missing variables with correct values and restart the dev server |

If you encounter a problem that does not match any of the above, check the browser console for errors that reference the environment variable names.  Those messages usually point directly to the mis-configured setting.  Remember that any change to a NEXT_PUBLIC variable requires a rebuild; simply editing the file in the deployed environment will not have an effect until the next build cycle.
