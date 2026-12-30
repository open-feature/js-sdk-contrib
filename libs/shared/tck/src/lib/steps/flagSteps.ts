import type { StepDefinitions } from 'jest-cucumber';
import type { EvaluationContext, EvaluationContextValue, FlagMetadata, JsonValue } from '@openfeature/server-sdk';
import { Capability } from '../capability';
import type { TckState } from '../state';
import type { MetadataType } from '../values';
import {
  describe as describeValue,
  parseContextType,
  parseContextValue,
  parseFlagType,
  parseMetadataType,
  parseValue,
  valuesEqual,
} from '../values';

type ObjectRow = { key: string; type: string; value: string };

type ContextRow = { key: string; type: string; value: string };

/** A row of the specification's own flag-metadata table, whose middle column it calls `metadata_type`. */
type MetadataRow = { key: string; metadata_type: string; value: string };

/** Steps that declare, evaluate and assert flags. */
export const flagSteps =
  (state: TckState): StepDefinitions =>
  ({ given, when, then }) => {
    given(
      /^an? ([A-Za-z]+)-flag with key "([^"]*)" and a default value "([^"]*)"$/,
      (rawType: string, key: string, rawDefault: string) => {
        // The declared type and the flag are independent on purpose: errors.feature asks for flags
        // as types they are not.
        const type = parseFlagType(rawType);
        state.flag = { key, type, defaultValue: parseValue(type, rawDefault) };
      },
    );

    given(/^a context containing a targeting key with value "([^"]*)"$/, (targetingKey: string) => {
      // The wording is Appendix B's, copied rather than improved: a second way to say the same
      // thing is the divergence the appendix exists to prevent.
      state.context = { targetingKey };
    });

    given('a context with the following keys:', (rows: ContextRow[]) => {
      // The table form of the step above, for a scenario whose targeting depends on more than one
      // key. Its vocabulary is the wider one -- Long and StringList included -- because a table is
      // where a scenario reaches for the types a targeting operator takes; see ContextType.
      //
      // Merged rather than assigned, so a targeting key stated earlier survives a table that says
      // nothing about it, while a row naming `targetingKey` is the later statement and wins. The
      // context stays undefined until something states one; see TckState.context for why that
      // matters.
      const context: EvaluationContext = { ...state.context };

      for (const row of rows) {
        // The conversion answers `unknown`, every type in the vocabulary being a context value
        // except in the eyes of the compiler.
        context[row.key] = parseContextValue(parseContextType(row.type), row.value) as EvaluationContextValue;
      }

      state.context = context;
    });

    when('the flag was evaluated with details', async () => {
      const client = state.requireClient();
      const flag = state.requireFlag();
      // Passed through on every resolve, and `undefined` where the scenario supplied none -- which
      // is deliberate; see TckState.context.
      const context = state.context;

      state.details = undefined;

      try {
        switch (flag.type) {
          case 'Boolean':
            state.details = await client.getBooleanDetails(flag.key, flag.defaultValue as boolean, context);
            break;
          case 'String':
            state.details = await client.getStringDetails(flag.key, flag.defaultValue as string, context);
            break;
          // One number type, so both map to the same call. See Capability.NumericCoercion.
          case 'Integer':
          case 'Float':
            state.details = await client.getNumberDetails(flag.key, flag.defaultValue as number, context);
            break;
          case 'Object':
            state.details = await client.getObjectDetails(flag.key, flag.defaultValue as JsonValue, context);
            break;
        }
      } catch (error) {
        state.evaluationErrors.push(error);
      }
    });

    then(/^the resolved details value should be "([^"]*)"$/, (raw: string) => {
      const flag = state.requireFlag();
      const details = state.requireDetails();
      const expected = parseValue(flag.type, raw);

      if (!valuesEqual(expected, details.value)) {
        const extra = details.errorMessage ? ` (the client also reported: ${details.errorMessage})` : '';
        throw new Error(
          `flag '${flag.key}' resolved to ${describeValue(details.value)}, ` +
            `expected ${describeValue(expected)}${extra}`,
        );
      }
    });

    then(/^the variant should be "([^"]*)"$/, (expected: string) => {
      const details = state.requireDetails();
      if (details.variant !== expected) {
        throw new Error(
          `variant was '${details.variant}', expected '${expected}'. A variant that does not ` +
            `survive the trip from the backend is one of the easiest parts of the contract to drop ` +
            `-- but requirement 2.2.4 is a SHOULD and the field is typed optional, so a backend ` +
            `with no variant concept should leave ${Capability.Variants} undeclared rather than ` +
            `fail here`,
        );
      }
    });

    then(/^the reason should be "([^"]*)"$/, (expected: string) => {
      const details = state.requireDetails();
      if (details.reason !== expected) {
        throw new Error(`reason was '${details.reason}', expected '${expected}'`);
      }
    });

    then(/^the error-code should be "([^"]*)"$/, (expected: string) => {
      // The empty case matters as much as the populated ones: a provider reporting a plausible value
      // with no error code gives the application no way to notice.
      const details = state.requireDetails();
      const actual = details.errorCode ?? '';

      if (actual === expected) {
        return;
      }
      if (expected === '') {
        throw new Error(`error-code was '${actual}', expected none`);
      }
      if (actual === '') {
        throw new Error(
          `no error-code was reported, expected '${expected}'. Returning a value without an error ` +
            `code leaves the application unable to tell that anything went wrong`,
        );
      }
      throw new Error(`error-code was '${actual}', expected '${expected}'`);
    });

    then(/^the error message should be empty$/, () => {
      // A provider that reports a value AND an error message sends two contradictory signals, and an
      // application reading the message believes the wrong one.
      const details = state.requireDetails();
      // Typed `string | undefined`, but a JavaScript provider can hand back `null`, which is as
      // empty as a missing one.
      const message: unknown = details.errorMessage;
      if (message !== undefined && message !== null && message !== '') {
        throw new Error(`an error message was reported alongside the value, expected none: '${String(message)}'`);
      }
    });

    then('no exception should have been thrown', () => {
      // Nothing the scenario asked of the provider may have thrown -- the evaluation and every
      // direct lifecycle call. Each records what it threw rather than propagating, and this is the
      // one step that reads those records back.
      if (!state.hasCalledProvider()) {
        throw new Error(
          'nothing has been asked of the provider in this scenario: a "When the flag was evaluated ' +
            'with details" or "When the provider is shut down" step must come first',
        );
      }

      const thrown = state.exceptions();
      if (thrown.length) {
        const listed = thrown.map(({ what, error }) => `${what} threw ${String(error)}`).join('; ');
        throw new Error(
          `${listed}. A flag evaluation must always resolve to a value and an error code, and a ` +
            `lifecycle call must return, never reject`,
        );
      }
    });

    then('the resolved object value should contain', (rows: ObjectRow[]) => {
      const details = state.requireDetails();
      const actual = details.value;

      if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) {
        throw new Error(`resolved object value is ${describeValue(actual)}, which has no members to check`);
      }

      const record = actual as Record<string, unknown>;
      for (const row of rows) {
        const expected = parseValue(parseFlagType(row.type), row.value);
        if (!(row.key in record)) {
          throw new Error(`resolved object value has no member '${row.key}'`);
        }
        if (!valuesEqual(expected, record[row.key])) {
          throw new Error(
            `object member '${row.key}' was ${describeValue(record[row.key])}, ` +
              `expected ${describeValue(expected)}`,
          );
        }
      }
    });

    then('the resolved metadata should contain', (rows: MetadataRow[]) => {
      // The wording and the columns are the specification's own, from
      // `assets/gherkin/metadata.feature`: flag metadata is spec behaviour rather than a vendor's,
      // so the question belongs in the shared vocabulary and not in each adoption's own glue.
      //
      // An entry the table does not list is not checked. A provider is free to attach its own, and
      // a scenario that had to enumerate them all would fail on every addition.
      const metadata = requireMetadata(state);

      for (const row of rows) {
        const type = parseMetadataType(row.metadata_type);
        const expected = parseValue(type, row.value);

        if (!(row.key in metadata)) {
          const present = Object.keys(metadata);
          throw new Error(
            `the resolved metadata has no '${row.key}' entry, expected ${describeValue(expected)}. ` +
              `It carries ${present.length ? present.join(' ') : 'nothing at all'}`,
          );
        }

        assertMetadataValue(row.key, type, expected, metadata);
      }
    });

    then('the resolved metadata is empty', () => {
      // Worth asking: a provider that invents metadata nobody asked for makes every consumer's
      // cache key wider than it needs to be, and the absence is as much part of the contract as a
      // value is.
      const metadata = requireMetadata(state);
      const keys = Object.keys(metadata);

      if (keys.length) {
        throw new Error(`the resolved metadata carries ${keys.join(' ')}, expected none`);
      }
    });

    when('the resolved value is remembered', () => {
      state.remembered = state.requireDetails().value;
      state.hasMemory = true;
    });

    then('the resolved details value should have changed', () => {
      // The half of the configuration-change contract providers get wrong: emitting the event and
      // then continuing to resolve the old value is worse than emitting nothing.
      const details = state.requireDetails();
      if (!state.hasMemory) {
        throw new Error(
          'no value was remembered in this scenario: a "the resolved value is remembered" step ' + 'must come first',
        );
      }
      if (valuesEqual(state.remembered, details.value)) {
        throw new Error(
          `the resolved value is still ${describeValue(details.value)} after the configuration ` +
            `changed. The change was signalled but not applied, so the event told the application ` +
            `something untrue`,
        );
      }
    });

    when('the flag was modified', async () => {
      try {
        await state.options.control.changeFlag();
      } catch (error) {
        throw new Error(
          `could not change flag configuration on ${state.options.control.description}: ` +
            `${(error as Error).message}`,
        );
      }
    });
  };

