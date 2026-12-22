import { describe, expect, it } from "vitest";
import { MasterService } from "../types/domain";
import {
  canAccrueGipalDoctorCompensation,
  getGipalPackageInvoicePrices,
  getGipalInsertionService,
  isGipalInsertionService,
  isGipalPrintService,
  shouldAccrueDoctorCompensationForTreatment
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

  it("uses the doctor's saved package price once and keeps insertion included", () => {
    expect(getGipalPackageInvoicePrices(600000, 500000, 1500000)).toEqual({
      printPrice: 600000,
      insertionPrice: 0
    });
  });

  it("uses the combined master prices only for legacy treatments without a saved package price", () => {
    expect(getGipalPackageInvoicePrices(null, 500000, 1500000)).toEqual({
      printPrice: 2000000,
      insertionPrice: 0
    });
  });

  it("accrues GIPAL doctor compensation only to the print stage", () => {
    expect(shouldAccrueDoctorCompensationForTreatment(true, "CETAK GIPAL")).toBe(true);
    expect(shouldAccrueDoctorCompensationForTreatment(true, "Insersi GIPAL")).toBe(false);
    expect(shouldAccrueDoctorCompensationForTreatment(false, "Insersi GIPAL")).toBe(true);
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
