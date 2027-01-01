import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SupabaseAccountingRepository,
  SupabaseDoctorRepository,
  SupabaseOvertimeRepository,
  SupabasePayrollRepository
} from "../repositories/supabaseRepositories";
import * as supabaseLib from "../lib/supabase";
import { JournalSourceType, PayrollStatus, UserRole } from "../types/domain";

interface QueryCall {
  table: string;
  action: string;
  filters: Array<[string, string, unknown]>;
  payload?: unknown;
}

function createQuery(
  table: string,
  calls: QueryCall[],
  resolve: (call: QueryCall) => { data: any; error: null | { message: string; code?: string } }
) {
  const call: QueryCall = { table, action: "select", filters: [] };
  calls.push(call);
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn((column: string, value: unknown) => {
      call.filters.push(["eq", column, value]);
      return query;
    }),
    in: vi.fn((column: string, value: unknown) => {
      call.filters.push(["in", column, value]);
      return query;
    }),
    gte: vi.fn((column: string, value: unknown) => {
      call.filters.push(["gte", column, value]);
      return query;
    }),
    lt: vi.fn((column: string, value: unknown) => {
      call.filters.push(["lt", column, value]);
      return query;
    }),
    order: vi.fn((column: string, options: unknown) => {
      call.filters.push(["order", column, options]);
      return query;
    }),
    range: vi.fn((from: number, to: number) => {
      call.filters.push(["range", `${from}-${to}`, null]);
      return query;
    }),
    is: vi.fn((column: string, value: unknown) => {
      call.filters.push(["is", column, value]);
      return query;
    }),
    or: vi.fn((expression: string) => {
      call.filters.push(["or", expression, null]);
      return query;
    }),
    not: vi.fn((column: string, operator: string, value: unknown) => {
      call.filters.push(["not", `${column}.${operator}`, value]);
      return query;
    }),
    insert: vi.fn((payload: unknown) => {
      call.action = "insert";
      call.payload = payload;
      return query;
    }),
    update: vi.fn((payload: unknown) => {
      call.action = "update";
      call.payload = payload;
      return query;
    }),
    delete: vi.fn(() => {
      call.action = "delete";
      return query;
    }),
    maybeSingle: vi.fn(() => Promise.resolve(resolve(call))),
    single: vi.fn(() => Promise.resolve(resolve(call))),
    then: (onFulfilled: (result: unknown) => unknown, onRejected?: (error: unknown) => unknown) =>
      Promise.resolve(resolve(call)).then(onFulfilled, onRejected)
  };
  return query;
}

