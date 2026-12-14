import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';
import { Paginated } from '../responses/paginated.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((result) => {
        const base = { success: true, statusCode: response.statusCode };
        if (result instanceof Paginated) {
          return { ...base, data: result.items, meta: result.meta };
        }
        return { ...base, data: result ?? null };
      }),
    );
  }
}
