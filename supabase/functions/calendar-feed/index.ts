import { createFeedHandler } from './feed.mjs';
Deno.serve(createFeedHandler(Deno.env.toObject(), fetch));
