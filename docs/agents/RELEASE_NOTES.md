# Release notes

## Requirements

Agents MUST record an entry in the current application version's release notes
for every change that affects user-facing functionality, behaviour, appearance,
or operation.

Changes that MUST be recorded include:

- New features and enhancements.
- Bug fixes and regression fixes.
- Changes to existing functionality or application behaviour.
- User interface and user experience changes.
- Performance, security, and compatibility improvements.
- Runtime dependency updates, including those without an immediately
  observable user-facing effect.

Changes that do NOT require an entry, provided they have no user-facing
effect, include:

- Code formatting and style changes.
- Internal refactoring and file restructuring.
- Documentation-only changes.
- Test-only changes, or changes only touching tests.
- Development-only dependency updates.
- Development tooling and CI/CD configuration changes.
- Fixes applied to items already documented in the release notes (ie. 
  code changes required to make a previously-documented feature in the
  same version release notes work).

If a change satisfies both an inclusion and an exclusion criterion, the
inclusion criterion takes precedence.

## Locating and initialising release notes

All paths are relative to the repository root.

1. Read the `version` property from the root `package.json`.
2. Resolve the release notes path as `release-notes/<version>.json`, using
   the exact value of the `version` property, including any pre-release
   identifiers.
3. Read `release-notes/schema.json` to determine the required structure,
   permitted values, and validation constraints.
4. If the release notes file exists, read its contents before modifying it.
   Otherwise, create it using the following template, replacing `<version>`
   with the resolved application version.

```json
{
    "$schema": "./schema.json",
    "version": "<version>",
    "published": false,
    "changes": []
}
```

## Writing entries

- Each entry MUST conform to `release-notes/schema.json`.
- Append new entries to the `changes` array.
- Describe changes from the user's perspective, focusing on the resulting
  functionality, behaviour, or benefit.
- Use clear, concise language consistent with existing release notes.
- Avoid unnecessary technical terminology, internal implementation details,
  file paths, and commit references.
- Record each distinct change once. Consolidate closely related changes
  into a single entry where appropriate.
- Check existing entries before adding a new one. If an existing entry
  already describes the change, update it only where necessary to maintain
  accuracy and completeness.
- Preserve unrelated entries, metadata, formatting, and ordering.

## Restrictions

Agents MUST NOT:

- Infer the application version from Git tags, branch names, commit history,
  directory names, or workspace package versions.
- Increment or otherwise modify the application version as part of recording
  release notes.
- Set `published` to `true`. Publication is managed exclusively by the
  release pipeline.
- Modify release notes where `published` is `true`.
- Modify the release notes schema to accommodate an entry.
- Silently omit a required entry, fabricate missing information, or bypass
  schema validation.

If the application version cannot be determined, the schema cannot be read,
the target release notes are already published, or an existing release notes
file is invalid, stop and report the blocker before committing.

## Verification

Before committing, agents MUST verify that:

- Every qualifying change is represented in the current version's release
  notes.
- The release notes file contains valid JSON and conforms to
  `release-notes/schema.json`.
- The filename and `version` property match the exact application version
  declared in the root `package.json`.
- The `published` property remains `false`.
- No duplicate entries or unrelated modifications have been introduced.
- The release notes changes are staged alongside the corresponding
  implementation changes.

A qualifying change is incomplete until its release notes have been
recorded, validated, and included in the same commit as the implementation.