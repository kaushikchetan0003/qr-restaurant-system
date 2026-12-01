import { createServerSupabase, createServiceRoleClient } from '@/lib/supabase/server';
import type { StaffRole, StaffUser } from '@/types/database';

export async function getAuthenticatedStaff(
  allowedRoles?: StaffRole[]
): Promise<{ staff: StaffUser | null; error: string | null; status: number }> {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user?.email) {
      return { staff: null, error: 'Authentication required', status: 401 };
    }

    const adminDb = createServiceRoleClient();
    const { data: staff, error: staffError } = await adminDb
      .from('staff_users')
      .select('*')
      .ilike('email', user.email)
      .eq('is_active', true)
      .maybeSingle();

    if (staffError || !staff) {
      return {
        staff: null,
        error: 'Staff account not found or deactivated',
        status: 403,
      };
    }

    if (allowedRoles && !allowedRoles.includes(staff.role as StaffRole)) {
      return {
        staff: null,
        error: `Access denied for role: ${staff.role}`,
        status: 403,
      };
    }

    return { staff: staff as StaffUser, error: null, status: 200 };
  } catch (err) {
    console.error('Auth verification failed:', err);
    return {
      staff: null,
      error: 'Server configuration error. Check Supabase env variables.',
      status: 500,
    };
  }
}
