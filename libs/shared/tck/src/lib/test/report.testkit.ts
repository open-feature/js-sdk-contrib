import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';

const project = join(__dirname, '..', '..', '..');

const read = (path: string): { properties: Record<string, unknown> } => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The specification's schema of a conformance report: the one the spec submodule pins where it has
 * one that has the conformance field, and until then the copy under `fixtures/report/`, taken from
 * open-feature/spec at 9e9658cb (open-feature/spec#425).
 */
function reportSchema(): object {
  const file = 'conformance-report.schema.json';
  const pinned = join(project, 'spec', 'specification', 'assets', 'provider-tck', 'report', file);
  return existsSync(pinned) && read(pinned).properties['conformance']
    ? read(pinned)
    : read(join(project, 'fixtures', 'report', file));
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addFormat('uri', (value: string) => URL.canParse(value));
ajv.addFormat('date-time', (value: string) => !Number.isNaN(Date.parse(value)));
const validate = ajv.compile(reportSchema());

/** What the schema has against `report`; nothing where it is valid. */
export function schemaProblems(report: unknown): string[] {
  validate(report);
  return (validate.errors ?? []).map(({ instancePath, message }) => `${instancePath || '/'} ${message}`);
}
