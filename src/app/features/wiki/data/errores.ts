import { HttpErrorResponse } from '@angular/common/http';

/** 409: otra persona guardó antes (versión desfasada). */
export const esConflicto = (e: unknown): boolean => e instanceof HttpErrorResponse && e.status === 409;
