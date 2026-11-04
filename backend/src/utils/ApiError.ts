export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }

  static notFound(message: string) {
    return new ApiError(message, 404);
  }

  static badRequest(message: string, details?: unknown) {
    return new ApiError(message, 400, details);
  }

  static unauthorized(message = 'Unauthorized') {
    return new ApiError(message, 401);
  }

  static forbidden(message = 'Forbidden') {
    return new ApiError(message, 403);
  }

  static conflict(message: string) {
    return new ApiError(message, 409);
  }
}
