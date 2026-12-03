export type Role = 'admin' | 'ops' | 'accountant' | 'risk' | 'viewer';

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly roles: readonly Role[];
  /** Data scope (kế thừa GroupAccess của finsupport): quỹ được phép xem; '*' = tất cả */
  readonly funds: readonly string[];
}
