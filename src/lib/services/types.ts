export interface ServiceActor {
  id: string;
  email: string;
  name: string;
}

export interface ServiceMeta {
  ip?: string | null;
  userAgent?: string | null;
}
