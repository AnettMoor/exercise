export interface HealthResponse {
  status: 'ok' | 'error';
  db: 'ok' | 'error';
}
