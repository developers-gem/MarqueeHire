// Zod v4 probes `new Function` to enable its JIT. Our CSPs forbid eval (website: nonce + strict-dynamic; admin: 'self'),
// so turn the JIT off everywhere: same results, no blocked-eval CSP violation reports.
import { z } from 'zod';
z.config({ jitless: true });
export { z };
