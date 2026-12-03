// @ts-check
/**
 * Minimal router for the API, called from Next.js route handlers (no Express).
 *
 * Same shape the route modules already use: router.get/post/put/patch/delete(path, ...handlers) and
 * router.use([prefix], ...middlewareOrRouters). Handlers are `(req, res, next)`; error handlers take 4 arguments.
 * Async handlers that throw/reject are forwarded to the error handlers (like Express 5).
 * Paths support `:param` segments and RegExp patterns (capture groups → req.params[0..n]).
 */

/** @typedef {(req: any, res: any, next: (err?: any) => void) => any} Handler */

function compile(path, { end }) {
  if (path instanceof RegExp) return { re: path, keys: null };
  const keys = [];
  const trimmed = path === '/' ? '' : path.replace(/\/$/, '');
  const src = trimmed.replace(/[.+*?^${}()|[\]\\]/g, '\\$&').replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, k) => { keys.push(k); return '([^/]+?)'; });
  return { re: new RegExp(`^${src}${end ? '/?$' : '(?=/|$)'}`, 'i'), keys };
}

export class Router {
  constructor() {
    /** @type {{ method: string|null, path: string|RegExp, matcher: any, handlers: any[], mount: boolean }[]} */
    this.stack = [];
    this.isRouter = true;
  }

  /** @param {...any} args */
  use(...args) {
    const path = typeof args[0] === 'string' ? args.shift() : '/';
    for (const h of args.flat()) this.stack.push({ method: null, path, matcher: compile(path, { end: false }), handlers: [h], mount: true });
    return this;
  }

  route(method, path, handlers) {
    this.stack.push({ method, path, matcher: compile(path, { end: true }), handlers: handlers.flat(), mount: false });
    return this;
  }

  get(path, ...h) { return this.route('GET', path, h); }
  post(path, ...h) { return this.route('POST', path, h); }
  put(path, ...h) { return this.route('PUT', path, h); }
  patch(path, ...h) { return this.route('PATCH', path, h); }
  delete(path, ...h) { return this.route('DELETE', path, h); }
  all(path, ...h) { return this.route('*', path, h); }

  /**
   * Runs the stack for req (relative path in req.path). Calls `done(err)` when nothing handled the request.
   * @param {any} req @param {any} res @param {(err?: any) => void} done
   */
  handle(req, res, done) {
    const stack = this.stack;
    let i = 0;
    const parentPath = req.path;
    const parentBase = req.baseUrl || '';
    const parentParams = req.params;

    const next = (err) => {
      if (res.finished) return;
      req.path = parentPath;
      req.baseUrl = parentBase;
      req.params = parentParams;
      while (i < stack.length) {
        const layer = stack[i++];
        if (layer.method && layer.method !== '*' && layer.method !== req.method && !(layer.method === 'GET' && req.method === 'HEAD')) continue;
        const m = layer.matcher.re.exec(req.path);
        if (!m) continue;
        const params = { ...parentParams };
        if (layer.matcher.keys) layer.matcher.keys.forEach((k, idx) => { try { params[k] = decodeURIComponent(m[idx + 1]); } catch { params[k] = m[idx + 1]; } });
        else m.slice(1).forEach((v, idx) => { params[idx] = v; });

        if (layer.mount) {
          const h = layer.handlers[0];
          const isErrorHandler = !h.isRouter && h.length === 4;
          if (Boolean(err) !== isErrorHandler) continue;
          req.params = params;
          if (h.isRouter) {
            const consumed = m[0];
            req.baseUrl = parentBase + consumed;
            req.path = req.path.slice(consumed.length) || '/';
            return h.handle(req, res, next);
          }
          return invoke(h, err, req, res, next);
        }
        // route: run its handlers in sequence; errors skip to the next error handler in the parent stack
        if (err) continue;
        req.params = params;
        req.route = { path: layer.path };
        return runHandlers(layer.handlers, req, res, next);
      }
      done(err);
    };
    next();
  }
}

function invoke(h, err, req, res, next) {
  try {
    const r = err ? h(err, req, res, next) : h(req, res, next);
    if (r && typeof r.then === 'function') r.then(undefined, (e) => next(e || new Error('Rejected')));
  } catch (e) {
    next(e);
  }
}

function runHandlers(handlers, req, res, outerNext) {
  let j = 0;
  const step = (err) => {
    if (err) return outerNext(err === 'route' ? undefined : err);
    const h = handlers[j++];
    if (!h) return outerNext();
    invoke(h, undefined, req, res, step);
  };
  step();
}

export const createRouter = () => new Router();
