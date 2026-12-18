import type { ErrorRequestHandler, RequestHandler } from 'express';

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'The requested resource was not found.' });
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  if (error?.name === 'ZodError') return res.status(400).json({ error: 'Please check the submitted information.', details: error.issues });
  res.status(500).json({ error: 'An unexpected server error occurred.' });
};
