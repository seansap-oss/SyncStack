# @stackwire/js

Official TypeScript/JavaScript SDK for **Stackwire Cloud** — PostgreSQL REST, Nested Joins, Auth (Email/Password, Google OAuth, 1-Device Lock), Storage, Reactive Live Sync, Edge Functions, and WebRTC Calls.

## Install

```bash
npm install @stackwire/js
```

## Quickstart

```ts
import { createClient } from '@stackwire/js';

const db = createClient('https://api-six-nu-86.vercel.app', 'msb_anon_...');

// Query with nested relational joins
const { data } = await db.from('courses').select('*').include('lessons').execute();

// Reactive live sync (WebSocket + automatic HTTP fallback)
const unsubscribe = db.from('messages').order('created_at', false).subscribe((rows) => {
  console.log('Live rows:', rows);
});
```

## Publish to npm

```bash
npm run build
npm publish --access public
```
