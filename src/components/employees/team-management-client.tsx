'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { Employee, Organization, UserProfile } from '@/lib/supabase/types';
import { Card, CardContent } from '@/components/ui/card';
import { EmployeesClient } from '@/components/employees/employees-client';
import { UsersClient } from '@/components/admin/users-client';

export type TeamTab = 'employees' | 'users';

interface TeamManagementClientProps {
  initialEmployees: Employee[];
  canEditEmployees: boolean;
  canAddEmployee?: boolean;
  canEditEmployee?: boolean;
  canToggleEmployeeStatus?: boolean;
  canDeleteEmployee?: boolean;
  isAdmin: boolean;
  initialUsers?: UserProfile[];
  currentUserId?: string;
  organization?: Organization | null;
  hasServiceRoleKey?: boolean;
  initialTab?: TeamTab;
}

export function TeamManagementClient({
  initialEmployees,
  canEditEmployees,
  canAddEmployee,
  canEditEmployee,
  canToggleEmployeeStatus,
  canDeleteEmployee,
  isAdmin,
  initialUsers = [],
  currentUserId = '',
  organization = null,
  hasServiceRoleKey = false,
  initialTab = 'employees',
}: TeamManagementClientProps) {
  const [activeTab, setActiveTab] = useState<TeamTab>(
    initialTab === 'users' && isAdmin ? 'users' : 'employees'
  );
  const [employees, setEmployees] = useState<Employee[]>(initialEmployees);
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);

  const options: Array<{
    id: TeamTab;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      id: 'employees',
      label: 'Employees',
      description: 'Technicians & material ledgers',
      icon: Users,
      visible: true,
    },
    {
      id: 'users',
      label: 'User Management',
      description: 'Staff accounts, roles & credentials',
      icon: ShieldCheck,
      visible: isAdmin,
    },
  ];

  const visibleOptions = options.filter((opt) => opt.visible);

  return (
    <div className="space-y-6">
      {/* Top Side-by-Side Options Box */}
      <Card>
        <CardContent className="p-3">
          <div
            className={cn(
              'grid gap-3',
              visibleOptions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
            )}
          >
            {visibleOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = activeTab === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setActiveTab(opt.id)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors cursor-pointer border',
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-[#FAF8F5]/60 text-slate-700 border-[#E7E2DA] hover:bg-[#F3EFE9] hover:text-slate-900'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-lg shrink-0',
                      isSelected
                        ? 'bg-white/10 text-[#E38B5B]'
                        : 'bg-white text-slate-600 border border-[#E7E2DA]'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight truncate">
                      {opt.label}
                    </p>
                    <p
                      className={cn(
                        'text-[11px] mt-0.5 leading-snug truncate',
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      )}
                    >
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Main Content Area */}
      <AnimatePresence mode="wait">
        {activeTab === 'employees' && (
          <motion.div
            key="employees"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            <EmployeesClient
              initialEmployees={employees}
              canEdit={canEditEmployees}
              canAddEmployee={canAddEmployee}
              canEditEmployee={canEditEmployee}
              canToggleEmployeeStatus={canToggleEmployeeStatus}
              canDeleteEmployee={canDeleteEmployee}
              isAdmin={isAdmin}
              users={users}
              onEmployeesChange={setEmployees}
            />
          </motion.div>
        )}

        {activeTab === 'users' && isAdmin && (
          <motion.div
            key="users"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            <UsersClient
              initialUsers={users}
              initialEmployees={employees}
              currentUserId={currentUserId}
              organization={organization}
              hasServiceRoleKey={hasServiceRoleKey}
              onUsersChange={setUsers}
              onEmployeesChange={setEmployees}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