/**
 * How far a `Float` metadata value may sit from the decimal the table writes, as a fraction of it.
 *
 * A 32-bit float carries about seven significant digits, so this covers the widening of one and
 * nothing else: 0.1 over a wire format with a `float` field arrives as 0.10000000149011612, which is
 * the value the table means and not the double the table parses to.
 */
const FLOAT_TOLERANCE = 1e-5;

/**
 * Compares one metadata entry by the type its row declares rather than by strict equality alone.
 *
 * `String` and `Boolean` are exact, and strictly so: metadata crosses the wire as JSON, and a number
 * sent as a string has to fail here rather than pass as a coincidental match. The numeric types are
 * the ones that need care, in the opposite direction — the scenario asks about the *value*, so a row
 * is answered by the number the provider carries and not by how wide its transport made it. Hence a
 * tolerance for `Float` (see {@link FLOAT_TOLERANCE}) and an exact compare for `Integer`, which in
 * this language is the same `number` and so is never narrowed to 32 bits on the way in.
 *
 * @param key the metadata key the row names
 * @param type the metadata type the row declares
 * @param expected the row's value, already converted
 * @param metadata every entry the provider sent, for the failure message
 */
function assertMetadataValue(key: string, type: MetadataType, expected: unknown, metadata: FlagMetadata): void {
  const actual: unknown = metadata[key];
  const where = `metadata '${key}' (${type})`;

  if (type === 'String' || type === 'Boolean') {
    if (!valuesEqual(expected, actual)) {
      throw new Error(`${where} was ${describeValue(actual)}, expected ${describeValue(expected)}`);
    }
    return;
  }

  // The literal `null` converts to null for every type, and null counts as 0 in the comparison
  // below, so a row expecting it would be satisfied by an entry that is 0.
  if (expected === null) {
    throw new Error(`${where} cannot expect null: a numeric entry has a value, or the row does not belong here`);
  }

  if (typeof actual !== 'number' || Number.isNaN(actual)) {
    throw new Error(`${where} was ${describeValue(actual)}, which this row declares numeric`);
  }

  const target = expected as number;
  const tolerance = type === 'Float' ? Math.abs(target) * FLOAT_TOLERANCE : 0;

  if (Math.abs(actual - target) > tolerance) {
    throw new Error(`${where} was ${describeValue(actual)}, expected ${describeValue(expected)}`);
  }
}

/**
 * The flag metadata of the last evaluation, or a failure naming the step that is missing.
 *
 * Typed as always present, but a provider is JavaScript and can hand back anything, so a missing map
 * is reported as the provider's omission rather than read as an empty one — "the resolved metadata is
 * empty" would otherwise pass for a provider that attaches no metadata object at all.
 */
function requireMetadata(state: TckState): FlagMetadata {
  const metadata: unknown = state.requireDetails().flagMetadata;

  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    throw new Error(
      `the evaluation reported ${describeValue(metadata)} as its flag metadata, expected a map. ` +
        `Every evaluation carries one, empty where the provider has nothing to add`,
    );
  }

  return metadata as FlagMetadata;
}
