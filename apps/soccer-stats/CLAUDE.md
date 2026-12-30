# Soccer Stats Tracker

Full-stack youth soccer statistics tracking system.

**Architecture Pattern:**

- **Backend:** NestJS with GraphQL API (Apollo Server)
- **Frontend:** React with Apollo Client
- **Database:** PostgreSQL with TypeORM entities
- **Code Generation:** GraphQL Code Generator for type-safe queries/mutations

See `api/CLAUDE.md` for backend/DataLoader conventions and `ui/CLAUDE.md` for GraphQL codegen and frontend patterns.

**Gateway** (`gateway/`, for local use only; the app calls the stats API directly unless `VITE_FILM=true`): Hive Gateway joins the stats and video APIs. `pnpm nx serve soccer-stats-gateway` runs it on port 3335, with both APIs expected on 3333 and 3334; `STATS_API_URL` and `VIDEO_API_URL` give it other addresses.

After a schema change in either API, commit what these write:

```bash
pnpm nx schema:export soccer-stats-api        # or soccer-stats-video-api; needs Docker
pnpm nx compose soccer-stats-gateway          # supergraph.graphql, and public.graphql: what clients see
pnpm nx codegen soccer-stats-graphql-codegen  # the UI's types, from public.graphql
```

The tests of the API and of the gateway fail while one of their files is out of date. A running gateway picks up the new supergraph by itself.

**The app with game film**, on this computer only:

```bash
pnpm nx setup soccer-stats-video-api          # once: makes the local secrets
pnpm nx serve-film soccer-stats-ui            # database, both APIs, gateway and UI
pnpm nx serve soccer-stats-video-worker       # in another terminal, to process film
```

`serve-film` sets `VITE_FILM=true`. The dev server then sends `/api/graphql` to the gateway, `/api/film` (uploads and media) to the video API, and the rest of `/api` to the stats API. Without it, everything goes to the stats API, as in the live app. It uses the `soccer-stats-db` container if there is one, from any worktree, and creates the video API's database if it is missing. The addresses are fixed, so nothing else may listen on 3333, 3334, 3335 or 4200.

**Key Entities & Relationships:**

- **User:** Authentication and profile
- **Team:** Can be managed (with roster) or unmanaged (ad-hoc)
- **TeamPlayer/TeamCoach:** Junction tables for team rosters
- **Game:** Tracks matches with format, teams, and statistics
- **GameFormat:** Defines rules (e.g., 3v3, 5v5, duration)
