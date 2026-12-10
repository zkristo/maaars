import * as fs from 'node:fs';
import * as path from 'node:path';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  BoardDefSchema,
  CardDefSchema,
  StandardProjectDefSchema,
} from '../packages/cards/src/schema.ts';

const DATA_DIR = path.resolve(process.cwd(), 'packages/cards/data');

const schemaJson = zodToJsonSchema(CardDefSchema, 'CardDef');
fs.writeFileSync(path.join(DATA_DIR, 'card.schema.json'), JSON.stringify(schemaJson, null, 2) + '\n');

const files = [
  'base.projects.json',
  'corpera.projects.json',
  'prelude.projects.json',
  'prelude.preludes.json',
  'corporations.json',
];

let total = 0;
const seenIds = new Set<string>();
for (const file of files) {
  const list = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  for (const item of list) {
    const parsed = CardDefSchema.parse(item);
    if (seenIds.has(parsed.id)) {
      throw new Error(`Duplicate card id: ${parsed.id}`);
    }
    seenIds.add(parsed.id);
    total++;
  }
}

const stdProjects = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'standard-projects.json'), 'utf8'));
for (const sp of stdProjects) {
  StandardProjectDefSchema.parse(sp);
}

const board = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'boards.json'), 'utf8'));
BoardDefSchema.parse(board);

console.log(`Validated ${total} cards, ${stdProjects.length} standard projects/conversions, and board '${board.id}'.`);
