const IDENTIFIER_REGEX = /^[a-z_][a-z0-9_]{0,62}$/;

const RESERVED_IDENTIFIERS = new Set([
  'select',
  'insert',
  'update',
  'delete',
  'drop',
  'alter',
  'create',
  'table',
  'schema',
  'user',
  'group',
  'order',
  'where',
  'from',
]);

/**
 * Validates and quotes a PostgreSQL identifier (table, column, or schema name)
 * to prevent SQL injection in dynamic DDL/DML queries.
 */
export function assertValidIdentifier(name: string, label = 'identifier'): string {
  if (!IDENTIFIER_REGEX.test(name)) {
    throw new Error(
      `Invalid ${label} "${name}". Must match ^[a-z_][a-z0-9_]{0,62}$ (lowercase letters, digits, underscores).`
    );
  }
  if (RESERVED_IDENTIFIERS.has(name)) {
    throw new Error(`Invalid ${label} "${name}". Reserved SQL keyword cannot be used.`);
  }
  return name;
}

export function quoteIdent(name: string, label = 'identifier'): string {
  return `"${assertValidIdentifier(name, label)}"`;
}

export function projectSchemaName(projectId: string): string {
  const clean = projectId.replace(/-/g, '').toLowerCase();
  return `proj_${clean}`;
}
