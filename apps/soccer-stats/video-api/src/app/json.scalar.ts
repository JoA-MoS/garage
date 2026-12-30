import { CustomScalar, Scalar } from '@nestjs/graphql';
import { GraphQLError, ValueNode, valueFromASTUntyped } from 'graphql';

/** Stands for the scalar in `@Field(() => Json)`. */
export class Json {}

/**
 * What JSON.stringify writes for the characters that Postgres can't keep: NUL,
 * and half of a pair. Not after an escaped backslash, for then it is plain text.
 */
const NOT_STORABLE = /(?<!\\)(\\\\)*\\u(0000|d[89a-f])/;

/** Any JSON. Whoever takes one must check what is in it. */
@Scalar('JSON', () => Json)
export class JsonScalar implements CustomScalar<unknown, unknown> {
  description = 'Any JSON value';

  serialize(value: unknown): unknown {
    return value;
  }

  parseValue(value: unknown): unknown {
    // Else the database would refuse it, and the log would hold all of it
    if (NOT_STORABLE.test(JSON.stringify(value) ?? '')) {
      throw new GraphQLError('It has a character that cannot be stored', {
        extensions: { code: 'BAD_USER_INPUT' },
      });
    }
    return value;
  }

  parseLiteral(ast: ValueNode): unknown {
    return this.parseValue(valueFromASTUntyped(ast));
  }
}
