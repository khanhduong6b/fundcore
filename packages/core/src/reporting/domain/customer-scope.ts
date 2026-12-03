/**
 * Phạm vi khách hàng user được xem (kế thừa GroupAccess của finsupport).
 *
 * KHÁC BIỆT CÓ CHỦ ĐÍCH so với finsupport: ở finsupport, user không thuộc nhóm nào có
 * `accessCustomerIds = []`, và Helper.getCustomerList coi mảng rỗng là "chạy job" => trả **toàn bộ** khách hàng.
 * fundcore coi danh sách rỗng là **không được xem khách nào** (deny by default).
 * Chỉ role admin (hoặc job hệ thống) mới có phạm vi 'all'.
 */
export type CustomerScope = { readonly kind: 'all' } | { readonly kind: 'ids'; readonly ids: ReadonlySet<string> };

export const ALL_CUSTOMERS: CustomerScope = { kind: 'all' };

export function scopeOf(ids: readonly string[]): CustomerScope {
  return { kind: 'ids', ids: new Set(ids.map((s) => s.trim()).filter(Boolean)) };
}

export function inScope(scope: CustomerScope, clientId: string | null | undefined): boolean {
  if (scope.kind === 'all') return true;
  return !!clientId && scope.ids.has(clientId);
}
