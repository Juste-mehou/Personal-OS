import * as packageModule from 'npm:web-push@3.6.7';
import { createNotifyHandler } from './notify.mjs';
const webpush = packageModule.default || packageModule;
Deno.serve(createNotifyHandler(Deno.env.toObject(),fetch,webpush));
