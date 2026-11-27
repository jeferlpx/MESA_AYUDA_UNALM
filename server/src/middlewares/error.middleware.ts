import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  console.error('[API Error Handler]:', err);

  if (err.message && (err.message.includes('Tipo de archivo no permitido') || err.message.includes('File too large'))) {
    return res.status(400).json({
      success: false,
      message: err.message.includes('File too large')
        ? 'El archivo excede el tamaño máximo permitido.'
        : err.message,
    });
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Formato JSON inválido en la solicitud.',
    });
  }

  const status = typeof err.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
  return res.status(status).json({
    success: false,
    message: status < 500 && err.message ? err.message : 'Error interno del servidor en Mesa de Ayuda OTIC',
  });
}
