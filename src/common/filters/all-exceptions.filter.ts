import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';

const PRISMA_ERRORS: Record<string, [number, string]> = {
  P2002: [409, 'Cette valeur existe déjà'],
  P2003: [409, 'Opération impossible : des données sont liées'],
  P2025: [404, 'Ressource introuvable'],
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const { status, message, details } = this.parse(exception);

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : exception,
      );
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      error: { code: HttpStatus[status], message, details },
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }

  private parse(exception: unknown): {
    status: number;
    message: string;
    details?: string[];
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : (body as { message?: string | string[] }).message;

      if (Array.isArray(message)) {
        return { status, message: 'Données invalides', details: message };
      }
      return { status, message: message ?? exception.message };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const known = PRISMA_ERRORS[exception.code];
      if (known) return { status: known[0], message: known[1] };
    }

    const status = (exception as { status?: number } | null)?.status;
    if (status && status >= 400 && status < 500) {
      return { status, message: 'Requête invalide' };
    }

    return { status: 500, message: 'Erreur interne du serveur' };
  }
}
