import type { Request, RequestHandler, Response } from 'express';

/**
 * What invokeHandler resolves with. Controllers answer with the ok() envelope
 * ({ success, message, data } — see src/shared/api-response.ts), so the body
 * is typed as that envelope instead of `unknown`. TData defaults to `any` so
 * existing per-field assertions keep compiling; tests that want the response
 * shape checked can pass a type argument: invokeHandler<{ name: string }>(sut, req).
 */
export type HandlerResult<TData = any> = {
  statusCode: number;
  body: {
    success: boolean;
    message: string;
    data: TData;
  };
};

export const invokeHandler = async <TData = any>(
  handler: RequestHandler,
  req: Partial<Request>,
): Promise<HandlerResult<TData>> =>
  new Promise((resolve, reject) => {
    let statusCode = 200;

    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        resolve({ statusCode, body: body as HandlerResult<TData>['body'] });
        return this;
      },
    };

    handler(req as Request, res as unknown as Response, (error?: unknown) => {
      if (error) {
        reject(error);
        return;
      }

      reject(new Error('Handler finished without a response'));
    });
  });
