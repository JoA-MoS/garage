import { CustomScalar, Scalar } from '@nestjs/graphql';
import { GraphQLError, ValueNode, valueFromASTUntyped } from 'graphql';

import { isStorableJson } from './storable';

/** Stands for the scalar in `@Field(() => Json)`. */
export class Json {}

/** Any JSON. Whoever takes one must check what is in it. */
@Scalar('JSON', () => Json)
export class JsonScalar implements CustomScalar<unknown, unknown> {
  description = 'Any JSON value';

  serialize(value: unknown): unknown {
    return value;
  }

  parseValue(value: unknown): unknown {
    if (!isStorableJson(value)) {
      throw new GraphQLError('It has a character that cannot be stored', {
        extensions: { code: 'BAD_USER_INPUT' },
      });
    }
    return value;
  }

  /** @param variables those that may stand inside the literal */
  parseLiteral(
    ast: ValueNode,
    variables?: Record<string, unknown> | null,
  ): unknown {
    return this.parseValue(valueFromASTUntyped(ast, variables));
  }
}