describe("Supabase payroll repository", () => {
  let payrollRepo: SupabasePayrollRepository;
  let calls: QueryCall[];

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabaseLib, "isSupabaseConfigured", "get").mockReturnValue(true);
    payrollRepo = new SupabasePayrollRepository();
    calls = [];
  });

  it("rejects payroll generation for an inactive branch before saving", async () => {
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "staff-1", branch_id: "branch-1", position: "ASSISTANT" }, error: null };
        }
        if (call.table === "dental_branches") {
          return { data: { id: "branch-1", is_active: false }, error: null };
        }
        return { data: [], error: null };
      })) as any);
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: null, error: null } as any);

    await expect(payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, 2_500_000))
      .rejects.toThrow("Payroll tidak dapat dibuat karena cabang sudah nonaktif.");

    expect(rpc).not.toHaveBeenCalled();
  });

  it("preserves doctor branch assignment end dates from Supabase", async () => {
    const doctorRepo = new SupabaseDoctorRepository();
    vi.stubEnv("MODE", "production");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VITEST", "");
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => call.table === "doctor_branch_assignments"
        ? {
          data: [{
            id: "assignment-1",
            doctor_id: "doctor-1",
            branch_id: "branch-1",
            start_date: "2026-01-01",
            end_date: "2026-08-31",
            active: true,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z"
          }],
          error: null
        }
        : { data: [], error: null })) as any);

    try {
      const assignments = await doctorRepo.getDoctorBranchAssignments();

      expect(assignments[0]?.endDate).toBe("2026-08-31");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("deletes payroll through the guarded atomic database function", async () => {
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: true, error: null } as any);
    const payrollId = "00000000-0000-4000-8000-000000000001";

    await expect(payrollRepo.deletePayroll(payrollId, UserRole.SUPER_ADMIN)).resolves.toBe(true);

    expect(rpc).toHaveBeenCalledWith("delete_unposted_payroll", { p_payroll_id: payrollId });
  });

  it("surfaces database rejection when a payroll cannot be safely deleted", async () => {
    vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: null,
      error: { message: "Payroll memiliki riwayat jurnal" }
    } as any);

    await expect(
      payrollRepo.deletePayroll("00000000-0000-4000-8000-000000000001", UserRole.SUPER_ADMIN)
    ).rejects.toThrow(/Payroll memiliki riwayat jurnal/);
  });

  it("marks payroll and included overtime paid through one guarded database function", async () => {
    const payrollRow = {
      id: "00000000-0000-4000-8000-000000000001",
      staff_id: "00000000-0000-4000-8000-000000000002",
      month: 9,
      year: 2026,
      base_salary: 2500000,
      total_compensation: 0,
      total_deductions: 0,
      net_salary: 2500000,
      status: "PAID",
      created_at: "2026-09-01T00:00:00.000Z",
      updated_at: "2026-09-20T00:00:00.000Z"
    };
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: payrollRow, error: null } as any);

    await expect(payrollRepo.updatePayrollStatus(payrollRow.id, PayrollStatus.PAID))
      .resolves.toMatchObject({ id: payrollRow.id, status: "PAID" });
    expect(rpc).toHaveBeenCalledWith("mark_payroll_paid_and_overtime", {
      p_payroll_id: payrollRow.id
    });
  });

  it("reopens a reviewed payroll through the guarded correction function", async () => {
    const payrollRow = {
      id: "00000000-0000-4000-8000-000000000001",
      staff_id: "00000000-0000-4000-8000-000000000002",
      month: 9,
      year: 2026,
      base_salary: 2500000,
      total_compensation: 0,
      total_deductions: 0,
      net_salary: 2500000,
      status: "DRAFT",
      created_at: "2026-09-01T00:00:00.000Z",
      updated_at: "2026-09-20T00:00:00.000Z"
    };
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: payrollRow, error: null } as any);

    await expect(
      payrollRepo.reopenReviewedPayrollForCorrection(payrollRow.id, UserRole.SUPER_ADMIN)
    ).resolves.toMatchObject({ id: payrollRow.id, status: "DRAFT" });

    expect(rpc).toHaveBeenCalledWith("reopen_reviewed_payroll_for_correction", {
      p_payroll_id: payrollRow.id
    });
  });

  it("rejects reviewed payroll correction for non-admin callers", async () => {
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc");

    await expect(
      payrollRepo.reopenReviewedPayrollForCorrection(
        "00000000-0000-4000-8000-000000000001",
        UserRole.BRANCH_ADMIN
      )
    ).rejects.toThrow(/hanya Super Admin/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not void or delete a POSTED journal through the repository", async () => {
    const accountingRepo = new SupabaseAccountingRepository();
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, () => ({ data: { status: "POSTED" }, error: null }))) as any);

    await expect(accountingRepo.voidJournal("journal-id", "Admin", "Koreksi"))
      .rejects.toThrow(/jurnal pembalik/i);
    await expect(accountingRepo.deleteJournal("journal-id"))
      .rejects.toThrow(/hanya draft jurnal/i);

    expect(calls.every((call) => call.action === "select")).toBe(true);
  });

  it("persists the journal event used by payroll source-event uniqueness", async () => {
    const accountingRepo = new SupabaseAccountingRepository();
    const insertedJournal = {
      id: "journal-1",
      journal_number: "JRN-1",
      journal_date: "2026-10-28",
      branch_id: "branch-1",
      description: "Payroll accrual",
      source_type: "PAYROLL",
      source_id: "payroll-1",
      event: "ACCRUAL",
      status: "DRAFT",
      total_debit: 100_000,
      total_credit: 100_000,
      created_by: "Test",
      created_at: "2026-10-28T00:00:00.000Z"
    };
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => ({
        data: call.table === "journal_entries" ? insertedJournal : [{ id: "line-1" }],
        error: null
      }))) as any);

    const journal = await accountingRepo.createDraftJournal({
      journalDate: "2026-10-28",
      branchId: "branch-1",
      description: "Payroll accrual",
      sourceType: JournalSourceType.PAYROLL,
      sourceId: "payroll-1",
      event: "ACCRUAL",
      lines: [
        { accountId: "account-expense", debit: 100_000, credit: 0 },
        { accountId: "account-payable", debit: 0, credit: 100_000 }
      ]
    }, "Test");

    expect(journal.event).toBe("ACCRUAL");
    expect(calls.find((call) => call.table === "journal_entries" && call.action === "insert")?.payload)
      .toMatchObject({ source_type: "PAYROLL", source_id: "payroll-1", event: "ACCRUAL" });
  });

  it("returns the existing complete journal when a concurrent insert violates source-event uniqueness", async () => {
    const accountingRepo = new SupabaseAccountingRepository();
    const existingJournal = {
      id: "journal-existing",
      journal_number: "JRN-EXISTING",
      journal_date: "2026-10-28",
      branch_id: "branch-1",
      description: "Payroll accrual",
      source_type: "PAYROLL",
      source_id: "payroll-1",
      event: "ACCRUAL",
      status: "POSTED",
      total_debit: 100_000,
      total_credit: 100_000,
      created_by: "Concurrent request",
      created_at: "2026-10-28T00:00:00.000Z"
    };
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "journal_entries" && call.action === "insert") {
          return { data: null, error: { code: "23505", message: "unique violation" } };
        }
        if (call.table === "journal_entries") {
          const isSingle = call.filters.some(([, column]) => column === "id");
          return { data: isSingle ? existingJournal : [existingJournal], error: null };
        }
        if (call.table === "journal_lines") {
          return {
            data: [
              { id: "line-1", account_id: "account-expense", debit: 100_000, credit: 0 },
              { id: "line-2", account_id: "account-payable", debit: 0, credit: 100_000 }
            ],
            error: null
          };
        }
        return { data: null, error: null };
      })) as any);

    const journal = await accountingRepo.createDraftJournal({
      journalDate: "2026-10-28",
      branchId: "branch-1",
      description: "Payroll accrual",
      sourceType: JournalSourceType.PAYROLL,
      sourceId: "payroll-1",
      event: "ACCRUAL",
      lines: [
        { accountId: "account-expense", debit: 100_000, credit: 0 },
        { accountId: "account-payable", debit: 0, credit: 100_000 }
      ]
    }, "Test");

    expect(journal).toMatchObject({
      id: "journal-existing",
      status: "POSTED",
      sourceType: JournalSourceType.PAYROLL,
      event: "ACCRUAL"
    });
  });

  describe("Supabase overtime repository", () => {
    let overtimeRepo: SupabaseOvertimeRepository;
    let calls: QueryCall[];

    beforeEach(() => {
      vi.restoreAllMocks();
      vi.spyOn(supabaseLib, "isSupabaseConfigured", "get").mockReturnValue(true);
      overtimeRepo = new SupabaseOvertimeRepository();
      calls = [];
    });

    it("persists submission status to the overtime record", async () => {
      const record = {
        id: "overtime-1",
        staff_id: "staff-1",
        branch_id: "branch-1",
        attendance_id: "attendance-1",
        date: "2026-10-12",
        scheduled_end_at: "16:00",
        actual_end_at: "17:00",
        overtime_minutes: 60,
        overtime_hours: 1,
        status: "DETECTED"
      };
      vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
        createQuery(table, calls, (call) => ({
          data: call.action === "update" ? { ...record, ...(call.payload as Record<string, unknown>) } : record,
          error: null
        }))) as any);

      const submitted = await overtimeRepo.submit("overtime-1", UserRole.SUPER_ADMIN);

      expect(submitted.status).toBe("SUBMITTED");
      expect(calls.find((call) => call.table === "overtime_records" && call.action === "update")?.payload)
        .toMatchObject({ status: "SUBMITTED" });
    });

    it("persists a Super Admin's approved duration, holiday rate, and rounded pay snapshot", async () => {
      const record = {
        id: "overtime-1",
        staff_id: "staff-1",
        branch_id: "branch-1",
        attendance_id: "attendance-1",
        date: "2026-10-04",
        scheduled_end_at: "16:00",
        actual_end_at: "17:20",
        overtime_minutes: 80,
        overtime_hours: 1.33,
        status: "SUBMITTED"
      };
      vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
        createQuery(table, calls, (call) => ({
          data: table === "staff" ? { position: "ASSISTANT" } : record,
          error: null
        }))) as any);
      const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
        data: {
          ...record,
          status: "APPROVED",
          approved_overtime_minutes: 65,
          is_national_holiday: true,
          calculation_method: "APPROVED_MINUTES_PRORATED",
          hourly_rate_snapshot: 30000,
          overtime_amount_snapshot: 32500
        },
        error: null
      } as any);

      const approved = await overtimeRepo.approve(
        "overtime-1",
        "Super Admin",
        UserRole.SUPER_ADMIN,
        undefined,
        65,
        true
      );

      expect(approved).toMatchObject({
        status: "APPROVED",
        approvedOvertimeMinutes: 65,
        isNationalHoliday: true,
        hourlyRateSnapshot: 30000,
        overtimeAmountSnapshot: 32500
      });
      expect(rpc).toHaveBeenCalledWith("approve_overtime_and_sync_draft_payroll", {
        p_overtime_id: "overtime-1",
        p_approved_minutes: 65,
        p_is_national_holiday: true,
        p_approver_name: "Super Admin"
      });
    });

    it("corrects approved overtime through the audited server function", async () => {
      const record = {
        id: "overtime-1",
        staff_id: "staff-1",
        branch_id: "branch-1",
        attendance_id: "attendance-1",
        date: "2026-10-04",
        scheduled_end_at: "16:00",
        actual_end_at: "17:20",
        overtime_minutes: 80,
        overtime_hours: 1,
        approved_overtime_minutes: 65,
        is_national_holiday: true,
        hourly_rate_snapshot: 30000,
        overtime_amount_snapshot: 32500,
        status: "APPROVED"
      };
      vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
        createQuery(table, calls, () => ({ data: record, error: null }))) as any);
      const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
        data: {
          ...record,
          status: "SUBMITTED",
          approved_overtime_minutes: 50,
          hourly_rate_snapshot: null,
          overtime_amount_snapshot: null
        },
        error: null
      } as any);

      const corrected = await overtimeRepo.correctApproved(
        "overtime-1",
        50,
        "Durasi persetujuan sebelumnya salah",
        UserRole.SUPER_ADMIN
      );

      expect(corrected).toMatchObject({
        status: "SUBMITTED",
        approvedOvertimeMinutes: 50,
        isNationalHoliday: true,
        overtimeAmountSnapshot: null
      });
      expect(rpc).toHaveBeenCalledWith("correct_approved_overtime", {
        p_overtime_id: "overtime-1",
        p_approved_minutes: 50,
        p_reason: "Durasi persetujuan sebelumnya salah"
      });
    });

    it("requires a Super Admin and a valid reason to correct approved overtime", async () => {
      await expect(
        overtimeRepo.correctApproved("overtime-1", 50, "Alasan yang cukup", UserRole.BRANCH_ADMIN)
      ).rejects.toThrow(/Super Admin/);
      await expect(
        overtimeRepo.correctApproved("overtime-1", 50, "  ", UserRole.SUPER_ADMIN)
      ).rejects.toThrow(/5 sampai 500/);
      expect(calls).toHaveLength(0);
    });

    it("rejects approval when the overtime record belongs to a doctor", async () => {
      const record = {
        id: "overtime-1",
        staff_id: "doctor-1",
        branch_id: "branch-1",
        attendance_id: "attendance-1",
        date: "2026-10-04",
        scheduled_end_at: "16:00",
        actual_end_at: "17:20",
        overtime_minutes: 80,
        overtime_hours: 1.33,
        status: "SUBMITTED"
      };
      vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
        createQuery(table, calls, (call) => ({
          data: table === "staff"
            ? { position: "DOCTOR" }
            : call.action === "update"
              ? { ...record, ...(call.payload as Record<string, unknown>) }
              : record,
          error: null
        }))) as any);

      await expect(
        overtimeRepo.approve("overtime-1", "Super Admin", UserRole.SUPER_ADMIN)
      ).rejects.toThrow("Lembur hanya dapat disetujui untuk Asisten Dokter dan Admin Cabang.");
      expect(calls.some((call) => call.table === "overtime_records" && call.action === "update")).toBe(false);
    });

    it("rejects approval from anyone other than Super Admin", async () => {
      await expect(overtimeRepo.approve("overtime-1", "Branch Admin", UserRole.BRANCH_ADMIN, "branch-1"))
        .rejects.toThrow(/Super Admin/);
      expect(calls).toHaveLength(0);
    });

    it("creates detected overtime through the attendance-validating server function", async () => {
      const record = {
        id: "overtime-1",
        staff_id: "staff-1",
        branch_id: "branch-1",
        attendance_id: "attendance-1",
        date: "2026-10-12",
        scheduled_end_at: "16:00",
        actual_end_at: "17:00",
        overtime_minutes: 60,
        overtime_hours: 1,
        status: "DETECTED"
      };
      vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
        createQuery(table, calls, (call) => {
          if (table === "attendances") {
            return {
              data: {
                id: "attendance-1",
                staff_id: "staff-1",
                branch_id: "branch-1",
                date: "2026-10-12",
                attendance_status: "PRESENT",
                scheduled_end_at: "16:00",
                actual_check_out_at: "2026-10-12T10:00:00.000Z"
              },
              error: null
            };
          }
          if (table === "staff") return { data: { position: "ASSISTANT" }, error: null };
          return { data: null, error: null };
        })) as any);
      const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: [record], error: null } as any);

      const detected = await overtimeRepo.detectFromAttendance("attendance-1", UserRole.BRANCH_ADMIN, "branch-1");

      expect(detected?.id).toBe("overtime-1");
      expect(rpc).toHaveBeenCalledWith("detect_overtime_from_attendance", { p_attendance_id: "attendance-1" });
      expect(calls.some((call) => call.table === "overtime_records" && call.action === "insert")).toBe(false);
    });
  });

  it("persists payroll and period earnings using the production snapshot columns", async () => {
    const insertedPayroll = {
      id: "payroll-1",
      staff_id: "staff-1",
      branch_id: "branch-1",
      month: 10,
      year: 2026,
      base_salary: 2_500_000,
      total_compensation: 90_000,
      total_deductions: 0,
      net_salary: 2_615_000,
      status: "DRAFT",
      created_at: "2026-10-01T00:00:00.000Z",
      updated_at: "2026-10-01T00:00:00.000Z"
    };
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") return { data: { id: "staff-1", branch_id: "branch-1" }, error: null };
        if (call.table === "dental_branches") return { data: { id: "branch-1", is_active: true }, error: null };
        if (call.table === "monthly_payrolls" && call.action === "select") return { data: null, error: null };
        if (call.table === "compensation_accruals") {
          return {
            data: [{
              id: "accrual-1",
              source_id: "treatment-1",
              staff_id: "staff-1",
              branch_id: "branch-1",
              rule_type_snapshot: "FIXED_PER_TREATMENT",
              amount: 50_000
            }],
            error: null
          };
        }
        if (call.table === "overtime_records") {
          return {
            data: [{
              id: "overtime-1",
              staff_id: "staff-1",
              branch_id: "branch-1",
              date: "2026-10-12",
              overtime_hours: 2,
              overtime_amount_snapshot: 25_000
            }],
            error: null
          };
        }
        if (call.table === "staff_replacement_assignments") {
          return {
            data: [{
              id: "replacement-1",
              covered_date: "2026-10-12",
              branch_id: "branch-1",
              absent_staff_id: "staff-2",
              absent_base_salary_snapshot: 1_000_000,
              amount_snapshot: 40_000
            }],
            error: null
          };
        }
        return { data: null, error: null };
      })) as any);
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: insertedPayroll, error: null } as any);

    const payroll = await payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, 2_500_000);

    expect(payroll).toMatchObject({
      id: "payroll-1",
      branchId: "branch-1",
      totalCompensation: 90_000,
      netSalary: 2_615_000
    });
    expect(rpc).toHaveBeenCalledWith("save_draft_payroll_with_items", expect.objectContaining({
      p_payroll_id: null,
      p_payroll_payload: expect.objectContaining({
        staff_id: "staff-1",
        branch_id: "branch-1",
        total_compensation: 90_000,
        net_salary: 2_615_000
      })
    }));
    const savedItems = rpc.mock.calls[0][1]?.p_payroll_items as Array<Record<string, unknown>>;
    expect(savedItems)
      .toMatchObject([
        { description_snapshot: "Gaji Pokok Periode 10/2026", amount_snapshot: 2_500_000, type: "EARNING" },
        { description_snapshot: "Insentif Kompensasi Tindakan (#treatment-1)", amount_snapshot: 50_000, source_id: "accrual-1" },
        { description_snapshot: "Upah Pengganti (2026-10-12; gaji pegawai digantikan Rp1.000.000 ÷ 25)", amount_snapshot: 40_000, source_id: "replacement-1" },
        { description_snapshot: "Lembur Disetujui (2 jam / 2026-10-12)", amount_snapshot: 25_000, source_id: "overtime-1" }
      ]);
    expect(calls.find((call) => call.table === "compensation_accruals")?.filters).toContainEqual([
      "gte",
      "accrued_at",
      "2026-09-30T17:00:00.000Z"
    ]);
    expect(calls.find((call) => call.table === "compensation_accruals")?.filters).toContainEqual([
      "lt",
      "accrued_at",
      "2026-10-31T17:00:00.000Z"
    ]);
    expect(calls.find((call) => call.table === "overtime_records")?.filters).toContainEqual([
      "eq",
      "status",
      "APPROVED"
    ]);
    expect(calls.find((call) => call.table === "staff_replacement_assignments")?.filters).toContainEqual([
      "not",
      "work_confirmed_at.is",
      null
    ]);
  });

  it.each([
    { payrollBranchId: "branch-1", portalItems: 4, compensation: 596_000 },
    { payrollBranchId: "branch-2", portalItems: 0, compensation: 70_000 }
  ])("consolidates portal incentives only in the home-branch payroll ($payrollBranchId)", async ({
    payrollBranchId,
    portalItems,
    compensation
  }) => {
    const insertedPayroll = {
      id: `payroll-${payrollBranchId}`,
      staff_id: "staff-1",
      branch_id: payrollBranchId,
      month: 10,
      year: 2026,
      base_salary: 1_500_000,
      total_compensation: compensation,
      total_deductions: 0,
      net_salary: 1_500_000 + compensation,
      status: "DRAFT",
      created_at: "2026-10-01T00:00:00.000Z",
      updated_at: "2026-10-01T00:00:00.000Z"
    };
    const accruals = [
      { id: "accrual-referral", source_id: "visit-1", staff_id: "staff-1", branch_id: "branch-1", rule_type_snapshot: "STAFF_VISIT_REFERRAL", amount: 572_000, accrued_at: "2026-10-12T03:00:00.000Z" },
      { id: "accrual-assistant", source_id: "treatment-2", staff_id: "staff-1", branch_id: "branch-2", rule_type_snapshot: "ASSISTANT_TREATMENT", amount: 12_000, accrued_at: "2026-10-12T03:00:00.000Z" },
      { id: "accrual-percentage", source_id: "treatment-3", staff_id: "staff-1", branch_id: "branch-2", rule_type_snapshot: "PERCENTAGE", amount: 8_000, accrued_at: "2026-10-12T03:00:00.000Z" },
      { id: "accrual-fixed", source_id: "treatment-4", staff_id: "staff-1", branch_id: "branch-3", rule_type_snapshot: "FIXED_PER_TREATMENT", amount: 4_000, accrued_at: "2026-10-12T03:00:00.000Z" },
      { id: "accrual-local", source_id: "treatment-5", staff_id: "staff-1", branch_id: "branch-2", rule_type_snapshot: "OTHER", amount: 70_000, accrued_at: "2026-10-12T03:00:00.000Z" }
    ];
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "staff-1", branch_id: "branch-1", position: "BRANCH_ADMIN" }, error: null };
        }
        if (call.table === "dental_branches") {
          return { data: { id: payrollBranchId, is_active: true }, error: null };
        }
        if (call.table === "monthly_payrolls" && call.action === "select") return { data: null, error: null };
        if (call.table === "compensation_accruals") return { data: accruals, error: null };
        return { data: [], error: null };
      })) as any);
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: insertedPayroll, error: null } as any);

    await payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, 1_500_000, false, payrollBranchId);

    const savedPayload = rpc.mock.calls[0][1]?.p_payroll_payload;
    expect(savedPayload).toMatchObject({ total_compensation: compensation });
    const savedItems = rpc.mock.calls[0][1]?.p_payroll_items as Array<Record<string, unknown>>;
    expect(savedItems.filter((item) => String(item.description_snapshot).includes("Total Insentif Portal"))).toHaveLength(portalItems);
    const accrualQuery = calls.find((call) => call.table === "compensation_accruals");
    expect(accrualQuery?.filters).toContainEqual(["gte", "accrued_at", "2026-09-30T17:00:00.000Z"]);
    expect(accrualQuery?.filters).toContainEqual(["lt", "accrued_at", "2026-10-31T17:00:00.000Z"]);
    expect(accrualQuery?.filters).toContainEqual(["in", "staff_id", ["staff-1"]]);
    if (payrollBranchId === "branch-1") {
      expect(accrualQuery?.filters).not.toContainEqual(["eq", "branch_id", "branch-1"]);
    } else {
      expect(accrualQuery?.filters).toContainEqual(["eq", "branch_id", "branch-2"]);
    }
  });

  it("loads all portal incentive accrual pages for the employee without fetching unrelated staff", async () => {
    const accruals = [
      ...Array.from({ length: 500 }, (_, index) => ({
        id: `other-branch-${index}`,
        source_id: `treatment-${index}`,
        staff_id: "staff-1",
        branch_id: "branch-2",
        rule_type_snapshot: "OTHER",
        amount: 1,
        accrued_at: "2026-10-12T03:00:00.000Z"
      })),
      {
        id: "portal-accrual",
        source_id: "visit-portal",
        staff_id: "staff-1",
        branch_id: "branch-2",
        rule_type_snapshot: "STAFF_VISIT_REFERRAL",
        amount: 596_000,
        accrued_at: "2026-10-12T03:00:00.000Z"
      },
      {
        id: "unrelated-staff",
        source_id: "unrelated-treatment",
        staff_id: "staff-2",
        branch_id: "branch-2",
        rule_type_snapshot: "STAFF_VISIT_REFERRAL",
        amount: 9_000_000,
        accrued_at: "2026-10-12T03:00:00.000Z"
      }
    ];
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "staff-1", branch_id: "branch-1", position: "BRANCH_ADMIN" }, error: null };
        }
        if (call.table === "dental_branches") {
          return { data: { id: "branch-1", is_active: true }, error: null };
        }
        if (call.table === "monthly_payrolls" && call.action === "select") return { data: null, error: null };
        if (call.table === "compensation_accruals") {
          const staffFilter = call.filters.find(([operator, column]) => operator === "in" && column === "staff_id")?.[2] as string[];
          const range = call.filters.find(([operator]) => operator === "range")?.[1] as string;
          const [from, to] = range.split("-").map(Number);
          return {
            data: accruals
              .filter((accrual) => staffFilter.includes(accrual.staff_id))
              .slice(from, to + 1),
            error: null
          };
        }
        return { data: [], error: null };
      })) as any);
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: {
        id: "payroll-branch-1",
        staff_id: "staff-1",
        branch_id: "branch-1",
        month: 10,
        year: 2026,
        base_salary: 1_500_000,
        total_compensation: 596_000,
        total_deductions: 0,
        net_salary: 2_096_000,
        status: "DRAFT"
      },
      error: null
    } as any);

    await payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, 1_500_000, false, "branch-1");

    const accrualQueries = calls.filter((call) => call.table === "compensation_accruals");
    expect(accrualQueries).toHaveLength(2);
    expect(accrualQueries.map((call) => call.filters.find(([operator]) => operator === "range")?.[1]))
      .toEqual(["0-499", "500-999"]);
    expect(rpc.mock.calls[0][1]?.p_payroll_payload).toMatchObject({ total_compensation: 596_000 });
    const savedItems = rpc.mock.calls[0][1]?.p_payroll_items as Array<Record<string, unknown>>;
    expect(savedItems.filter((item) => item.source_id === "portal-accrual")).toHaveLength(1);
    expect(savedItems.some((item) => item.source_id === "unrelated-staff")).toBe(false);
  });

  it("uses the fixed Rp60,000 daily absence deduction for doctor payroll", async () => {
    const insertedPayroll = {
      id: "doctor-payroll-1",
      staff_id: "doctor-staff-1",
      branch_id: "branch-1",
      month: 10,
      year: 2026,
      base_salary: 2_500_000,
      total_compensation: 0,
      total_deductions: 60_000,
      net_salary: 2_440_000,
      status: "DRAFT",
      created_at: "2026-10-01T00:00:00.000Z",
      updated_at: "2026-10-01T00:00:00.000Z"
    };
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "doctor-staff-1", branch_id: "branch-1", position: "DOCTOR" }, error: null };
        }
        if (call.table === "dental_doctors") {
          return { data: { id: "doctor-1", staff_id: "doctor-staff-1", assigned_branch_id: "branch-1" }, error: null };
        }
        if (call.table === "monthly_payrolls" && call.action === "select") return { data: null, error: null };
        if (call.table === "attendances") {
          return {
            data: [{
              id: "absence-1",
              staff_id: "doctor-staff-1",
              branch_id: "branch-1",
              date: "2026-10-12",
              attendance_status: "SICK"
            }],
            error: null
          };
        }
        if (call.table === "staff_compensation_rules") {
          return {
            data: [{
              id: "base-rule-1",
              staff_id: "doctor-staff-1",
              rule_type_snapshot: "BASE_SALARY",
              value_snapshot: 2_500_000,
              branch_id: "branch-1",
              effective_start_date: "2026-01-01",
              effective_end_date: null
            }],
            error: null
          };
        }
        return { data: [], error: null };
      })) as any);
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({ data: insertedPayroll, error: null } as any);

    const payroll = await payrollRepo.generateMonthlyPayroll("doctor-staff-1", 10, 2026, 2_500_000, false, "branch-1");

    expect(payroll.totalDeductions).toBe(60_000);
    expect(payroll.netSalary).toBe(2_440_000);
    const savedItems = rpc.mock.calls[0][1]?.p_payroll_items as Array<Record<string, unknown>>;
    expect(savedItems)
      .toContainEqual({
        description_snapshot: "Potongan Ketidakhadiran (SICK / 2026-10-12)",
        amount_snapshot: 60_000,
        type: "DEDUCTION",
        source_id: "absence-1"
      });
  });

  it("does not recalculate a payroll that has moved beyond draft", async () => {
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") return { data: { id: "staff-1", branch_id: "branch-1" }, error: null };
        if (call.table === "monthly_payrolls") {
          return { data: { id: "payroll-1", status: "APPROVED" }, error: null };
        }
        return { data: [], error: null };
      })) as any);

    await expect(payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, 2_500_000))
      .rejects.toThrow("sudah berstatus APPROVED");
    expect(calls.some((call) => call.action === "insert" || call.action === "update" || call.action === "delete"))
      .toBe(false);
  });

  it("preserves existing drafts during automatic payroll preparation", async () => {
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "staff-1", branch_id: "branch-1", position: "ASSISTANT" }, error: null };
        }
        if (call.table === "monthly_payrolls") {
          return {
            data: {
              id: "payroll-1",
              staff_id: "staff-1",
              month: 10,
              year: 2026,
              base_salary: 2_000_000,
              total_compensation: 0,
              total_deductions: 0,
              net_salary: 2_000_000,
              status: "DRAFT",
              branch_id: "branch-1"
            },
            error: null
          };
        }
        return { data: [], error: null };
      })) as any);

    await expect(
      payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, undefined, true)
    ).resolves.toMatchObject({ id: "payroll-1", netSalary: 2_000_000 });
    expect(calls.some((call) => call.action === "insert" || call.action === "update" || call.action === "delete"))
      .toBe(false);
  });

  it("does not prepare an automatic draft without an active base-salary rule", async () => {
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        if (call.table === "staff") {
          return { data: { id: "staff-1", branch_id: "branch-1", position: "ASSISTANT" }, error: null };
        }
        if (call.table === "monthly_payrolls") return { data: null, error: null };
        return { data: [], error: null };
      })) as any);

    await expect(
      payrollRepo.generateMonthlyPayroll("staff-1", 10, 2026, undefined, true)
    ).rejects.toThrow("tidak ada aturan gaji pokok aktif");
    expect(calls.some((call) => call.action === "insert" || call.action === "update" || call.action === "delete"))
      .toBe(false);
  });

  it("maps payroll item snapshots using their database column names", async () => {
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, () => ({
        data: [{
          id: "item-1",
          payroll_id: "payroll-1",
          description_snapshot: "Gaji Pokok",
          amount_snapshot: 2_500_000,
          type: "EARNING",
          source_id: "source-1"
        }],
        error: null
      }))) as any);

    await expect(payrollRepo.getPayrollItems("payroll-1")).resolves.toEqual([{
      id: "item-1",
      payrollId: "payroll-1",
      descriptionSnapshot: "Gaji Pokok",
      amountSnapshot: 2_500_000,
      type: "EARNING",
      sourceId: "source-1"
    }]);
  });

  it("loads every payroll item across Supabase result pages", async () => {
    const rows = Array.from({ length: 1001 }, (_, index) => ({
      id: `item-${String(index).padStart(4, "0")}`,
      payroll_id: index === 1000 ? "payroll-2" : "payroll-1",
      description_snapshot: `Item ${index}`,
      amount_snapshot: index,
      type: "EARNING",
      source_id: `source-${index}`
    }));
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) =>
      createQuery(table, calls, (call) => {
        const range = call.filters.find(([operator]) => operator === "range")?.[1];
        const [start, end] = String(range || "0-999").split("-").map(Number);
        return { data: rows.slice(start, end + 1), error: null };
      })) as any);

    const items = await payrollRepo.getPayrollItemsByPayrollIds(["payroll-1", "payroll-2"]);

    expect(items).toHaveLength(1001);
    expect(items.at(-1)?.payrollId).toBe("payroll-2");
    expect(calls.map((call) => call.filters.find(([operator]) => operator === "range")?.[1]))
      .toEqual(["0-999", "1000-1999"]);
  });
});
