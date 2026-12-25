import { randomUUID } from 'node:crypto';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from './identifiers.js';

export interface BlueprintColumn {
  name: string;
  type: 'text' | 'integer' | 'numeric' | 'boolean' | 'timestamp' | 'jsonb' | 'uuid';
  nullable?: boolean;
}

export interface BlueprintTable {
  name: string;
  columns: BlueprintColumn[];
  policy: {
    selectRule: 'public' | 'authenticated' | 'owner' | 'service_only';
    insertRule: 'public' | 'authenticated' | 'owner' | 'service_only';
    updateRule: 'public' | 'authenticated' | 'owner' | 'service_only';
    deleteRule: 'public' | 'authenticated' | 'owner' | 'service_only';
    ownerColumn: string;
  };
}

export interface BlueprintDef {
  slug: string;
  name: string;
  description: string;
  tables: BlueprintTable[];
}

const PG_TYPE_MAP: Record<BlueprintColumn['type'], string> = {
  text: 'TEXT',
  integer: 'INTEGER',
  numeric: 'NUMERIC',
  boolean: 'BOOLEAN',
  timestamp: 'TIMESTAMPTZ',
  jsonb: 'JSONB',
  uuid: 'UUID',
};

export const BLUEPRINTS: BlueprintDef[] = [
  {
    slug: 'lms',
    name: 'Coaching LMS & CBT Exams',
    description: 'Courses, lessons, student enrollments, CBT exams, and score submissions with safe RLS.',
    tables: [
      {
        name: 'courses',
        columns: [
          { name: 'title', type: 'text', nullable: false },
          { name: 'slug', type: 'text' },
          { name: 'description', type: 'text' },
          { name: 'price', type: 'numeric' },
          { name: 'is_published', type: 'boolean' },
        ],
        policy: { selectRule: 'public', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'lessons',
        columns: [
          { name: 'course_id', type: 'uuid' },
          { name: 'title', type: 'text', nullable: false },
          { name: 'video_url', type: 'text' },
          { name: 'notes_url', type: 'text' },
          { name: 'sort_order', type: 'integer' },
        ],
        policy: { selectRule: 'authenticated', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'enrollments',
        columns: [
          { name: 'user_id', type: 'uuid' },
          { name: 'course_id', type: 'uuid' },
          { name: 'status', type: 'text' },
          { name: 'progress_pct', type: 'integer' },
        ],
        policy: { selectRule: 'owner', insertRule: 'service_only', updateRule: 'owner', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'cbt_exams',
        columns: [
          { name: 'course_id', type: 'uuid' },
          { name: 'title', type: 'text', nullable: false },
          { name: 'duration_minutes', type: 'integer' },
          { name: 'questions', type: 'jsonb' },
          { name: 'is_active', type: 'boolean' },
        ],
        policy: { selectRule: 'authenticated', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'cbt_submissions',
        columns: [
          { name: 'exam_id', type: 'uuid' },
          { name: 'user_id', type: 'uuid' },
          { name: 'answers', type: 'jsonb' },
          { name: 'score', type: 'numeric' },
          { name: 'submitted_at', type: 'timestamp' },
        ],
        policy: { selectRule: 'owner', insertRule: 'owner', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
    ],
  },
  {
    slug: 'erp',
    name: 'Business & School ERP',
    description: 'Students/clients, staff, invoices, attendance logs, and inventory tracking.',
    tables: [
      {
        name: 'erp_students',
        columns: [
          { name: 'full_name', type: 'text', nullable: false },
          { name: 'email', type: 'text' },
          { name: 'phone', type: 'text' },
          { name: 'batch', type: 'text' },
          { name: 'status', type: 'text' },
        ],
        policy: { selectRule: 'service_only', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'erp_staff',
        columns: [
          { name: 'full_name', type: 'text', nullable: false },
          { name: 'role', type: 'text' },
          { name: 'email', type: 'text' },
          { name: 'salary', type: 'numeric' },
        ],
        policy: { selectRule: 'service_only', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'erp_invoices',
        columns: [
          { name: 'invoice_no', type: 'text', nullable: false },
          { name: 'customer_name', type: 'text' },
          { name: 'amount', type: 'numeric' },
          { name: 'currency', type: 'text' },
          { name: 'status', type: 'text' },
        ],
        policy: { selectRule: 'service_only', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'erp_attendance',
        columns: [
          { name: 'person_id', type: 'uuid' },
          { name: 'record_date', type: 'text' },
          { name: 'status', type: 'text' },
        ],
        policy: { selectRule: 'service_only', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'erp_inventory',
        columns: [
          { name: 'sku', type: 'text', nullable: false },
          { name: 'item_name', type: 'text' },
          { name: 'quantity', type: 'integer' },
          { name: 'unit_price', type: 'numeric' },
        ],
        policy: { selectRule: 'service_only', insertRule: 'service_only', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
    ],
  },
  {
    slug: 'store',
    name: 'E-Commerce & Classifieds',
    description: 'Catalog items, customer orders, buyers, and reviews ready for storefront apps.',
    tables: [
      {
        name: 'catalog_items',
        columns: [
          { name: 'title', type: 'text', nullable: false },
          { name: 'category', type: 'text' },
          { name: 'price', type: 'numeric' },
          { name: 'currency', type: 'text' },
          { name: 'image_url', type: 'text' },
          { name: 'is_active', type: 'boolean' },
        ],
        policy: { selectRule: 'public', insertRule: 'authenticated', updateRule: 'owner', deleteRule: 'owner', ownerColumn: 'user_id' },
      },
      {
        name: 'store_orders',
        columns: [
          { name: 'user_id', type: 'uuid' },
          { name: 'items', type: 'jsonb' },
          { name: 'total_amount', type: 'numeric' },
          { name: 'status', type: 'text' },
          { name: 'payment_ref', type: 'text' },
        ],
        policy: { selectRule: 'owner', insertRule: 'authenticated', updateRule: 'service_only', deleteRule: 'service_only', ownerColumn: 'user_id' },
      },
      {
        name: 'item_reviews',
        columns: [
          { name: 'item_id', type: 'uuid' },
          { name: 'user_id', type: 'uuid' },
          { name: 'rating', type: 'integer' },
          { name: 'comment', type: 'text' },
        ],
        policy: { selectRule: 'public', insertRule: 'authenticated', updateRule: 'owner', deleteRule: 'owner', ownerColumn: 'user_id' },
      },
    ],
  },
  {
    slug: 'chat',
    name: 'Realtime Chat & Messaging',
    description: 'Chat rooms, persistent messages, and member access tables.',
    tables: [
      {
        name: 'chat_rooms',
        columns: [
          { name: 'name', type: 'text', nullable: false },
          { name: 'is_group', type: 'boolean' },
          { name: 'created_by', type: 'uuid' },
        ],
        policy: { selectRule: 'authenticated', insertRule: 'authenticated', updateRule: 'owner', deleteRule: 'owner', ownerColumn: 'created_by' },
      },
      {
        name: 'chat_messages',
        columns: [
          { name: 'room_id', type: 'uuid' },
          { name: 'user_id', type: 'uuid' },
          { name: 'body', type: 'text', nullable: false },
          { name: 'attachments', type: 'jsonb' },
        ],
        policy: { selectRule: 'authenticated', insertRule: 'owner', updateRule: 'owner', deleteRule: 'owner', ownerColumn: 'user_id' },
      },
    ],
  },
];

export async function applyBlueprintToProject(db: DbClient, projectId: string, slug: string) {
  const bp = BLUEPRINTS.find((b) => b.slug === slug);
  if (!bp) return null;

  const schemaIdent = quoteIdent(projectSchemaName(projectId), 'schema');
  await db.exec(`CREATE SCHEMA IF NOT EXISTS ${schemaIdent}`);

  const createdTables: string[] = [];
  for (const tbl of bp.tables) {
    const tableIdent = quoteIdent(tbl.name, 'table name');
    const colSql = [
      `"id" UUID PRIMARY KEY DEFAULT gen_random_uuid()`,
      `"created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      `"updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      ...tbl.columns.map(
        (c) => `${quoteIdent(c.name, 'column name')} ${PG_TYPE_MAP[c.type]}${c.nullable === false ? ' NOT NULL' : ''}`
      ),
    ].join(',\n  ');

    await db.exec(`CREATE TABLE IF NOT EXISTS ${schemaIdent}.${tableIdent} (\n  ${colSql}\n);`);

    await db.query(
      `INSERT INTO _msb_tables (id, project_id, name, schema_def)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (project_id, name) DO NOTHING`,
      [randomUUID(), projectId, tbl.name, JSON.stringify(tbl.columns)]
    );

    const pol = tbl.policy;
    await db.query(
      `INSERT INTO _msb_policies
        (id, project_id, table_name, select_rule, insert_rule, update_rule, delete_rule, owner_column)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (project_id, table_name) DO NOTHING`,
      [
        randomUUID(),
        projectId,
        tbl.name,
        pol.selectRule,
        pol.insertRule,
        pol.updateRule,
        pol.deleteRule,
        pol.ownerColumn,
      ]
    );
    createdTables.push(tbl.name);
  }

  return { blueprint: bp.slug, name: bp.name, tables: createdTables };
}
