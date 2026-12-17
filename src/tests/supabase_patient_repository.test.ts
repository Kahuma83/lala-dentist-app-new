import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupabasePatientRepository } from "../repositories/supabaseRepositories";
import * as supabaseLib from "../lib/supabase";
import { UserRole } from "../types/domain";

describe("Supabase patient repository", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabaseLib, "isSupabaseConfigured", "get").mockReturnValue(true);
  });

  it("does not fail patient creation when optional branch RM enrichment is unavailable", async () => {
    type MockResponse = { data: unknown; error: { message: string } | null };
    const patientRow = {
      id: "patient-created",
      name: "New Patient",
      full_name: "New Patient",
      registered_branch_id: "branch-gebang"
    };
    const from = vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      let isInsert = false;
      const readResult: MockResponse = table === "patient_branch_medical_records"
        ? { data: null, error: { message: "relation does not exist" } }
        : { data: [], error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        insert: vi.fn(() => {
          isInsert = true;
          return query;
        }),
        in: vi.fn().mockReturnThis(),
        single: vi.fn(() => Promise.resolve({ data: patientRow, error: null })),
        then: (
          resolve: (value: MockResponse) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve<MockResponse>(
          isInsert ? { data: patientRow, error: null } : readResult
        ).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    const created = await new SupabasePatientRepository().createPatient({
      name: "New Patient",
      fullName: "New Patient",
      phone: "",
      placeOfBirth: "Jember",
      dateOfBirth: "1990-01-01",
      gender: "L",
      address: "",
      acquisitionSource: "UNKNOWN",
      registeredBranchId: "branch-gebang"
    }, UserRole.SUPER_ADMIN);

    expect(created.id).toBe("patient-created");
    expect(from).not.toHaveBeenCalledWith("patient_branch_medical_records");
  });

  it("loads patient enrichment data in bounded batches when explicitly requested", async () => {
    const patientRows = Array.from({ length: 250 }, (_, index) => ({
      id: `patient-${index + 1}`,
      name: `Patient ${index + 1}`,
      registered_branch_id: "branch-gebang"
    }));
    const queriedIds: Record<string, string[][]> = {
      patient_medical_profiles: [],
      patient_branch_medical_records: []
    };
    const from = vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      const result = table === "patient_profiles"
        ? { data: patientRows, error: null }
        : { data: [], error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        in: vi.fn((_column: string, ids: string[]) => {
          queriedIds[table]?.push(ids);
          return query;
        }),
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(result).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    const patients = await new SupabasePatientRepository().getPatients(
      UserRole.SUPER_ADMIN,
      null,
      { includeMedicalEnrichment: true }
    );

    expect(from).toHaveBeenCalledWith("patient_profiles");
    expect(patients).toHaveLength(250);
    expect(queriedIds.patient_medical_profiles.map((batch) => batch.length)).toEqual([100, 100, 50]);
    expect(queriedIds.patient_branch_medical_records.map((batch) => batch.length)).toEqual([100, 100, 50]);
  });

  it("skips medical profile and branch RM batches for summary patient reads", async () => {
    const patientRows = Array.from({ length: 250 }, (_, index) => ({
      id: `patient-${index + 1}`,
      name: `Patient ${index + 1}`,
      registered_branch_id: "branch-gebang"
    }));
    const from = vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      const result = table === "patient_profiles"
        ? { data: patientRows, error: null }
        : { data: [], error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(result).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    const patients = await new SupabasePatientRepository().getPatients(
      UserRole.SUPER_ADMIN,
      null,
      { includeMedicalEnrichment: false }
    );

    expect(patients).toHaveLength(250);
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("patient_profiles");
  });

  it("shares concurrent full patient reads instead of duplicating profile and RM requests", async () => {
    const from = vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      const result = { data: [], error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(result).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    const repository = new SupabasePatientRepository();
    const [first, second] = await Promise.all([
      repository.getPatients(UserRole.SUPER_ADMIN),
      repository.getPatients(UserRole.SUPER_ADMIN)
    ]);

    expect(first).toEqual(second);
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("patient_profiles");
  });

  it("searches a bounded patient page on the server and includes identity numbers for admins", async () => {
    const patientRow = {
      id: "patient-1",
      name: "Andri Kiswanto",
      full_name: "Andri Kiswanto",
      identity_document_type: "NIK",
      identity_document_number: "3509092705890002",
      phone: "08123456789"
    };
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: [{
        id: "patient-1",
        name: "Andri Kiswanto",
        full_name: "Andri Kiswanto",
        phone: "08123456789",
        medical_record_number: "1584",
        internal_patient_code: "GEB-1584",
        registered_branch_id: null,
        lookup_only: false,
        identity_document_match: true,
        branch_medical_records: [{
          branch_id: "branch-gebang",
          branch_name: "Gebang",
          branch_code: "GEB",
          medical_record_number: "1584"
        }],
        match_count: 21
      }],
      error: null
    } as never);
    const from = vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      const result = table === "patient_profiles"
        ? { data: [patientRow], error: null }
        : { data: [], error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(result).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    const result = await new SupabasePatientRepository().searchPatientsPage(
      "3509092705890002",
      UserRole.SUPER_ADMIN,
      null,
      10,
      10
    );

    expect(rpc).toHaveBeenCalledWith("search_patients_global_for_admin", {
      p_query: "3509092705890002",
      p_offset: 10,
      p_limit: 10
    });
    expect(from).toHaveBeenCalledWith("patient_profiles");
    expect(result.totalCount).toBe(21);
    expect(result.patients).toHaveLength(1);
    expect(result.patients[0]).toMatchObject({
      identityDocumentNumber: "3509092705890002",
      identityDocumentMatch: true,
      branchMedicalRecordNumbers: [{
        branchId: "branch-gebang",
        branchName: "Gebang",
        branchCode: "GEB",
        medicalRecordNumber: "1584"
      }]
    });
  });

  it("uses the restricted global patient lookup for branch admins", async () => {
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: [{
        id: "patient-global-1",
        name: "Andri Kiswanto",
        full_name: "Andri Kiswanto",
        phone: "08123456789",
        medical_record_number: "1584",
        internal_patient_code: "GB-1584",
        registered_branch_id: null,
        lookup_only: true,
        identity_document_match: false,
        branch_medical_records: [{
          branch_id: "branch-gebang",
          branch_name: "Gebang",
          branch_code: "GEB",
          medical_record_number: "1584"
        }, {
          branch_id: "branch-kencong",
          branch_name: "Kencong",
          branch_code: "KEN",
          medical_record_number: "205"
        }],
        match_count: 1
      }],
      error: null
    } as never);
    const from = vi.spyOn(supabaseLib.supabase, "from");

    const result = await new SupabasePatientRepository().searchPatientsPage(
      "Andri Kiswanto",
      UserRole.BRANCH_ADMIN,
      "branch-gebang",
      0,
      10
    );

    expect(rpc).toHaveBeenCalledWith("search_patients_global_for_admin", {
      p_query: "Andri Kiswanto",
      p_offset: 0,
      p_limit: 10
    });
    expect(from).not.toHaveBeenCalled();
    expect(result.totalCount).toBe(1);
    expect(result.patients[0]).toMatchObject({
      id: "patient-global-1",
      fullName: "Andri Kiswanto",
      phone: "08123456789",
      medicalRecordNumber: "1584",
      bookingLookupOnly: true,
      branchMedicalRecordNumbers: [{
        branchId: "branch-gebang",
        branchName: "Gebang",
        branchCode: "GEB",
        medicalRecordNumber: "1584"
      }, {
        branchId: "branch-kencong",
        branchName: "Kencong",
        branchCode: "KEN",
        medicalRecordNumber: "205"
      }]
    });
  });

  it("does not search hidden phone or identity fields for roles without phone access", async () => {
    const patientOr = vi.fn();
    vi.spyOn(supabaseLib.supabase, "from").mockImplementation(((table: string) => {
      const result = { data: [], count: 0, error: null };
      const query = {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        or: patientOr.mockReturnThis(),
        then: (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown
        ) => Promise.resolve(result).then(resolve, reject)
      };
      return query as unknown as ReturnType<typeof supabaseLib.supabase.from>;
    }) as unknown as typeof supabaseLib.supabase.from);

    await new SupabasePatientRepository().searchPatientsPage(
      "andri",
      UserRole.DOCTOR,
      null,
      0,
      10
    );

    const searchFilter = patientOr.mock.calls[0][0] as string;
    expect(searchFilter).not.toContain("phone");
    expect(searchFilter).not.toContain("identity_document_number");
  });
});
