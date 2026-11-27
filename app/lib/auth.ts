export type SellerRoleKey = 'marketing_sales' | 'procurement' | 'import';
export type WorkflowRole = SellerRoleKey | 'admin';

export const ROLE_DEPARTMENTS: Record<WorkflowRole, string> = {
  marketing_sales: 'Marketing & Sales',
  procurement: 'Procurement',
  import: 'Import',
  admin: 'Administration',
};

export interface StoredUser {
  id: number;
  username: string;
  email: string;
  designation: 'admin' | 'seller';
  department?: string | null;
  seller_role?: WorkflowRole | null;
}

export function resolveSellerRole(
  user?: Pick<StoredUser, 'designation' | 'department'> | null
): WorkflowRole | null {
  if (user?.designation === 'admin') return 'admin';
  if (user?.designation !== 'seller') return null;
  const department = user.department?.trim().toLowerCase();
  switch (department) {
    case 'marketing & sales':
    case 'marketing and sales':
    case 'marketing':
    case 'sales':
      return 'marketing_sales';
    case 'procurement':
    case 'import':
      return department;
    default:
      return null;
  }
}

export function getSellerDepartment(user?: StoredUser | null): string | null {
  const role = resolveSellerRole(user);
  return role ? ROLE_DEPARTMENTS[role] : user?.department?.trim() || null;
}

export function getStoredUser(): StoredUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed: StoredUser = JSON.parse(raw);
    const role = resolveSellerRole(parsed);
    const dept = getSellerDepartment(parsed);
    return {
      ...parsed,
      seller_role: role,
      department: dept,
    };
  } catch {
    return null;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('token');
}

export function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}
