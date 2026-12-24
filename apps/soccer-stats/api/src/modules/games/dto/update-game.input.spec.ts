import { Query, Resolver } from '@nestjs/graphql';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';
import { GraphQLInputObjectType } from 'graphql';

import { UpdateGameInput } from './update-game.input';

@Resolver()
class TestResolver {
  @Query(() => Boolean)
  ok() {
    return true;
  }
}

describe('UpdateGameInput', () => {
  it('has no default values, which would be written on every update', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    const schema = await module
      .get(GraphQLSchemaFactory)
      .create([TestResolver], { orphanedTypes: [UpdateGameInput] });
    const input = schema.getType('UpdateGameInput') as GraphQLInputObjectType;
    const fields = Object.values(input.getFields());

    expect(fields.map((f) => f.name)).toContain('duration');
    expect(fields.filter((f) => f.defaultValue !== undefined)).toEqual([]);
  });
});
