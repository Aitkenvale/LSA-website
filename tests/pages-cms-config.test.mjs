import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import yaml from 'js-yaml';

/*
 * .pages.yml configures Pages CMS, the editing interface at app.pagescms.org.
 * Nothing in the site build reads it, so a mistake here never fails a build,
 * never fails the other tests and never shows on the live site — it surfaces
 * only as a red "Invalid" badge the next time an editor opens the CMS, with
 * the content forms unusable until it is fixed.
 *
 * It broke once this way. A field description was written as
 *
 *   description: One rate per line, e.g. "Hourly hire: $30".
 *
 * and YAML will not accept a colon followed by a space inside an unquoted
 * value — it reads "Hourly hire" as the start of a new key. The inner double
 * quotes do not help; the value as a whole has to be quoted. It went unnoticed
 * for a day. These tests are the standing check that it parses and still
 * describes the content it is meant to describe.
 */

const ROOT = new URL('..', import.meta.url).pathname;
const raw = readFileSync(join(ROOT, '.pages.yml'), 'utf8');

// The field types Pages CMS understands. A typo here leaves an editor with a
// field they cannot fill in.
const FIELD_TYPES = new Set([
  'boolean', 'code', 'date', 'file', 'image', 'number', 'object',
  'reference', 'rich-text', 'select', 'string', 'text', 'uuid',
]);

// Parsed up front, but never thrown from here: a bare throw at module level
// would abort the file and report nothing useful. The first test tells you
// what YAML objected to and where; the rest then say the config is unreadable
// rather than failing on their own terms.
let config = null;
let parseError = null;
try {
  config = yaml.load(raw);
} catch (error) {
  parseError = error;
}

const readable = () => {
  assert.ok(config, 'see the first test: .pages.yml could not be parsed');
  return config;
};

test('.pages.yml is valid YAML', () => {
  // A parse failure is exactly what the CMS reports as "Invalid".
  assert.equal(parseError, null, `the CMS would show "Invalid": ${parseError?.message}`);
});

test('it declares media and content', () => {
  const config = readable();
  assert.ok(config.media, 'no media section');
  assert.ok(Array.isArray(config.content), 'content is not a list');
  assert.ok(config.content.length > 0, 'content is empty');
});

test('every collection names a path that exists', () => {
  for (const entry of readable().content) {
    assert.ok(entry.name, `a content entry has no name: ${JSON.stringify(entry)}`);
    assert.ok(entry.label, `${entry.name} has no label`);
    assert.ok(entry.path, `${entry.name} has no path`);
    assert.ok(
      existsSync(join(ROOT, entry.path)),
      `${entry.name} points at ${entry.path}, which is not there`,
    );
  }
});

test('every field has a name and a type the CMS understands', () => {
  const walk = (fields, where) => {
    for (const field of fields) {
      assert.ok(field.name, `a field under ${where} has no name`);
      const at = `${where} → ${field.name}`;
      assert.ok(field.type, `${at} has no type`);
      assert.ok(FIELD_TYPES.has(field.type), `${at} has unknown type "${field.type}"`);
      if (field.type === 'object') {
        assert.ok(Array.isArray(field.fields), `${at} is an object with no fields`);
        walk(field.fields, at);
      }
      if (field.type === 'select') {
        assert.ok(field.options?.values?.length, `${at} is a select with no options`);
      }
    }
  };

  for (const entry of readable().content) {
    assert.ok(Array.isArray(entry.fields), `${entry.name} has no fields`);
    walk(entry.fields, entry.name);
  }
});

/*
 * Pages CMS writes back only the fields it knows about. A frontmatter key that
 * .pages.yml does not declare is invisible in the editor, and an editor saving
 * that page can drop it — silently losing content the site still renders. So
 * every key in the content it manages has to be declared.
 */
const frontmatterKeys = (text) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const body = match ? match[1] : text;
  const parsed = yaml.load(body);
  return parsed && typeof parsed === 'object' ? Object.keys(parsed) : [];
};

const managedFiles = (entry) => {
  const full = join(ROOT, entry.path);
  if (entry.type === 'file') return [full];
  return readdirSync(full)
    .filter((name) => /\.(md|ya?ml)$/.test(name))
    .map((name) => join(full, name));
};

test('every key in the managed content is a field in the CMS', () => {
  for (const entry of readable().content) {
    const declared = new Set(entry.fields.map((field) => field.name));
    for (const file of managedFiles(entry)) {
      for (const key of frontmatterKeys(readFileSync(file, 'utf8'))) {
        assert.ok(
          declared.has(key),
          `${file} sets "${key}", which ${entry.name} does not declare in .pages.yml — `
            + 'an editor saving that page could drop it',
        );
      }
    }
  }
});
