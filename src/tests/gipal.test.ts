import { describe, expect, it } from "vitest";
import { MasterService } from "../types/domain";
import {
  canAccrueGipalDoctorCompensation,
  getGipalInsertionService,
  isGipalInsertionService,
  isGipalPrintService
} from "../utils/gipal";
import { TreatmentJobStatus } from "../types/domain";

describe("GIPAL service recognition", () => {
  it("recognizes the two package stages without matching unrelated services", () => {
    expect(isGipalPrintService("CETAK GIPAL")).toBe(true);
    expect(isGipalPrintService("Cetak gigi palsu")).toBe(false);
    expect(isGipalInsertionService("Insersi GIPAL / Crown PFM")).toBe(true);
    expect(isGipalInsertionService("Lem GIPAL / Crown PFM")).toBe(false);
  });

  it("finds the insertion service used to price a package", () => {
    const insertionService: MasterService = {
      id: "insertion",
      code: "GIPAL_INSERTION",
      name: "Insersi GIPAL / Crown PFM",
      description: "",
      basePrice: 500000,
      estimatedDurationMinutes: 40,
      category: "PROSTHODONTIC",
      isActive: true,
      createdAt: "",
      updatedAt: ""
    };
    const otherService = { ...insertionService, id: "cementation", name: "Lem GIPAL / Crown PFM" };

    expect(getGipalInsertionService([otherService, insertionService])).toBe(insertionService);
    expect(getGipalInsertionService([otherService])).toBeUndefined();
  });

  it("holds doctor compensation until both package treatments are complete", () => {
    expect(canAccrueGipalDoctorCompensation(
      TreatmentJobStatus.SELESAI,
      TreatmentJobStatus.DALAM_PROSES
    )).toBe(false);
    expect(canAccrueGipalDoctorCompensation(
      TreatmentJobStatus.SELESAI,
      TreatmentJobStatus.SELESAI
    )).toBe(true);
    expect(canAccrueGipalDoctorCompensation(
      TreatmentJobStatus.DIBATALKAN,
      TreatmentJobStatus.SELESAI
    )).toBe(false);
  });
});
