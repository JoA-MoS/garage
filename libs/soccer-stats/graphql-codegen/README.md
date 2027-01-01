# soccer-stats-graphql-codegen

Shared library containing GraphQL type generation for the Soccer Stats application.

## Purpose

This library provides centralized GraphQL type generation using [GraphQL Code Generator](https://the-guild.dev/graphql/codegen). It reads the committed schema of the gateway, `apps/soccer-stats/gateway/public.graphql`, and generates type-safe TypeScript types and utilities that can be consumed by client applications.

## Features

- **No running API**: The schema is a committed file
- **Type-Safe GraphQL**: Uses The Guild's fragment masking pattern for type safety
- **Watch Mode**: Continuous regeneration during development
- **Reusable**: Generated types can be shared across multiple applications

## Two entry points

Operations in folders named `film` are generated apart, for `@garage/soccer-stats/graphql-codegen/film`. Each generated `gql.ts` holds the text of all its operations, and the live app, which has no film, must not load those of film.

## Usage

### Running Code Generation

Generate types once:

```bash
nx codegen soccer-stats-graphql-codegen
```

Generate types with watch mode (continuous):

```bash
nx codegen-watch soccer-stats-graphql-codegen
```

Both commands read `public.graphql` and write TypeScript types to `src/generated/`. After an API's schema has changed, write `public.graphql` first; see `apps/soccer-stats/CLAUDE.md`.

### Importing Generated Types

Import the generated types and utilities in your application:

```typescript
import { graphql } from '@garage/soccer-stats/graphql-codegen';
import { FragmentType, useFragment } from '@garage/soccer-stats/graphql-codegen';
```

### Using Fragment Masking Pattern

The library follows The Guild's recommended fragment masking pattern for type-safe GraphQL:

```typescript
// Define a fragment in your smart component
import { graphql } from '@garage/soccer-stats/graphql-codegen';
import { FragmentType, useFragment } from '@garage/soccer-stats/graphql-codegen';

export const GameCardFragment = graphql(/* GraphQL */ `
  fragment GameCard on Game {
    id
    date
    homeTeam {
      id
      name
    }
    awayTeam {
      id
      name
    }
  }
`);

// Use the fragment in your component
interface GameCardProps {
  game: FragmentType<typeof GameCardFragment>;
}

export const GameCard = ({ game: gameFragment }: GameCardProps) => {
  const game = useFragment(GameCardFragment, gameFragment);

  return (
    <div>
      <h2>{game.homeTeam.name} vs {game.awayTeam.name}</h2>
      <p>{game.date}</p>
    </div>
  );
};
```

### Spreading Fragments in Queries

Spread fragments in your queries for optimal type safety:

```typescript
import { useQuery } from '@apollo/client';
import { graphql } from '@garage/soccer-stats/graphql-codegen';
import { GameCard, GameCardFragment } from './game-card';

const GetGamesQuery = graphql(/* GraphQL */ `
  query GetGames {
    games {
      id
      ...GameCard
    }
  }
`);

export const GamesList = () => {
  const { data } = useQuery(GetGamesQuery);

  return (
    <div>
      {data?.games?.map((game) => (
        <GameCard key={game.id} game={game} />
      ))}
    </div>
  );
};
```

## Generated Files

The library generates the following files in `src/generated/`:

- `gql.ts` - GraphQL tag function and document definitions
- `graphql.ts` - Generated TypeScript types for all GraphQL operations
- `fragment-masking.ts` - Fragment masking utilities (`FragmentType`, `useFragment`)
- `index.ts` - Re-exports all generated types and utilities

## Configuration

GraphQL Code Generator configuration is defined in `codegen.ts` at the library root.

### Schema Source

`apps/soccer-stats/gateway/public.graphql`: the stats and video APIs in one, as the gateway serves them. The live app has only the stats API, so a test in the UI also checks its operations against that API's own schema.

### Client Preset

Uses the `client` preset from `@graphql-codegen/client-preset` which provides:

- Optimized type generation for Apollo Client
- Fragment masking for type safety
- Automatic operation type generation

## Dependencies

This library depends on:

- `@graphql-codegen/cli` - Code generation tool
- `@graphql-codegen/client-preset` - Client-optimized preset

## Development Workflow

When developing with the UI application:

```bash
nx serve soccer-stats-ui
```

This command will:

1. Start the API server (`soccer-stats-api:serve`)
2. Start codegen in watch mode (`soccer-stats-graphql-codegen:codegen-watch`)
3. Start the UI development server

The codegen will automatically regenerate types whenever you modify GraphQL operations in your code.

## Troubleshooting

### A New Field Is Missing

`public.graphql` is out of date. Write it again as described in `apps/soccer-stats/CLAUDE.md`.

### Type Errors After Regeneration

If you encounter type errors after regenerating:

1. Restart your TypeScript language server
2. Clear your IDE's cache
3. Verify all fragments are properly imported and used
