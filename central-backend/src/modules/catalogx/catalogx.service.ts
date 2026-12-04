import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { OutgoingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';

const UPSTREAM_TIMEOUT_MS = 190_000;

/**
 * Forwards image calls to CatalogX. The browser cannot call catalogx.app
 * directly (CORS only allows https://catalogx.app).
 */
@Injectable()
export class CatalogxService {
  forwardJson(req: Request, res: Response, path: string): void {
    const payload = Buffer.from(JSON.stringify(req.body ?? {}));
    const headers: OutgoingHttpHeaders = {
      host: 'catalogx.app',
      'content-type': 'application/json',
      'content-length': payload.length,
    };
    const accept = headerValue(req.headers.accept);
    if (accept) headers.accept = accept;
    const authorization = this.authorization(req);
    if (authorization) headers.authorization = authorization;
    this.send(res, path, headers, payload);
  }

  /** Multipart try-on. The body is still the raw request stream. */
  forwardRaw(req: Request, res: Response, path: string): void {
    const headers: OutgoingHttpHeaders = { host: 'catalogx.app' };
    const type = headerValue(req.headers['content-type']);
    if (type) headers['content-type'] = type;
    const accept = headerValue(req.headers.accept);
    if (accept) headers.accept = accept;
    const length = headerValue(req.headers['content-length']);
    if (length) headers['content-length'] = length;
    const authorization = this.authorization(req);
    if (authorization) headers.authorization = authorization;

    const upstream = this.open(res, path, headers);
    req.on('aborted', () => upstream.destroy());
    req.pipe(upstream);
  }

  private authorization(req: Request): string | undefined {
    const fromEnv = process.env.CATALOGX_API_KEY?.trim();
    if (fromEnv) return `Bearer ${fromEnv}`;
    return headerValue(req.headers.authorization);
  }

  private send(
    res: Response,
    path: string,
    headers: OutgoingHttpHeaders,
    body: Buffer,
  ): void {
    this.open(res, path, headers).end(body);
  }

  private open(res: Response, path: string, headers: OutgoingHttpHeaders) {
    const upstream = httpsRequest(
      {
        hostname: 'catalogx.app',
        port: 443,
        method: 'POST',
        path,
        headers,
        timeout: UPSTREAM_TIMEOUT_MS,
      },
      (upRes) => {
        res.status(upRes.statusCode ?? 502);
        const type = headerValue(upRes.headers['content-type']);
        if (type) res.setHeader('content-type', type);
        const length = headerValue(upRes.headers['content-length']);
        if (length) res.setHeader('content-length', length);
        upRes.pipe(res);
      },
    );

    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (res.headersSent) {
        res.end();
        return;
      }
      res.status(502).json({ detail: 'Could not reach CatalogX.' });
    });
    return upstream;
  }
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}
