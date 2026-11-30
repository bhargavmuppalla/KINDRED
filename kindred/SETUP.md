# Kindred setup

Run the app from `kindred/` with Node.js 24.

```sh
npm ci
npm run dev
npm run lint
npx next typegen
npx tsc --noEmit
npm run build
```

Copy `.env.example` to `.env.local` and enter the values for your environment.

| Variable | Use |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase Auth and user-scoped database calls |
| `SUPABASE_SECRET_KEY` | Server-only catalog writes and the MusicBrainz cache and rate limiter |
| `TMDB_READ_TOKEN` | Server-only TMDB read access |
| `GEOAPIFY_API_KEY` | Server-only location and restaurant lookups |
| `MUSICBRAINZ_USER_AGENT` | Application name, version, and maintainer contact |
| `PROVIDER_CHECK_TOKEN` | Optional bearer token for the protected provider check route |

Apply the SQL in `supabase/migrations/` in order to the target Supabase project. With an authenticated Supabase CLI, run:

```sh
npx supabase db push --remote=YOUR_PROJECT_REF --skip-vault
```

For Vercel, set the project root to `kindred` and configure the same variables for the target environment. Set the Supabase Auth Site URL to the deployed origin. Use confirmed Supabase users to sign in. The provider test route is available only when configured with a bearer token of at least 32 characters.

Provider credits appear in the app. Movies use [TMDB](https://www.themoviedb.org/). Restaurant and geocoding data come from [Geoapify](https://www.geoapify.com/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Recording data comes from [MusicBrainz](https://musicbrainz.org/).
